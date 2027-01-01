import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DOCX_MIME,
  normalizeAndDedupeSkills,
  profileSchema,
  readCustomSkills,
  resolveCanonicalSkill,
  validateCvMeta,
  validateCvSignature,
} from "./phase-two";

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    const userId = context.userId;
    const [main, accountProfile] = await Promise.all([
      db
        .from("seeker_profiles")
        .select("headline,summary,location,visibility,preferences,updated_at")
        .eq("id", userId)
        .single(),
      db.from("profiles").select("full_name").eq("id", userId).single(),
    ]);
    if (main.error) throw new Error("Could not load your profile.");

    const results = await Promise.all([
      db
        .from("education")
        .select("institution,degree,field,start_year,end_year")
        .eq("seeker_id", userId)
        .limit(40),
      db
        .from("work_experience")
        .select("title,company,start_date,end_date,description,years")
        .eq("seeker_id", userId)
        .limit(40),
      db.from("certifications").select("name,issuer,year").eq("seeker_id", userId).limit(40),
      db.from("projects").select("name,description").eq("seeker_id", userId).limit(40),
      db.from("seeker_skills").select("skill_id,skills(name)").eq("seeker_id", userId).limit(100),
      db
        .from("resumes")
        .select("id,file_name,reviewed_at")
        .eq("seeker_id", userId)
        .order("created_at", { ascending: false })
        .limit(1),
    ]);

    if (results.some((result) => result.error)) {
      throw new Error("Could not load profile sections.");
    }

    const [education, experience, certifications, projects, skills, resumes] = results;
    const standardSkills = (skills.data ?? []).flatMap((entry) =>
      entry.skills ? [entry.skills.name] : [],
    );
    const customSkills = readCustomSkills(main.data.preferences).filter(
      (custom) => !standardSkills.some((std) => std.toLowerCase() === custom.toLowerCase()),
    );
    const mergedSkills = [...standardSkills, ...customSkills];

    return {
      profile: {
        headline: main.data.headline ?? "",
        summary: main.data.summary ?? "",
        location: main.data.location ?? "",
        education: education.data ?? [],
        experience: (experience.data ?? []).map((entry) => ({
          title: entry.title,
          company: entry.company,
          start_date: entry.start_date,
          end_date: entry.end_date,
          is_current: Boolean(entry.start_date && !entry.end_date),
          description: entry.description,
          years: entry.years,
        })),
        certifications: certifications.data ?? [],
        projects: projects.data ?? [],
        skills: mergedSkills,
      },
      customSkills,
      full_name: accountProfile.data?.full_name?.trim() ?? "",
      visibility: main.data.visibility,
      contact: (() => {
        const prefs =
          main.data.preferences &&
          typeof main.data.preferences === "object" &&
          !Array.isArray(main.data.preferences)
            ? (main.data.preferences as Record<string, unknown>)
            : {};
        return {
          phone: typeof prefs["phone"] === "string" ? prefs["phone"] : "",
          salary_expectation:
            typeof prefs["salary_expectation"] === "string" ? prefs["salary_expectation"] : "",
        };
      })(),
      version: main.data.updated_at,
      resume: resumes.data?.[0] ?? null,
    };
  });

export const getSkills = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [skills, synonyms] = await Promise.all([
      context.supabase.from("skills").select("id,name").order("name").limit(500),
      context.supabase
        .from("skill_synonyms")
        .select("skill_id,synonym")
        .order("synonym")
        .limit(2000),
    ]);

    if (skills.error || synonyms.error) {
      throw new Error("Could not load the standard skills list.");
    }

    const aliasesBySkill = new Map<string, string[]>();
    for (const { skill_id: skillId, synonym } of synonyms.data) {
      const aliases = aliasesBySkill.get(skillId) ?? [];
      aliases.push(synonym);
      aliasesBySkill.set(skillId, aliases);
    }

    return skills.data.map((skill) => ({
      ...skill,
      synonyms: aliasesBySkill.get(skill.id) ?? [],
    }));
  });

