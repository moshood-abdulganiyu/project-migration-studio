import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { computeMatch, type SkillSynonymEntry } from "./matching";
import { readCustomSkills } from "./phase-two";

export type SeekerNotificationItem = {
  id: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

export const getSeekerHeaderData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    const [profileRes, notifsRes] = await Promise.all([
      db.from("profiles").select("full_name").eq("id", context.userId).single(),
      db
        .from("notifications")
        .select("id,title,body,read_at,created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const notifications: SeekerNotificationItem[] = notifsRes.data ?? [];
    return {
      full_name: profileRes.data?.full_name || "Job seeker",
      unread_count: notifications.filter((n) => !n.read_at).length,
      notifications,
    };
  });

export const markSeekerNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const res = await context.supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", context.userId)
      .is("read_at", null);
    if (res.error) throw new Error("Could not mark notifications as read.");
    return { ok: true };
  });

export const getSeekerOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    const uid = context.userId;

    const [
      userProfileRes,
      seekerRes,
      eduRes,
      expRes,
      certRes,
      skillsLinkRes,
      resumeRes,
      jobsRes,
      appsRes,
      savedRes,
    ] = await Promise.all([
      db.from("profiles").select("full_name,email").eq("id", uid).single(),
      db
        .from("seeker_profiles")
        .select("headline,summary,location,visibility,years_experience,preferences")
        .eq("id", uid)
        .single(),
      db.from("education").select("id,degree,field").eq("seeker_id", uid).limit(40),
      db.from("work_experience").select("id,title,description,years").eq("seeker_id", uid).limit(40),
      db.from("certifications").select("id,name,issuer").eq("seeker_id", uid).limit(40),
      db.from("seeker_skills").select("skills(name)").eq("seeker_id", uid).limit(100),
      db.from("resumes").select("id").eq("seeker_id", uid).limit(1),
      db
        .from("jobs")
        .select("id,title,location,work_type,employment_type,closing_date,companies(name)")
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(50),
      db
        .from("applications")
        .select("id,job_id,status,created_at,jobs(title,location,companies(name))")
        .eq("seeker_id", uid)
        .order("created_at", { ascending: false })
        .limit(50),
      db
        .from("saved_jobs")
        .select("job_id,created_at,jobs(id,title,location,work_type,employment_type,closing_date,companies(name))")
        .eq("seeker_id", uid)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (seekerRes.error) throw new Error("Could not load your dashboard.");

    const stdSkills = (skillsLinkRes.data ?? []).flatMap((s) => (s.skills ? [s.skills.name] : []));
    const customSkills = readCustomSkills(seekerRes.data.preferences).filter(
      (c) => !stdSkills.some((s) => s.toLowerCase() === c.toLowerCase()),
    );
    const allSkills = [...stdSkills, ...customSkills];

    // Profile strength (5 equally weighted pillars)
    const checks = [
      Boolean(seekerRes.data.headline?.trim()),
      Boolean(seekerRes.data.summary?.trim()),
      allSkills.length > 0,
      (eduRes.data?.length ?? 0) > 0,
      (expRes.data?.length ?? 0) > 0,
      (resumeRes.data?.length ?? 0) > 0,
    ];
    const completed = checks.filter(Boolean).length;
    const profileStrength = Math.round((completed / checks.length) * 100);

    const missingParts: string[] = [];
    if (!checks[0]) missingParts.push("a headline");
    if (!checks[1]) missingParts.push("a summary");
    if (!checks[2]) missingParts.push("skills");
    if (!checks[3]) missingParts.push("education");
    if (!checks[4]) missingParts.push("work experience");
    if (!checks[5]) missingParts.push("your CV");

    const apps = appsRes.data ?? [];
    const inProgress = apps.filter(
      (a) => a.status === "applied" || a.status === "shortlisted" || a.status === "interview",
    ).length;

    const appIds = apps.map((a) => a.id);
    const interviewsRes =
      appIds.length > 0
        ? await db
            .from("interviews")
            .select("id,application_id,scheduled_at,duration_minutes,mode")
            .in("application_id", appIds)
            .gte("scheduled_at", new Date().toISOString())
            .order("scheduled_at", { ascending: true })
            .limit(5)
        : { data: [], error: null };

    const appById = new Map(apps.map((a) => [a.id, a]));
    const nextInterviewRow = interviewsRes.data?.[0] ?? null;
    const nextInterviewApp = nextInterviewRow ? appById.get(nextInterviewRow.application_id) : null;

    // Missing skills across published jobs
    const jobIds = (jobsRes.data ?? []).map((j) => j.id);
    const reqsRes =
      jobIds.length > 0
        ? await db
            .from("job_requirements")
            .select("job_id,category,value")
            .in("job_id", jobIds)
            .eq("category", "skill")
            .limit(500)
        : { data: [], error: null };

    const candidateSkillSet = new Set(allSkills.map((s) => s.toLowerCase()));
    const missingSkillCounts = new Map<string, { label: string; count: number }>();
    for (const req of reqsRes.data ?? []) {
      const key = req.value.trim().toLowerCase();
      if (!key || candidateSkillSet.has(key)) continue;
      const entry = missingSkillCounts.get(key) ?? { label: req.value.trim(), count: 0 };
      entry.count += 1;
      missingSkillCounts.set(key, entry);
    }
    const boostSkills = [...missingSkillCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    const fullName = userProfileRes.data?.full_name?.trim() || "";
    const firstName =
      fullName.split(/\s+/)[0] ||
      (userProfileRes.data?.email ? userProfileRes.data.email.split("@")[0] : "") ||
      "there";

    const jobs = jobsRes.data ?? [];
    const saved = (savedRes.data ?? []).flatMap((row) =>
      row.jobs
        ? [
            {
              job_id: row.job_id,
              title: row.jobs.title,
              company_name: row.jobs.companies?.name ?? "Employer",
              location: row.jobs.location,
              closing_date: row.jobs.closing_date,
            },
          ]
        : [],
    );
    const closingSoonCount = saved.filter((s) => {
      if (!s.closing_date) return false;
      const days = (Date.parse(s.closing_date) - Date.now()) / (24 * 60 * 60 * 1000);
      return days >= 0 && days <= 7;
    }).length;

    return {
      first_name: firstName,
      visibility: seekerRes.data.visibility,
      headline: seekerRes.data.headline ?? "",
      location: seekerRes.data.location ?? "",
      skills_count: allSkills.length,
      profile_strength: profileStrength,
      missing_parts: missingParts,
      counts: {
        jobs: jobs.length,
        applications: apps.length,
        in_progress: inProgress,
        interviews: interviewsRes.data?.length ?? 0,
        saved: saved.length,
        closing_soon: closingSoonCount,
      },
      recent_applications: apps.slice(0, 4).map((a) => ({
        id: a.id,
        job_id: a.job_id,
        status: a.status,
        created_at: a.created_at,
        title: a.jobs?.title ?? "Vacancy",
        company_name: a.jobs?.companies?.name ?? "Employer",
        location: a.jobs?.location ?? null,
      })),
      saved_jobs: saved.slice(0, 3),
      next_interview: nextInterviewRow
        ? {
            scheduled_at: nextInterviewRow.scheduled_at,
            duration_minutes: nextInterviewRow.duration_minutes,
            mode: nextInterviewRow.mode === "online" ? "Video call" : "In person",
            job_title: nextInterviewApp?.jobs?.title ?? "Interview",
            company_name: nextInterviewApp?.jobs?.companies?.name ?? "Employer",
          }
        : null,
      boost_skills: boostSkills,
    };
  });

export const getSeekerApplications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const res = await context.supabase
      .from("applications")
      .select("id,job_id,status,cover_note,created_at,updated_at,jobs(title,location,work_type,employment_type,companies(name))")
      .eq("seeker_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (res.error) throw new Error("Could not load your applications.");

    return {
      applications: res.data.map((a) => ({
        id: a.id,
        job_id: a.job_id,
        status: a.status,
        cover_note: a.cover_note,
        created_at: a.created_at,
        updated_at: a.updated_at,
        title: a.jobs?.title ?? "Vacancy",
        company_name: a.jobs?.companies?.name ?? "Employer",
        location: a.jobs?.location ?? null,
        work_type: a.jobs?.work_type ?? null,
        employment_type: a.jobs?.employment_type ?? null,
      })),
    };
  });

