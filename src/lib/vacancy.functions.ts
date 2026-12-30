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

    const company = await context.supabase
      .from("companies")
      .select("id,name,verified")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (company.error) {
      throw new Error("Your company profile could not be found.");
    }

    const jobs = await context.supabase
      .from("jobs")
      .select("id,title,status,location,updated_at")
      .eq("company_id", company.data.id)
      .order("updated_at", { ascending: false })
      .limit(50);
    if (jobs.error) throw new Error("Could not load your vacancies.");

    if (!data.id) {
      return {
        company: company.data,
        jobs: jobs.data,
        job: null,
        requirements: [],
      };
    }

    const job = await context.supabase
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

    const requirements = await context.supabase
      .from("job_requirements")
      .select("type,category,value,min_years")
      .eq("job_id", data.id)
      .order("created_at")
      .limit(100);
    if (requirements.error) throw new Error("Could not load requirements.");

    return {
      company: company.data,
      jobs: jobs.data,
      job: job.data,
      requirements: requirements.data,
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

    return { id: result.data };
  });