export const uploadCv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => {
    if (!(value instanceof FormData)) throw new Error("Choose a CV file.");

    const file = value.get("file");
    if (!(file instanceof File)) throw new Error("Choose a CV file.");
    validateCvMeta(file);
    return file;
  })
  .handler(async ({ context, data: file }) => {
    const { readDocx, requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const bytes = new Uint8Array(await file.arrayBuffer());
    validateCvSignature(bytes, file.type);
    if (file.type === DOCX_MIME) readDocx(bytes);

    const path = `${context.userId}/${crypto.randomUUID()}.${
      file.type === DOCX_MIME ? "docx" : "pdf"
    }`;
    const upload = await context.supabase.storage
      .from("resumes")
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (upload.error) {
      throw new Error("Your CV could not be uploaded. Please try again.");
    }

    const saved = await context.supabase
      .from("resumes")
      .insert({
        seeker_id: context.userId,
        storage_path: path,
        file_name: file.name.slice(0, 200),
        mime_type: file.type,
        size_bytes: file.size,
      })
      .select("id,file_name,reviewed_at")
      .single();

    if (saved.error) {
      const cleanup = await context.supabase.storage.from("resumes").remove([path]);
      if (cleanup.error) {
        console.error("Could not clean up an unregistered CV upload.", cleanup.error);
      }
      throw new Error("Could not register your CV. Please try again.");
    }

    return saved.data;
  });

export const extractCv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ resumeId: z.uuid(), consent: z.literal(true) }))
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const { checkRateLimit } = await import("./rate-limit");
    const rate = checkRateLimit(`cv-extract:${context.userId}`, {
      max: 5,
      windowMs: 60 * 60 * 1000,
    });
    if (!rate.allowed) {
      const waitMinutes = Math.max(1, Math.ceil(rate.retryAfterSeconds / 60));
      return {
        profile: null,
        error: `You have reached the limit of 5 CV extractions per hour. Please try again in about ${waitMinutes} minute${waitMinutes === 1 ? "" : "s"}, or enter your details manually.`,
      };
    }

    const resume = await context.supabase
      .from("resumes")
      .select("storage_path,mime_type,file_name")
      .eq("id", data.resumeId)
      .eq("seeker_id", context.userId)
      .single();
    if (resume.error) throw new Error("CV not found.");

    const download = await context.supabase.storage
      .from("resumes")
      .download(resume.data.storage_path);
    if (download.error) throw new Error("Could not read your CV.");

    try {
      const [{ extractProfileWithFallback }, skillsRes] = await Promise.all([
        import("./profile-ai.server"),
        context.supabase.from("skills").select("name").limit(500),
      ]);
      const knownSkills = (skillsRes.data ?? []).map((s) => s.name);
      const outcome = await extractProfileWithFallback(
        new Uint8Array(await download.data.arrayBuffer()),
        resume.data.mime_type,
        resume.data.file_name,
        knownSkills,
      );
      return {
        profile: outcome.profile,
        error: null,
        source: outcome.source,
        notice: outcome.notice,
        contact: outcome.contact,
      };
    } catch (error) {
      console.error(
        "CV extraction failed.",
        error instanceof Error ? error.message : "Unknown extraction error",
      );
      return {
        profile: null,
        source: null,
        notice: null,
        contact: null,
        error:
          "We could not read text from this CV (it may be a scanned image PDF). Your upload is safe; enter your details manually and review before saving.",
      };
    }
  });

