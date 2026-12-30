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
import { detectJobFlags, type JobFlag } from "./admin-helpers";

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

async function logAdminAudit(
  supabase: unknown,
  entry: {
    action: string;
    targetType: "company" | "account" | "job" | "complaint";
    targetId: string;
    targetLabel?: string;
    note?: string | null;
  },
) {
  // Uses the SECURITY DEFINER RPC created in Supabase SQL Editor (not yet in generated types).
  try {
    const client = supabase as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
    };
    const { error } = await client.rpc("record_admin_audit", {
      p_action: entry.action,
      p_target_type: entry.targetType,
      p_target_id: entry.targetId,
      p_details: {
        target_label: entry.targetLabel ?? null,
        note: entry.note ?? null,
      },
    });
    if (error) {
      console.warn("Audit log RPC failed:", error);
    }
  } catch (err) {
    console.warn("Audit log RPC error:", err);
  }
}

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

    const actionLabels = {
      approve: "Approved verification",
      request_info: "Requested more info",
      reject: "Rejected verification",
      undo: "Reverted verification decision",
    } as const;
    await logAdminAudit(context.supabase, {
      action: actionLabels[data.action],
      targetType: "company",
      targetId: updated.data.id,
      targetLabel: updated.data.name,
      note: data.note ?? null,
    });

    return {
      company: updated.data,
      action: data.action,
    };
  });

export const getAdminDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    const db = context.supabase;
    const [
      meRes,
      profilesRes,
      rolesRes,
      companiesRes,
      jobsRes,
      reportsRes,
      appsCountRes,
      auditRes,
    ] = await Promise.all([
      db.from("profiles").select("full_name").eq("id", context.userId).single(),
      db.from("profiles").select("id,created_at,suspended").limit(1000),
      db.from("user_roles").select("user_id,role").limit(1000),
      db.from("companies").select("id,name,verified,created_at").order("created_at", { ascending: true }).limit(500),
      db.from("jobs").select("id,title,description,status,created_at").order("created_at", { ascending: false }).limit(500),
      db.from("reports").select("id,reason,target_type,status,created_at").order("created_at", { ascending: false }).limit(200),
      db.from("applications").select("id", { count: "exact", head: true }),
      db.from("audit_log").select("id,action,target_type,created_at,details").order("created_at", { ascending: false }).limit(10),
    ]);

    const roles = rolesRes.data ?? [];
    const roleCount = (r: string) => roles.filter((x) => x.role === r).length;
    const companies = companiesRes.data ?? [];
    const unverifiedCompanies = companies.filter((c) => !c.verified);
    const jobs = jobsRes.data ?? [];
    const flaggedJobs = jobs.filter((j) => detectJobFlags(j.title, j.description).length > 0);
    const draftJobs = jobs.filter((j) => j.status === "draft");
    const openReports = (reportsRes.data ?? []).filter((r) => r.status === "open" || r.status === "reviewing");

    // Weekly sign-ups (last 7 days)
    const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const now = new Date();
    const roleByUser = new Map(roles.map((r) => [r.user_id, r.role]));
    const buckets: Array<{ label: string; isoDate: string; all: number; seekers: number; employers: number }> = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const isoDate = d.toISOString().slice(0, 10);
      buckets.push({ label: dayLabels[d.getDay()] ?? "", isoDate, all: 0, seekers: 0, employers: 0 });
    }
    const bucketByDate = new Map(buckets.map((b) => [b.isoDate, b]));
    for (const p of profilesRes.data ?? []) {
      const b = bucketByDate.get(p.created_at.slice(0, 10));
      if (!b) continue;
      b.all += 1;
      const r = roleByUser.get(p.id);
      if (r === "job_seeker") b.seekers += 1;
      if (r === "employer") b.employers += 1;
    }

    const needsAction: Array<{
      tag: string;
      tone: "warn" | "danger";
      title: string;
      text: string;
      to: "/admin/verification" | "/admin/moderation" | "/admin/complaints";
    }> = [];

    for (const c of unverifiedCompanies.slice(0, 2)) {
      needsAction.push({
        tag: "Verify",
        tone: "warn",
        title: c.name,
        text: `Waiting since ${new Date(c.created_at).toLocaleDateString("en-NG")}`,
        to: "/admin/verification",
      });
    }
    for (const j of flaggedJobs.slice(0, 2)) {
      const firstFlag = detectJobFlags(j.title, j.description)[0];
      needsAction.push({
        tag: "Flagged",
        tone: "danger",
        title: j.title,
        text: firstFlag ? `Auto-flagged: ${firstFlag.label}` : "Needs moderation review",
        to: "/admin/moderation",
      });
    }
    for (const r of openReports.slice(0, 2)) {
      needsAction.push({
        tag: "Complaint",
        tone: "danger",
        title: r.reason.slice(0, 70),
        text: `Target: ${r.target_type} · ${r.status}`,
        to: "/admin/complaints",
      });
    }

    const firstName =
      meRes.data?.full_name?.trim().split(/\s+/)[0] || "Admin";

    return {
      first_name: firstName,
      totals: {
        accounts: profilesRes.data?.length ?? 0,
        seekers: roleCount("job_seeker"),
        employers: roleCount("employer"),
        admins: roleCount("admin"),
        employers_waiting: unverifiedCompanies.length,
        jobs_to_review: draftJobs.length,
        jobs_flagged: flaggedJobs.length,
        open_complaints: openReports.length,
        applications: appsCountRes.count ?? 0,
      },
      signups: buckets,
      needs_action: needsAction.slice(0, 5),
      health: [
        {
          label: "Verified employers",
          pct: companies.length > 0 ? Math.round(((companies.length - unverifiedCompanies.length) / companies.length) * 100) : 100,
        },
        {
          label: "Published job postings",
          pct: jobs.length > 0 ? Math.round((jobs.filter((j) => j.status === "published").length / jobs.length) * 100) : 0,
        },
        {
          label: "Complaints resolved",
          pct: (reportsRes.data?.length ?? 0) > 0
            ? Math.round((((reportsRes.data?.length ?? 0) - openReports.length) / (reportsRes.data?.length ?? 1)) * 100)
            : 100,
        },
        {
          label: "Active (unsuspended) accounts",
          pct: (profilesRes.data?.length ?? 0) > 0
            ? Math.round((((profilesRes.data ?? []).filter((p) => !p.suspended).length) / (profilesRes.data?.length ?? 1)) * 100)
            : 100,
        },
      ],
      recent_audit: (auditRes.data ?? []).map((a) => ({
        id: a.id,
        action: a.action,
        target_type: a.target_type,
        created_at: a.created_at,
      })),
    };
  });

