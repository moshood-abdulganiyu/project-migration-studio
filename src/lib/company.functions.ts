import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  companyEditorSchema,
  parseCompanyDescription,
  serializeCompanyDescription,
  verificationSubmissionSchema,
  type ParsedCompanyProfile,
} from "./company-profile";

/**
 * Translate Postgres errors from company updates into actionable messages and log the
 * real cause server-side, so database faults are never hidden behind a generic message.
 */
function companyWriteError(
  error: { code?: string; message?: string },
  fallback: string,
): Error {
  console.error("Company update failed.", error.code, error.message);
  if (error.code === "42703" && error.message?.includes("suspended")) {
    return new Error(
      "Company profiles cannot be saved right now because of a database configuration issue. Our team has been notified; please try again later.",
    );
  }
  if (error.code === "42501") {
    return new Error("You do not have permission to update this company profile.");
  }
  if (error.code === "PGRST116") {
    return new Error("Company profile not found or no longer owned by your account.");
  }
  return new Error(fallback);
}

function formatCompanyRow(row: {
  id: string;
  name: string;
  location: string | null;
  website: string | null;
  description: string | null;
  verified: boolean;
  created_at: string;
  updated_at: string;
}): ParsedCompanyProfile {
  const { about, meta } = parseCompanyDescription(row.description, row.verified);
  return {
    id: row.id,
    name: row.name,
    location: row.location ?? "",
    website: row.website ?? "",
    about,
    verified: row.verified,
    created_at: row.created_at,
    updated_at: row.updated_at,
    meta,
  };
}

export const getCompanyProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const [companyRes, ownerRes] = await Promise.all([
      db
        .from("companies")
        .select("id,name,location,website,description,verified,created_at,updated_at")
        .eq("owner_id", context.userId)
        .order("created_at")
        .limit(1)
        .single(),
      db.from("profiles").select("full_name,email").eq("id", context.userId).single(),
    ]);

    if (companyRes.error) {
      throw new Error("Could not load your company profile.");
    }

    const jobsRes = await db
      .from("jobs")
      .select("status")
      .eq("company_id", companyRes.data.id)
      .limit(200);

    const jobs = jobsRes.error ? [] : jobsRes.data;
    return {
      company: formatCompanyRow(companyRes.data),
      owner: {
        full_name: ownerRes.data?.full_name || "Account owner",
        email: ownerRes.data?.email || "",
      },
      stats: {
        drafts: jobs.filter((job) => job.status === "draft").length,
        published: jobs.filter((job) => job.status === "published").length,
        closed: jobs.filter((job) => job.status === "closed").length,
      },
    };
  });

export const saveCompanyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      company: companyEditorSchema,
      version: z.string(),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const normalizedWebsite = data.company.website
      ? /^https?:\/\//i.test(data.company.website)
        ? data.company.website
        : `https://${data.company.website}`
      : null;

    const current = await context.supabase
      .from("companies")
      .select("id,description,verified,updated_at")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (current.error) throw new Error("Company profile not found.");
    if (data.version && current.data.updated_at !== data.version) {
      throw new Error("Company profile changed. Reload the page before saving.");
    }

    const { meta: prevMeta } = parseCompanyDescription(
      current.data.description,
      current.data.verified,
    );
    const nextMeta = {
      ...prevMeta,
      rc_number: data.company.rc_number,
      industry: data.company.industry,
      company_size: data.company.company_size,
      state: data.company.state,
      city: data.company.city,
      benefits: data.company.benefits,
      offices: data.company.offices,
    };

    const computedLocation = [data.company.city, data.company.state]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(", ");

    // `verified` is intentionally omitted — only administrators can modify it.
    const updated = await context.supabase
      .from("companies")
      .update({
        name: data.company.name,
        location: computedLocation || null,
        website: normalizedWebsite,
        description: serializeCompanyDescription(data.company.about, nextMeta),
      })
      .eq("id", current.data.id)
      .eq("owner_id", context.userId)
      .select("id,name,location,website,description,verified,created_at,updated_at")
      .single();

    if (updated.error) {
      throw companyWriteError(updated.error, "Could not save your company profile. Please try again.");
    }

    return {
      company: formatCompanyRow(updated.data),
    };
  });

export const submitCompanyVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      submission: verificationSubmissionSchema,
      version: z.string(),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    if (
      data.submission.method === "documents" &&
      !data.submission.cac_certificate
    ) {
      throw new Error("Upload your CAC certificate before submitting for verification.");
    }
    if (
      data.submission.method === "work_email" &&
      (!data.submission.work_email_code || data.submission.work_email_code.trim().length < 6)
    ) {
      throw new Error("Enter the 6-digit verification code for your work email.");
    }

    const current = await context.supabase
      .from("companies")
      .select("id,description,verified,updated_at")
      .eq("owner_id", context.userId)
      .order("created_at")
      .limit(1)
      .single();
    if (current.error) throw new Error("Company profile not found.");
    if (data.version && current.data.updated_at !== data.version) {
      throw new Error("Company profile changed. Reload the page before submitting.");
    }

    const { about, meta: prevMeta } = parseCompanyDescription(
      current.data.description,
      current.data.verified,
    );

    const nextMeta = {
      ...prevMeta,
      rc_number: data.submission.rc_number,
      verification_method: data.submission.method,
      verification_status: current.data.verified ? ("approved" as const) : ("pending" as const),
      cac_certificate: data.submission.cac_certificate ?? prevMeta.cac_certificate,
      auth_letter: data.submission.auth_letter ?? prevMeta.auth_letter,
      work_email_verified:
        data.submission.method === "work_email" ? true : prevMeta.work_email_verified,
      submitted_at: new Date().toISOString(),
      admin_note: null,
    };

    const updated = await context.supabase
      .from("companies")
      .update({
        description: serializeCompanyDescription(about, nextMeta),
      })
      .eq("id", current.data.id)
      .eq("owner_id", context.userId)
      .select("id,name,location,website,description,verified,created_at,updated_at")
      .single();

    if (updated.error) {
      throw companyWriteError(
        updated.error,
        "Could not submit verification details. Please try again.",
      );
    }

    return {
      company: formatCompanyRow(updated.data),
    };
  });