export const saveProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      profile: profileSchema,
      reviewed: z.literal(true),
      resumeId: z.uuid().nullable(),
      version: z.string(),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    const [skillsRes, synonymsRes, prefsRes] = await Promise.all([
      db.from("skills").select("id,name").limit(500),
      db.from("skill_synonyms").select("skill_id,synonym").limit(2000),
      db.from("seeker_profiles").select("preferences").eq("id", context.userId).single(),
    ]);
    if (skillsRes.error || synonymsRes.error || prefsRes.error) {
      throw new Error("Could not validate your skills right now. Please try again.");
    }

    const aliasesBySkill = new Map<string, string[]>();
    for (const row of synonymsRes.data) {
      const list = aliasesBySkill.get(row.skill_id) ?? [];
      list.push(row.synonym);
      aliasesBySkill.set(row.skill_id, list);
    }
    const taxonomy = skillsRes.data.map((skill) => ({
      id: skill.id,
      name: skill.name,
      synonyms: aliasesBySkill.get(skill.id) ?? [],
    }));
    const idByName = new Map(skillsRes.data.map((skill) => [skill.name, skill.id]));

    const normalizedSkills = normalizeAndDedupeSkills(data.profile.skills, taxonomy);
    const standardSkillIds: string[] = [];
    const customSkills: string[] = [];

    for (const skillName of normalizedSkills) {
      const canonical = resolveCanonicalSkill(skillName, taxonomy);
      const skillId = canonical ? idByName.get(canonical) : undefined;
      if (skillId) {
        if (!standardSkillIds.includes(skillId)) standardSkillIds.push(skillId);
      } else {
        customSkills.push(skillName);
      }
    }

    // Strip UI-only `is_current` and force `end_date: null` for current roles before RPC insert.
    const experienceForDb = data.profile.experience.map((entry) => ({
      title: entry.title,
      company: entry.company,
      start_date: entry.start_date,
      end_date: entry.is_current ? null : entry.end_date,
      description: entry.description,
      years: entry.years,
    }));

    const result = await db.rpc("save_reviewed_profile", {
      p_data: {
        ...data.profile,
        experience: experienceForDb,
        skills: standardSkillIds,
      },
      p_reviewed: data.reviewed,
      ...(data.resumeId ? { p_resume_id: data.resumeId } : {}),
      ...(data.version ? { p_version: data.version } : {}),
    });
    if (result.error) throw new Error(result.error.message);

    // Persist unlisted custom skills in seeker_profiles.preferences without altering other keys.
    const existingPrefs =
      prefsRes.data.preferences &&
      typeof prefsRes.data.preferences === "object" &&
      !Array.isArray(prefsRes.data.preferences)
        ? (prefsRes.data.preferences as Record<string, unknown>)
        : {};
    const prevCustom = readCustomSkills(existingPrefs);
    const customChanged =
      prevCustom.length !== customSkills.length ||
      prevCustom.some((val, idx) => val !== customSkills[idx]);

    if (customChanged) {
      const prefsUpdate = await db
        .from("seeker_profiles")
        .update({
          preferences: {
            ...existingPrefs,
            custom_skills: customSkills,
          },
        })
        .eq("id", context.userId);
      if (prefsUpdate.error) {
        throw new Error(
          "Your core profile saved, but custom skills could not be updated. Please save again.",
        );
      }
    }

    return { saved: true, customSkills };
  });

export const updateSeekerVisibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      visibility: z.enum(["public", "employers_on_apply", "hidden"]),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const updated = await context.supabase
      .from("seeker_profiles")
      .update({ visibility: data.visibility })
      .eq("id", context.userId)
      .select("visibility,updated_at")
      .single();

    if (updated.error) {
      throw new Error("Could not update your profile visibility. Please try again.");
    }
    return updated.data;
  });

export const updateSeekerContactPrefs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      phone: z.string().trim().max(40),
      salary_expectation: z.string().trim().max(80),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    const existing = await db
      .from("seeker_profiles")
      .select("preferences")
      .eq("id", context.userId)
      .single();
    if (existing.error) {
      throw new Error("Could not load your profile preferences.");
    }

    const base =
      existing.data.preferences &&
      typeof existing.data.preferences === "object" &&
      !Array.isArray(existing.data.preferences)
        ? (existing.data.preferences as Record<string, unknown>)
        : {};

    const updated = await db
      .from("seeker_profiles")
      .update({
        preferences: {
          ...base,
          phone: data.phone,
          salary_expectation: data.salary_expectation,
        },
      })
      .eq("id", context.userId)
      .select("updated_at")
      .single();

    if (updated.error) {
      throw new Error("Could not save contact details. Please try again.");
    }

    return {
      phone: data.phone,
      salary_expectation: data.salary_expectation,
    };
  });
