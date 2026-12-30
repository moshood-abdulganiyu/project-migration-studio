import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { computeMatch, type SkillSynonymEntry } from "./matching";
import { readCustomSkills } from "./phase-two";

export type ApplicationStage =
  | "applied"
  | "shortlisted"
  | "interview"
  | "hired"
  | "rejected"
  | "withdrawn";

export type PipelineApplicantItem = {
  id: string;
  job_id: string;
  seeker_id: string;
  status: ApplicationStage;
  created_at: string;
  headline: string;
  years_experience: number;
  score: number;
  essentials_met: boolean;
  cover_note: string | null;
};

export const getEmployerPipeline = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ jobId: z.uuid().nullable() }))
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const companyRes = await db
      .from("companies")
      .select("id,name,verified")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (companyRes.error) throw new Error("Company profile not found.");

    const jobsRes = await db
      .from("jobs")
      .select("id,title,status,created_at")
      .eq("company_id", companyRes.data.id)
      .order("updated_at", { ascending: false })
      .limit(50);
    if (jobsRes.error) throw new Error("Could not load your vacancies.");

    const jobs = jobsRes.data;
    if (jobs.length === 0) {
      return {
        company: companyRes.data,
        jobs: [],
        active_job_id: null,
        applicants: [] as PipelineApplicantItem[],
      };
    }

    const activeJobId =
      data.jobId && jobs.some((j) => j.id === data.jobId) ? data.jobId : jobs[0]!.id;

    const [appsRes, reqsRes, skillsRes, synonymsRes] = await Promise.all([
      db
        .from("applications")
        .select("id,job_id,seeker_id,status,cover_note,created_at")
        .eq("job_id", activeJobId)
        .order("created_at", { ascending: false })
        .limit(200),
      db
        .from("job_requirements")
        .select("id,type,category,value,min_years")
        .eq("job_id", activeJobId)
        .limit(100),
      db.from("skills").select("id,name").limit(500),
      db.from("skill_synonyms").select("skill_id,synonym").limit(2000),
    ]);

    if (appsRes.error) throw new Error("Could not load applicants.");

    const apps = appsRes.data ?? [];
    if (apps.length === 0) {
      return {
        company: companyRes.data,
        jobs,
        active_job_id: activeJobId,
        applicants: [] as PipelineApplicantItem[],
      };
    }

    const seekerIds = [...new Set(apps.map((a) => a.seeker_id))];
    const [profilesRes, eduRes, expRes, certRes, projRes, skillLinksRes] = await Promise.all([
      db
        .from("seeker_profiles")
        .select("id,headline,summary,years_experience,preferences")
        .in("id", seekerIds),
      db.from("education").select("seeker_id,institution,degree,field").in("seeker_id", seekerIds),
      db
        .from("work_experience")
        .select("seeker_id,title,description,years")
        .in("seeker_id", seekerIds),
      db.from("certifications").select("seeker_id,name,issuer").in("seeker_id", seekerIds),
      db.from("projects").select("seeker_id,name,description").in("seeker_id", seekerIds),
      db.from("seeker_skills").select("seeker_id,skills(name)").in("seeker_id", seekerIds),
    ]);

    const aliasesBySkill = new Map<string, string[]>();
    for (const row of synonymsRes.data ?? []) {
      const list = aliasesBySkill.get(row.skill_id) ?? [];
      list.push(row.synonym);
      aliasesBySkill.set(row.skill_id, list);
    }
    const taxonomy: SkillSynonymEntry[] = (skillsRes.data ?? []).map((s) => ({
      name: s.name,
      synonyms: aliasesBySkill.get(s.id) ?? [],
    }));

    const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
    const skillsMap = new Map<string, string[]>();
    for (const row of skillLinksRes.data ?? []) {
      if (!row.skills) continue;
      const list = skillsMap.get(row.seeker_id) ?? [];
      list.push(row.skills.name);
      skillsMap.set(row.seeker_id, list);
    }

    const applicants: PipelineApplicantItem[] = apps.map((app) => {
      const profile = profileMap.get(app.seeker_id);
      const stdSkills = skillsMap.get(app.seeker_id) ?? [];
      const customSkills = readCustomSkills(profile?.preferences).filter(
        (c) => !stdSkills.some((s) => s.toLowerCase() === c.toLowerCase()),
      );
      const match = computeMatch(
        {
          skills: [...stdSkills, ...customSkills],
          education: (eduRes.data ?? []).filter((e) => e.seeker_id === app.seeker_id),
          experience: (expRes.data ?? []).filter((e) => e.seeker_id === app.seeker_id),
          certifications: (certRes.data ?? []).filter((c) => c.seeker_id === app.seeker_id),
          projects: (projRes.data ?? []).filter((p) => p.seeker_id === app.seeker_id),
          years_experience: profile?.years_experience ?? 0,
          headline: profile?.headline ?? null,
          summary: profile?.summary ?? null,
        },
        reqsRes.data ?? [],
        taxonomy,
      );
      return {
        id: app.id,
        job_id: app.job_id,
        seeker_id: app.seeker_id,
        status: app.status,
        created_at: app.created_at,
        headline: profile?.headline || "Applicant profile",
        years_experience: profile?.years_experience ?? 0,
        score: Math.round(match.score),
        essentials_met: match.essentials_met,
        cover_note: app.cover_note,
      };
    });

    return {
      company: companyRes.data,
      jobs,
      active_job_id: activeJobId,
      applicants,
    };
  });

