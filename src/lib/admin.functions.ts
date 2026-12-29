import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  computeVerificationSignals,
  parseCompanyDescription,
  serializeCompanyDescription,
  type ParsedCompanyProfile,
  type VerificationSignals,
} from "./company-profile";

export type AdminVerificationCompany = ParsedCompanyProfile & {
  owner_id: string;
  owner_name: string;
  owner_email: string;
  jobs_total: number;
  jobs_published: number;
  jobs_draft: number;
  signals: VerificationSignals;
};

export type AdminNavCounts = {
  employers_waiting: number;
  jobs_to_review: number;
  open_complaints: number;
};

export const getAdminNavCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminNavCounts> => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    const db = context.supabase;
    const [unverifiedRes, draftJobsRes, openReportsRes] = await Promise.all([
      db.from("companies").select("id", { count: "exact", head: true }).eq("verified", false),
      db.from("jobs").select("id", { count: "exact", head: true }).eq("status", "draft"),
      db.from("reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    ]);

    return {
      employers_waiting: unverifiedRes.count ?? 0,
      jobs_to_review: draftJobsRes.count ?? 0,
      open_complaints: openReportsRes.count ?? 0,
    };
  });

export const getAdminVerificationQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ companies: AdminVerificationCompany[] }> => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    const db = context.supabase;
    const [companiesRes, profilesRes, jobsRes] = await Promise.all([
      db
        .from("companies")
        .select("id,owner_id,name,location,website,description,verified,created_at,updated_at")
        .order("verified", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(200),
      db.from("profiles").select("id,full_name,email").limit(500),
      db.from("jobs").select("company_id,status").limit(1000),
    ]);

    if (companiesRes.error || profilesRes.error || jobsRes.error) {
      throw new Error("Could not load the employer verification queue.");
    }

    const profileById = new Map(profilesRes.data.map((p) => [p.id, p]));
    const jobCounts = new Map<string, { total: number; published: number; draft: number }>();
    for (const job of jobsRes.data) {
      const counts = jobCounts.get(job.company_id) ?? { total: 0, published: 0, draft: 0 };
      counts.total += 1;
      if (job.status === "published") counts.published += 1;
      if (job.status === "draft") counts.draft += 1;
      jobCounts.set(job.company_id, counts);
    }

    return {
      companies: companiesRes.data.map((row) => {
        const owner = profileById.get(row.owner_id);
        const ownerEmail = owner?.email || "";
        const counts = jobCounts.get(row.id) ?? { total: 0, published: 0, draft: 0 };
        const { about, meta } = parseCompanyDescription(row.description, row.verified);
        const parsed: ParsedCompanyProfile = {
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
        return {
          ...parsed,
          owner_id: row.owner_id,
          owner_name: owner?.full_name || "Employer account",
          owner_email: ownerEmail,
          jobs_total: counts.total,
          jobs_published: counts.published,
          jobs_draft: counts.draft,
          signals: computeVerificationSignals(parsed, ownerEmail),
        };
      }),
    };
  });

export const decideCompanyVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      companyId: z.uuid(),
      action: z.enum(["approve", "request_info", "reject", "undo"]),
      note: z.string().trim().max(1000).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    if (
      (data.action === "request_info" || data.action === "reject") &&
      (!data.note || data.note.trim().length < 5)
    ) {
      throw new Error(
        data.action === "request_info"
          ? "Enter a message explaining what information the employer should provide."
          : "Enter a clear reason for rejecting this verification.",
      );
    }

    const existing = await context.supabase
      .from("companies")
      .select("id,description,verified")
      .eq("id", data.companyId)
      .single();
    if (existing.error) {
      throw new Error("Employer organisation not found.");
    }

    const { about, meta } = parseCompanyDescription(existing.data.description, existing.data.verified);
    const verified = data.action === "approve";
    const statusMap = {
      approve: "approved",
      request_info: "info_requested",
      reject: "rejected",
      undo: "pending",
    } as const;

    const nextMeta = {
      ...meta,
      verification_status: statusMap[data.action],
      decided_at: data.action === "undo" ? null : new Date().toISOString(),
      admin_note: data.action === "undo" ? null : data.note?.trim() || null,
    };

    const updated = await context.supabase
      .from("companies")
      .update({
        verified,
        description: serializeCompanyDescription(about, nextMeta),
      })
      .eq("id", data.companyId)
      .select("id,name,verified,updated_at")
      .single();

    if (updated.error) {
      throw new Error("Could not update company verification status.");
    }

    return {
      company: updated.data,
      action: data.action,
    };
  });