export const getAdminAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    const db = context.supabase;
    const [profilesRes, rolesRes, companiesRes] = await Promise.all([
      db
        .from("profiles")
        .select("id,full_name,email,suspended,created_at,updated_at")
        .order("created_at", { ascending: false })
        .limit(500),
      db.from("user_roles").select("user_id,role").limit(500),
      db.from("companies").select("owner_id,name,verified").limit(500),
    ]);
    if (profilesRes.error) throw new Error("Could not load accounts.");

    const roleByUser = new Map((rolesRes.data ?? []).map((r) => [r.user_id, r.role]));
    const companyByOwner = new Map((companiesRes.data ?? []).map((c) => [c.owner_id, c]));

    return {
      accounts: profilesRes.data.map((p) => {
        const company = companyByOwner.get(p.id);
        return {
          id: p.id,
          full_name: p.full_name || "Unnamed account",
          email: p.email,
          role: roleByUser.get(p.id) ?? "job_seeker",
          suspended: p.suspended,
          company_name: company?.name ?? null,
          company_verified: company?.verified ?? null,
          created_at: p.created_at,
          updated_at: p.updated_at,
        };
      }),
    };
  });

export const toggleAccountSuspension = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.uuid(), suspended: z.boolean() }))
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    if (data.userId === context.userId && data.suspended) {
      throw new Error("You cannot suspend your own administrator account.");
    }

    const updated = await context.supabase
      .from("profiles")
      .update({ suspended: data.suspended })
      .eq("id", data.userId)
      .select("id,full_name,suspended")
      .single();
    if (updated.error) throw new Error("Could not update account status.");
    await logAdminAudit(context.supabase, {
      action: data.suspended ? "Suspended account" : "Reactivated account",
      targetType: "account",
      targetId: updated.data.id,
      targetLabel: updated.data.full_name || updated.data.id,
    });
    return updated.data;
  });

export const getAdminJobModeration = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    const db = context.supabase;
    const [jobsRes, appsRes] = await Promise.all([
      db
        .from("jobs")
        .select(
          "id,title,description,location,work_type,employment_type,salary_min,salary_max,status,created_at,companies(name,verified)",
        )
        .order("created_at", { ascending: false })
        .limit(200),
      db.from("applications").select("job_id").limit(2000),
    ]);
    if (jobsRes.error) throw new Error("Could not load job postings.");

    const appCounts = new Map<string, number>();
    for (const app of appsRes.data ?? []) {
      appCounts.set(app.job_id, (appCounts.get(app.job_id) ?? 0) + 1);
    }

    return {
      jobs: jobsRes.data.map((j) => {
        const flags: JobFlag[] = detectJobFlags(j.title, j.description);
        return {
          id: j.id,
          title: j.title,
          description: j.description,
          location: j.location,
          work_type: j.work_type,
          employment_type: j.employment_type,
          salary_min: j.salary_min,
          salary_max: j.salary_max,
          status: j.status,
          created_at: j.created_at,
          company_name: j.companies?.name ?? "Employer",
          company_verified: j.companies?.verified ?? false,
          applicants_count: appCounts.get(j.id) ?? 0,
          flags,
        };
      }),
    };
  });

