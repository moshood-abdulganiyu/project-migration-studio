import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { validateCompanyStatus, vacancySchema } from "./phase-two";

export const getVacancyWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.uuid().nullable() }))
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const company = await db
      .from("companies")
      .select("id,name,verified")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (company.error) {
      throw new Error("Your company profile could not be found.");
    }

    const [jobs, eligibleCandidates] = await Promise.all([
      db
        .from("jobs")
        .select("id,title,status,location,work_type,employment_type,closing_date,created_at,updated_at")
        .eq("company_id", company.data.id)
        .order("updated_at", { ascending: false })
        .limit(50),
      db
        .from("seeker_profiles")
        .select("id", { count: "exact", head: true })
        .neq("visibility", "hidden"),
    ]);
    if (jobs.error) throw new Error("Could not load your vacancies.");

    const jobIds = jobs.data.map((j) => j.id);
    const appsRes =
      jobIds.length > 0
        ? await db.from("applications").select("job_id").in("job_id", jobIds).limit(1000)
        : { data: [], error: null };

    const appCounts = new Map<string, number>();
    for (const app of appsRes.data ?? []) {
      appCounts.set(app.job_id, (appCounts.get(app.job_id) ?? 0) + 1);
    }

    const enrichedJobs = jobs.data.map((item) => ({
      ...item,
      applicants_count: appCounts.get(item.id) ?? 0,
      recommended_count: item.status === "published" ? (eligibleCandidates.count ?? 0) : 0,
    }));

    if (!data.id) {
      return {
        company: company.data,
        jobs: enrichedJobs,
        job: null,
        requirements: [],
        recommended_candidates: eligibleCandidates.count ?? 0,
      };
    }

    const job = await db
      .from("jobs")
      .select(
        "id,title,department,location,work_type,employment_type,salary_min,salary_max,description,closing_date,status,updated_at",
      )
      .eq("id", data.id)
      .eq("company_id", company.data.id)
      .single();
    if (job.error) {
      throw new Error("Vacancy not found or not owned by your company.");
    }

    const requirements = await db
      .from("job_requirements")
      .select("type,category,value,min_years")
      .eq("job_id", data.id)
      .order("created_at")
      .limit(100);
    if (requirements.error) throw new Error("Could not load requirements.");

    return {
      company: company.data,
      jobs: enrichedJobs,
      job: job.data,
      requirements: requirements.data,
      recommended_candidates: eligibleCandidates.count ?? 0,
    };
  });

export const saveVacancy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      vacancy: vacancySchema,
      id: z.uuid().nullable(),
      version: z.string().nullable(),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const company = await context.supabase
      .from("companies")
      .select("verified")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (company.error) throw new Error("Company profile required.");

    validateCompanyStatus(company.data.verified, data.vacancy.status);

    const result = await context.supabase.rpc("save_employer_vacancy", {
      p_data: data.vacancy,
      ...(data.id ? { p_job_id: data.id } : {}),
      ...(data.version ? { p_version: data.version } : {}),
    });
    if (result.error) throw new Error(result.error.message);

    return { id: result.data, status: data.vacancy.status };
  });

export const setVacancyStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      id: z.uuid(),
      status: z.enum(["draft", "published", "closed"]),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const company = await context.supabase
      .from("companies")
      .select("id,verified")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (company.error) throw new Error("Company profile required.");

    validateCompanyStatus(company.data.verified, data.status);

    const updated = await context.supabase
      .from("jobs")
      .update({ status: data.status })
      .eq("id", data.id)
      .eq("company_id", company.data.id)
      .select("id,status")
      .single();
    if (updated.error) throw new Error(updated.error.message || "Could not update vacancy status.");

    return updated.data;
  });

export const deleteDraftVacancy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.uuid() }))
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const company = await context.supabase
      .from("companies")
      .select("id")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (company.error) throw new Error("Company profile required.");

    const deleted = await context.supabase
      .from("jobs")
      .delete()
      .eq("id", data.id)
      .eq("company_id", company.data.id)
      .eq("status", "draft")
      .select("id")
      .single();
    if (deleted.error) {
      throw new Error("Only draft vacancies can be deleted.");
    }

    return { deleted: true, id: deleted.data.id };
  });

const MAX_JD_BYTES = 5 * 1024 * 1024;
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const extractJobDescriptionFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => {
    if (!(value instanceof FormData)) throw new Error("Choose a job description file.");
    const file = value.get("file");
    if (!(file instanceof File)) throw new Error("Choose a job description file.");
    if (file.size === 0 || file.size > MAX_JD_BYTES) {
      throw new Error("Choose a non-empty .docx, .txt, or .md file up to 5 MB.");
    }
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    const allowedExt = ext === "docx" || ext === "txt" || ext === "md";
    if (!allowedExt) {
      throw new Error("Upload a .docx, .txt, or .md job description file.");
    }
    return file;
  })
  .handler(async ({ context, data: file }) => {
    const { readDocx, requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    let text = "";

    if (ext === "docx" || file.type === DOCX_MIME) {
      text = readDocx(bytes);
    } else {
      text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    }

    const cleaned = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 20000);
    if (!cleaned) {
      throw new Error("No readable text was found in this file.");
    }
    return { text: cleaned, fileName: file.name };
  });