export const updateApplicationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      applicationId: z.uuid(),
      status: z.enum(["applied", "shortlisted", "interview", "rejected", "hired", "withdrawn"]),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const updated = await context.supabase
      .from("applications")
      .update({ status: data.status })
      .eq("id", data.applicationId)
      .select("id,status")
      .single();

    if (updated.error) {
      throw new Error("Could not update applicant stage. Please try again.");
    }
    return updated.data;
  });

export const getEmployerInterviews = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const companyRes = await db
      .from("companies")
      .select("id,name")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (companyRes.error) throw new Error("Company profile not found.");

    const jobsRes = await db
      .from("jobs")
      .select("id,title")
      .eq("company_id", companyRes.data.id)
      .limit(100);
    const jobs = jobsRes.data ?? [];
    const jobIds = jobs.map((j) => j.id);
    const jobTitleById = new Map(jobs.map((j) => [j.id, j.title]));

    const appsRes =
      jobIds.length > 0
        ? await db
            .from("applications")
            .select("id,job_id,seeker_id,status")
            .in("job_id", jobIds)
            .neq("status", "rejected")
            .neq("status", "withdrawn")
            .limit(200)
        : { data: [], error: null };

    const apps = appsRes.data ?? [];
    const appIds = apps.map((a) => a.id);
    const seekerIds = [...new Set(apps.map((a) => a.seeker_id))];

    const [interviewsRes, profilesRes] = await Promise.all([
      appIds.length > 0
        ? db
            .from("interviews")
            .select("id,application_id,scheduled_at,duration_minutes,mode,meeting_details,created_at")
            .in("application_id", appIds)
            .order("scheduled_at", { ascending: true })
            .limit(100)
        : Promise.resolve({ data: [], error: null }),
      seekerIds.length > 0
        ? db.from("seeker_profiles").select("id,headline").in("id", seekerIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const headlineById = new Map((profilesRes.data ?? []).map((p) => [p.id, p.headline || "Candidate"]));
    const appById = new Map(apps.map((a) => [a.id, a]));

    return {
      company_name: companyRes.data.name,
      candidates: apps.map((a) => ({
        application_id: a.id,
        job_id: a.job_id,
        job_title: jobTitleById.get(a.job_id) || "Vacancy",
        candidate_label: headlineById.get(a.seeker_id) || "Candidate",
        status: a.status,
      })),
      interviews: (interviewsRes.data ?? []).map((row) => {
        const app = appById.get(row.application_id);
        return {
          id: row.id,
          application_id: row.application_id,
          scheduled_at: row.scheduled_at,
          duration_minutes: row.duration_minutes,
          mode: row.mode as "online" | "in_person",
          meeting_details: row.meeting_details ?? "",
          job_title: (app && jobTitleById.get(app.job_id)) || "Vacancy",
          candidate_label: (app && headlineById.get(app.seeker_id)) || "Candidate",
        };
      }),
    };
  });

export const scheduleInterview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      applicationId: z.uuid(),
      scheduledAtUtc: z.string().min(10),
      durationMinutes: z.number().int().min(15).max(240),
      mode: z.enum(["online", "in_person"]),
      meetingDetails: z.string().trim().max(500),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const saved = await db
      .from("interviews")
      .upsert(
        {
          application_id: data.applicationId,
          scheduled_at: data.scheduledAtUtc,
          duration_minutes: data.durationMinutes,
          mode: data.mode,
          meeting_details: data.meetingDetails || null,
          created_by: context.userId,
        },
        { onConflict: "application_id" },
      )
      .select("id,application_id,scheduled_at,duration_minutes,mode,meeting_details")
      .single();

    if (saved.error) {
      throw new Error("Could not schedule interview. Please check the selected candidate.");
    }

    // Move application to `interview` stage automatically.
    await db
      .from("applications")
      .update({ status: "interview" })
      .eq("id", data.applicationId)
      .in("status", ["applied", "shortlisted"]);

    return saved.data;
  });

export const cancelInterview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ interviewId: z.uuid() }))
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const res = await context.supabase
      .from("interviews")
      .delete()
      .eq("id", data.interviewId)
      .select("id")
      .single();

    if (res.error) throw new Error("Could not cancel this interview.");
    return { cancelled: true };
  });