export const getSeekerSavedJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    const uid = context.userId;

    const [savedRes, appsRes, skillsRes, synonymsRes, seekerRes, eduRes, expRes, certRes, projRes, seekerSkillsRes] =
      await Promise.all([
        db
          .from("saved_jobs")
          .select("job_id,created_at,jobs(id,title,location,work_type,employment_type,closing_date,status,companies(name))")
          .eq("seeker_id", uid)
          .order("created_at", { ascending: false })
          .limit(100),
        db.from("applications").select("job_id,status").eq("seeker_id", uid).limit(200),
        db.from("skills").select("id,name").limit(500),
        db.from("skill_synonyms").select("skill_id,synonym").limit(2000),
        db.from("seeker_profiles").select("headline,summary,years_experience,preferences").eq("id", uid).single(),
        db.from("education").select("institution,degree,field").eq("seeker_id", uid).limit(40),
        db.from("work_experience").select("title,description,years").eq("seeker_id", uid).limit(40),
        db.from("certifications").select("name,issuer").eq("seeker_id", uid).limit(40),
        db.from("projects").select("name,description").eq("seeker_id", uid).limit(40),
        db.from("seeker_skills").select("skills(name)").eq("seeker_id", uid).limit(100),
      ]);

    if (savedRes.error) throw new Error("Could not load saved jobs.");

    const aliases = new Map<string, string[]>();
    for (const row of synonymsRes.data ?? []) {
      const list = aliases.get(row.skill_id) ?? [];
      list.push(row.synonym);
      aliases.set(row.skill_id, list);
    }
    const taxonomy: SkillSynonymEntry[] = (skillsRes.data ?? []).map((s) => ({
      name: s.name,
      synonyms: aliases.get(s.id) ?? [],
    }));

    const stdSkills = (seekerSkillsRes.data ?? []).flatMap((s) => (s.skills ? [s.skills.name] : []));
    const customSkills = readCustomSkills(seekerRes.data?.preferences).filter(
      (c) => !stdSkills.some((s) => s.toLowerCase() === c.toLowerCase()),
    );
    const candidate = {
      skills: [...stdSkills, ...customSkills],
      education: eduRes.data ?? [],
      experience: expRes.data ?? [],
      certifications: certRes.data ?? [],
      projects: projRes.data ?? [],
      years_experience: seekerRes.data?.years_experience ?? 0,
      headline: seekerRes.data?.headline ?? null,
      summary: seekerRes.data?.summary ?? null,
    };

    const jobIds = savedRes.data.map((r) => r.job_id);
    const reqsRes =
      jobIds.length > 0
        ? await db.from("job_requirements").select("id,job_id,type,category,value,min_years").in("job_id", jobIds)
        : { data: [], error: null };

    const appStatusByJob = new Map((appsRes.data ?? []).map((a) => [a.job_id, a.status]));

    return {
      jobs: savedRes.data.flatMap((row) => {
        if (!row.jobs) return [];
        const reqs = (reqsRes.data ?? []).filter((r) => r.job_id === row.job_id);
        const match = computeMatch(candidate, reqs, taxonomy);
        return [
          {
            job_id: row.job_id,
            title: row.jobs.title,
            company_name: row.jobs.companies?.name ?? "Employer",
            location: row.jobs.location,
            work_type: row.jobs.work_type,
            employment_type: row.jobs.employment_type,
            closing_date: row.jobs.closing_date,
            status: row.jobs.status,
            score: Math.round(match.score),
            band: match.band,
            application_status: appStatusByJob.get(row.job_id) ?? null,
          },
        ];
      }),
    };
  });

