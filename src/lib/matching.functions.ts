import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  computeMatch,
  type MatchResult,
  type SkillSynonymEntry,
} from "./matching";
import { readCustomSkills } from "./phase-two";

type SkillRow = { id: string; name: string };
type SynonymRow = { skill_id: string; synonym: string };

function buildTaxonomy(skills: SkillRow[], synonyms: SynonymRow[]): SkillSynonymEntry[] {
  const aliasesBySkill = new Map<string, string[]>();
  for (const row of synonyms) {
    const aliases = aliasesBySkill.get(row.skill_id) ?? [];
    aliases.push(row.synonym);
    aliasesBySkill.set(row.skill_id, aliases);
  }
  return skills.map((skill) => ({
    name: skill.name,
    synonyms: aliasesBySkill.get(skill.id) ?? [],
  }));
}

export type SeekerJobMatchItem = {
  job: {
    id: string;
    title: string;
    department: string | null;
    location: string | null;
    work_type: string | null;
    employment_type: string | null;
    salary_min: number | null;
    salary_max: number | null;
    description: string;
    closing_date: string | null;
    created_at: string;
    company_name: string;
    company_verified: boolean;
  };
  match: MatchResult;
  requirement_count: number;
  application_status: string | null;
  saved: boolean;
};

export type SeekerMatchesPayload = {
  profile_summary: {
    headline: string;
    skills_count: number;
    education_count: number;
    experience_count: number;
    certifications_count: number;
    years_experience: number;
  };
  items: SeekerJobMatchItem[];
};

export const getSeekerMatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SeekerMatchesPayload> => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    const userId = context.userId;

    const [
      profileRes,
      educationRes,
      experienceRes,
      certificationsRes,
      projectsRes,
      seekerSkillsRes,
      skillsRes,
      synonymsRes,
      jobsRes,
      applicationsRes,
      savedJobsRes,
    ] = await Promise.all([
      db
        .from("seeker_profiles")
        .select("headline,summary,years_experience,preferences")
        .eq("id", userId)
        .single(),
      db
        .from("education")
        .select("institution,degree,field")
        .eq("seeker_id", userId)
        .limit(40),
      db
        .from("work_experience")
        .select("title,description,years")
        .eq("seeker_id", userId)
        .limit(40),
      db
        .from("certifications")
        .select("name,issuer")
        .eq("seeker_id", userId)
        .limit(40),
      db.from("projects").select("name,description").eq("seeker_id", userId).limit(40),
      db.from("seeker_skills").select("skills(name)").eq("seeker_id", userId).limit(100),
      db.from("skills").select("id,name").limit(500),
      db.from("skill_synonyms").select("skill_id,synonym").limit(2000),
      db
        .from("jobs")
        .select(
          "id,title,department,location,work_type,employment_type,salary_min,salary_max,description,closing_date,created_at,companies(name,verified)",
        )
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(50),
      db.from("applications").select("job_id,status").eq("seeker_id", userId).limit(200),
      db.from("saved_jobs").select("job_id").eq("seeker_id", userId).limit(200),
    ]);

    if (
      profileRes.error ||
      educationRes.error ||
      experienceRes.error ||
      certificationsRes.error ||
      projectsRes.error ||
      seekerSkillsRes.error ||
      skillsRes.error ||
      synonymsRes.error ||
      jobsRes.error ||
      applicationsRes.error ||
      savedJobsRes.error
    ) {
      throw new Error("Could not load job matches right now. Please try again.");
    }

    const taxonomy = buildTaxonomy(skillsRes.data, synonymsRes.data);
    const jobIds = jobsRes.data.map((job) => job.id);
    const requirementsRes =
      jobIds.length > 0
        ? await db
            .from("job_requirements")
            .select("id,job_id,type,category,value,min_years")
            .in("job_id", jobIds)
            .limit(1000)
        : { data: [], error: null };

    if (requirementsRes.error) {
      throw new Error("Could not load job requirements.");
    }

    const reqsByJob = new Map<
      string,
      Array<{
        id: string;
        type: "essential" | "preferred";
        category: "skill" | "education" | "experience" | "certification" | "other";
        value: string;
        min_years: number | null;
      }>
    >();
    for (const req of requirementsRes.data) {
      const list = reqsByJob.get(req.job_id) ?? [];
      list.push({
        id: req.id,
        type: req.type,
        category: req.category,
        value: req.value,
        min_years: req.min_years,
      });
      reqsByJob.set(req.job_id, list);
    }

    const standardSkills = seekerSkillsRes.data.flatMap((entry) =>
      entry.skills ? [entry.skills.name] : [],
    );
    const customSkills = readCustomSkills(profileRes.data.preferences).filter(
      (custom) => !standardSkills.some((std) => std.toLowerCase() === custom.toLowerCase()),
    );
    const candidateSkills = [...standardSkills, ...customSkills];

    // Strictly pass non-protected fields into the deterministic scoring function.
    const candidate = {
      skills: candidateSkills,
      education: educationRes.data,
      experience: experienceRes.data,
      certifications: certificationsRes.data,
      projects: projectsRes.data,
      years_experience: profileRes.data.years_experience,
      headline: profileRes.data.headline,
      summary: profileRes.data.summary,
    };

    const applicationByJob = new Map<string, string>();
    for (const app of applicationsRes.data) {
      applicationByJob.set(app.job_id, app.status);
    }
    const savedSet = new Set(savedJobsRes.data.map((entry) => entry.job_id));

    const items: SeekerJobMatchItem[] = jobsRes.data.map((job) => {
      const reqs = reqsByJob.get(job.id) ?? [];
      const match = computeMatch(candidate, reqs, taxonomy);
      return {
        job: {
          id: job.id,
          title: job.title,
          department: job.department,
          location: job.location,
          work_type: job.work_type,
          employment_type: job.employment_type,
          salary_min: job.salary_min,
          salary_max: job.salary_max,
          description: job.description,
          closing_date: job.closing_date,
          created_at: job.created_at,
          company_name: job.companies?.name ?? "Employer",
          company_verified: job.companies?.verified ?? false,
        },
        match,
        requirement_count: reqs.length,
        application_status: applicationByJob.get(job.id) ?? null,
        saved: savedSet.has(job.id),
      };
    });

    items.sort((a, b) => {
      if (a.match.essentials_met !== b.match.essentials_met) {
        return a.match.essentials_met ? -1 : 1;
      }
      if (a.match.score !== b.match.score) {
        return b.match.score - a.match.score;
      }
      return b.job.created_at.localeCompare(a.job.created_at);
    });

    return {
      profile_summary: {
        headline: profileRes.data.headline ?? "",
        skills_count: candidateSkills.length,
        education_count: educationRes.data.length,
        experience_count: experienceRes.data.length,
        certifications_count: certificationsRes.data.length,
        years_experience: profileRes.data.years_experience,
      },
      items,
    };
  });

