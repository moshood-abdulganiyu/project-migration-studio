import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DOCX_MIME, profileSchema, validateCvMeta, validateCvSignature } from "./phase-two";

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");

    const db = context.supabase;
    const userId = context.userId;
    const main = await db
      .from("seeker_profiles")
      .select("headline,summary,location,updated_at")
      .eq("id", userId)
      .single();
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
    return {
      profile: {
        headline: main.data.headline ?? "",
        summary: main.data.summary ?? "",
        location: main.data.location ?? "",
        education: education.data ?? [],
        experience: experience.data ?? [],
        certifications: certifications.data ?? [],
        projects: projects.data ?? [],
        skills: (skills.data ?? []).flatMap((entry) => (entry.skills ? [entry.skills.name] : [])),
      },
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
    const { consumeCvExtractionQuota, requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "job_seeker");
    // Consume the shared database quota before reading the private file or calling AI.
    // The quota function is service-role only, so it needs the server client.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await consumeCvExtractionQuota(supabaseAdmin, context.userId);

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
      const { extractProfile } = await import("./profile-ai.server");
      const profile = await extractProfile(
        new Uint8Array(await download.data.arrayBuffer()),
        resume.data.mime_type,
        resume.data.file_name,
      );
      return { profile, error: null };
    } catch (error) {
      console.error(
        "CV extraction failed.",
        error instanceof Error ? error.message : "Unknown extraction error",
      );
      return {
        profile: null,
        error:
          "We could not read this CV. Your upload is safe; enter your details manually and review before saving.",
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

    const names = [...new Set(data.profile.skills)];
    const skills = names.length
      ? await context.supabase.from("skills").select("id,name").in("name", names)
      : { data: [], error: null };
    if (skills.error || skills.data?.length !== names.length) {
      throw new Error("Select all skills from the standard skills list before saving.");
    }

    const result = await context.supabase.rpc("save_reviewed_profile", {
      p_data: {
        ...data.profile,
        skills: skills.data.map((skill) => skill.id),
      },
      p_reviewed: data.reviewed,
      ...(data.resumeId ? { p_resume_id: data.resumeId } : {}),
      ...(data.version ? { p_version: data.version } : {}),
    });
    if (result.error) throw new Error(result.error.message);

    return { saved: true };
  });