export const moderateJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      jobId: z.uuid(),
      status: z.enum(["published", "draft", "closed"]),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    const updated = await context.supabase
      .from("jobs")
      .update({ status: data.status })
      .eq("id", data.jobId)
      .select("id,title,status")
      .single();
    if (updated.error) throw new Error("Could not update job posting status.");
    const jobActionLabel =
      data.status === "published"
        ? "Published job posting"
        : data.status === "closed"
          ? "Closed job posting"
          : "Moved job posting to draft";
    await logAdminAudit(context.supabase, {
      action: jobActionLabel,
      targetType: "job",
      targetId: updated.data.id,
      targetLabel: updated.data.title,
    });
    return updated.data;
  });

export const getAdminComplaints = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    const db = context.supabase;
    const [reportsRes, profilesRes] = await Promise.all([
      db
        .from("reports")
        .select("id,reporter_id,target_type,target_id,reason,status,resolution,created_at,resolved_at")
        .order("created_at", { ascending: false })
        .limit(200),
      db.from("profiles").select("id,full_name,email").limit(500),
    ]);
    if (reportsRes.error) throw new Error("Could not load complaints.");

    const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
    return {
      complaints: reportsRes.data.map((r) => {
        const reporter = profileMap.get(r.reporter_id);
        return {
          ...r,
          reporter_name: reporter?.full_name || "User",
          reporter_email: reporter?.email || "",
        };
      }),
    };
  });

export const updateComplaintStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      reportId: z.uuid(),
      status: z.enum(["open", "reviewing", "resolved", "dismissed"]),
      resolution: z.string().trim().max(1000).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    const resolvedAt =
      data.status === "resolved" || data.status === "dismissed"
        ? new Date().toISOString()
        : null;

    const updated = await context.supabase
      .from("reports")
      .update({
        status: data.status,
        resolution: data.resolution?.trim() || null,
        resolved_at: resolvedAt,
      })
      .eq("id", data.reportId)
      .select("id,status,resolution,resolved_at")
      .single();
    if (updated.error) throw new Error("Could not update complaint.");
    await logAdminAudit(context.supabase, {
      action: `Marked complaint ${data.status}`,
      targetType: "complaint",
      targetId: updated.data.id,
      note: data.resolution ?? null,
    });
    return updated.data;
  });

export const getAdminReportsAndAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "admin");

    const db = context.supabase;
    const [profilesRes, appsRes, jobsRes, auditRes] = await Promise.all([
      db.from("profiles").select("id,created_at").limit(1000),
      db.from("applications").select("id,status,created_at").limit(2000),
      db.from("jobs").select("id,title,location,status,created_at").limit(1000),
      db.from("audit_log").select("id,actor_id,action,target_type,target_id,details,created_at").order("created_at", { ascending: false }).limit(200),
    ]);

    const byLocation = new Map<string, number>();
    for (const j of jobsRes.data ?? []) {
      if (j.status !== "published") continue;
      const loc = j.location?.trim() || "Remote / Unspecified";
      byLocation.set(loc, (byLocation.get(loc) ?? 0) + 1);
    }
    const locations = [...byLocation.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([location, count]) => ({ location, count }));

    return {
      metrics: {
        accounts: profilesRes.data?.length ?? 0,
        applications: appsRes.data?.length ?? 0,
        published_jobs: (jobsRes.data ?? []).filter((j) => j.status === "published").length,
        hires: (appsRes.data ?? []).filter((a) => a.status === "hired").length,
      },
      locations,
      audit_log: await (async () => {
        const rows = auditRes.data ?? [];
        const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((id): id is string => Boolean(id)))];
        let nameById = new Map<string, string>();
        if (actorIds.length > 0) {
          const actorsRes = await db.from("profiles").select("id,full_name,email").in("id", actorIds);
          nameById = new Map(
            (actorsRes.data ?? []).map((p) => [p.id, p.full_name || p.email || "Admin"]),
          );
        }
        return rows.map((row) => {
          const details =
            row.details && typeof row.details === "object" && !Array.isArray(row.details)
              ? (row.details as Record<string, unknown>)
              : null;
          const targetLabel =
            typeof details?.["target_label"] === "string" && details["target_label"].trim()
              ? details["target_label"].trim()
              : null;
          return {
            ...row,
            actor_name: (row.actor_id && nameById.get(row.actor_id)) || "System",
            target_label: targetLabel,
          };
        });
      })(),
    };
  });