export type EmployerCandidateMatchItem = {
  candidate_id: string;
  headline: string;
  years_experience: number;
  visibility: "public" | "employers_on_apply" | "hidden";
  application_status: string | null;
  skills: string[];
  match: MatchResult;
};

export type EmployerJobMatchesPayload = {
  job: {
    id: string;
    title: string;
    location: string | null;
    work_type: string | null;
    employment_type: string | null;
    status: "draft" | "published" | "closed";
    requirement_count: number;
  };
  candidates: EmployerCandidateMatchItem[];
};

export const getEmployerJobMatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ jobId: z.uuid() }))
  .handler(async ({ context, data }): Promise<EmployerJobMatchesPayload> => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const companyRes = await db
      .from("companies")
      .select("id")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (companyRes.error) throw new Error("Company profile not found.");

    const jobRes = await db
      .from("jobs")
      .select("id,title,location,work_type,employment_type,status")
      .eq("id", data.jobId)
      .eq("company_id", companyRes.data.id)
      .single();
    if (jobRes.error) throw new Error("Vacancy not found or not owned by your company.");

    const [requirementsRes, skillsRes, synonymsRes, applicationsRes, visibleProfilesRes] =
      await Promise.all([
        db
          .from("job_requirements")
          .select("id,type,category,value,min_years")
          .eq("job_id", data.jobId)
          .limit(100),
        db.from("skills").select("id,name").limit(500),
        db.from("skill_synonyms").select("skill_id,synonym").limit(2000),
        db
          .from("applications")
          .select("seeker_id,status")
          .eq("job_id", data.jobId)
          .limit(200),
        // RLS guarantees employers only see `public` profiles or applicants to their jobs.
        db
          .from("seeker_profiles")
          .select("id,headline,summary,years_experience,visibility,preferences")
          .neq("visibility", "hidden")
          .limit(100),
      ]);

    if (
      requirementsRes.error ||
      skillsRes.error ||
      synonymsRes.error ||
      applicationsRes.error ||
      visibleProfilesRes.error
    ) {
      throw new Error("Could not load candidate matches.");
    }

    const taxonomy = buildTaxonomy(skillsRes.data, synonymsRes.data);
    const applicationStatusBySeeker = new Map<string, string>();
    for (const app of applicationsRes.data) {
      applicationStatusBySeeker.set(app.seeker_id, app.status);
    }

    const visibleIds = visibleProfilesRes.data.map((profile) => profile.id);
    if (visibleIds.length === 0) {
      return {
        job: { ...jobRes.data, requirement_count: requirementsRes.data.length },
        candidates: [],
      };
    }

    const [eduRes, expRes, certRes, projRes, skillLinksRes] = await Promise.all([
      db
        .from("education")
        .select("seeker_id,institution,degree,field")
        .in("seeker_id", visibleIds)
        .limit(1000),
      db
        .from("work_experience")
        .select("seeker_id,title,description,years")
        .in("seeker_id", visibleIds)
        .limit(1000),
      db
        .from("certifications")
        .select("seeker_id,name,issuer")
        .in("seeker_id", visibleIds)
        .limit(1000),
      db
        .from("projects")
        .select("seeker_id,name,description")
        .in("seeker_id", visibleIds)
        .limit(1000),
      db
        .from("seeker_skills")
        .select("seeker_id,skills(name)")
        .in("seeker_id", visibleIds)
        .limit(2000),
    ]);

    if (
      eduRes.error ||
      expRes.error ||
      certRes.error ||
      projRes.error ||
      skillLinksRes.error
    ) {
      throw new Error("Could not load candidate qualifications.");
    }

    const groupBySeeker = <T extends { seeker_id: string }>(rows: T[]) => {
      const map = new Map<string, T[]>();
      for (const row of rows) {
        const list = map.get(row.seeker_id) ?? [];
        list.push(row);
        map.set(row.seeker_id, list);
      }
      return map;
    };

    const eduMap = groupBySeeker(eduRes.data);
    const expMap = groupBySeeker(expRes.data);
    const certMap = groupBySeeker(certRes.data);
    const projMap = groupBySeeker(projRes.data);
    const skillsMap = new Map<string, string[]>();
    for (const row of skillLinksRes.data) {
      if (!row.skills) continue;
      const list = skillsMap.get(row.seeker_id) ?? [];
      list.push(row.skills.name);
      skillsMap.set(row.seeker_id, list);
    }

    const candidates: EmployerCandidateMatchItem[] = visibleProfilesRes.data.map((profile) => {
      const standardSkills = skillsMap.get(profile.id) ?? [];
      const customSkills = readCustomSkills(profile.preferences).filter(
        (custom) => !standardSkills.some((std) => std.toLowerCase() === custom.toLowerCase()),
      );
      const skills = [...standardSkills, ...customSkills];
      // Strictly exclude identity/protected attributes when scoring.
      const match = computeMatch(
        {
          skills,
          education: eduMap.get(profile.id) ?? [],
          experience: expMap.get(profile.id) ?? [],
          certifications: certMap.get(profile.id) ?? [],
          projects: projMap.get(profile.id) ?? [],
          years_experience: profile.years_experience,
          headline: profile.headline,
          summary: profile.summary,
        },
        requirementsRes.data,
        taxonomy,
      );
      return {
        candidate_id: profile.id,
        headline: profile.headline ?? "Candidate profile",
        years_experience: profile.years_experience,
        visibility: profile.visibility,
        application_status: applicationStatusBySeeker.get(profile.id) ?? null,
        skills,
        match,
      };
    });

    candidates.sort((a, b) => {
      if (a.match.essentials_met !== b.match.essentials_met) {
        return a.match.essentials_met ? -1 : 1;
      }
      if (a.match.score !== b.match.score) {
        return b.match.score - a.match.score;
      }
      return a.candidate_id.localeCompare(b.candidate_id);
    });

    return {
      job: { ...jobRes.data, requirement_count: requirementsRes.data.length },
      candidates,
    };
  });