export const toggleSavedJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ jobId: z.uuid(), save: z.boolean() }))
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    if (data.save) {
      const res = await db
        .from("saved_jobs")
        .upsert({ seeker_id: context.userId, job_id: data.jobId }, { onConflict: "seeker_id,job_id" });
      if (res.error) throw new Error("Could not save this job.");
      return { saved: true };
    } else {
      const res = await db
        .from("saved_jobs")
        .delete()
        .eq("seeker_id", context.userId)
        .eq("job_id", data.jobId);
      if (res.error) throw new Error("Could not remove saved job.");
      return { saved: false };
    }
  });

export const applyToJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      jobId: z.uuid(),
      coverNote: z.string().trim().max(2000).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    const latestResume = await db
      .from("resumes")
      .select("id")
      .eq("seeker_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1);

    const res = await db
      .from("applications")
      .insert({
        seeker_id: context.userId,
        job_id: data.jobId,
        resume_id: latestResume.data?.[0]?.id ?? null,
        cover_note: data.coverNote?.trim() || null,
        status: "applied",
      })
      .select("id,status")
      .single();

    if (res.error) {
      if (res.error.code === "23505") {
        throw new Error("You have already applied for this vacancy.");
      }
      throw new Error("Could not submit your application. Please try again.");
    }

    return res.data;
  });

export const withdrawApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ applicationId: z.uuid() }))
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    // Try SECURITY DEFINER RPC first (works safely under RLS without letting seekers
    // set statuses other than 'withdrawn'). Fallback to direct update if RPC isn't
    // created yet and a seeker UPDATE policy exists.
    const rpcClient = context.supabase as unknown as {
      rpc: (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: { id: string; status: string } | null; error: { code?: string; message?: string } | null }>;
    };
    const rpcRes = await rpcClient.rpc("withdraw_my_application", {
      p_application_id: data.applicationId,
    });
    if (!rpcRes.error && rpcRes.data) {
      return rpcRes.data;
    }

    const updated = await context.supabase
      .from("applications")
      .update({ status: "withdrawn" })
      .eq("id", data.applicationId)
      .eq("seeker_id", context.userId)
      .select("id,status")
      .maybeSingle();

    if (updated.error || !updated.data) {
      throw new Error(
        rpcRes.error?.message ||
          "Could not withdraw this application yet. Ask an administrator to run the withdraw_my_application SQL function in Supabase.",
      );
    }
    return updated.data;
  });
