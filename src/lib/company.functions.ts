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

    // `verified` is intentionally omitted â€” only administrators can modify it.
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

export type EmployerNotificationItem = {
  id: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
  synthetic?: boolean;
};

export type EmployerHeaderPayload = {
  company: {
    id: string;
    name: string;
    verified: boolean;
    verification_status: string;
    admin_note: string | null;
  };
  owner_name: string;
  unread_count: number;
  notifications: EmployerNotificationItem[];
  first_job_id: string | null;
};

export const getEmployerHeaderData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EmployerHeaderPayload> => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const [companyRes, profileRes, notificationsRes] = await Promise.all([
      db
        .from("companies")
        .select("id,name,verified,description,updated_at")
        .eq("owner_id", context.userId)
        .order("created_at")
        .limit(1)
        .single(),
      db.from("profiles").select("full_name").eq("id", context.userId).single(),
      db
        .from("notifications")
        .select("id,title,body,read_at,created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    if (companyRes.error) {
      throw new Error("Could not load employer workspace header.");
    }

    const firstJobRes = await db
      .from("jobs")
      .select("id")
      .eq("company_id", companyRes.data.id)
      .order("updated_at", { ascending: false })
      .limit(1);

    const { meta } = parseCompanyDescription(companyRes.data.description, companyRes.data.verified);
    const dbNotifs: EmployerNotificationItem[] = (notificationsRes.data ?? []).map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      read_at: n.read_at,
      created_at: n.created_at,
    }));

    // Surface admin verification feedback as an actionable notification if present.
    const syntheticNotifs: EmployerNotificationItem[] = [];
    if (!companyRes.data.verified && meta.admin_note) {
      syntheticNotifs.push({
        id: `verification-${companyRes.data.id}`,
        title:
          meta.verification_status === "rejected"
            ? "Company verification rejected"
            : "More information requested for verification",
        body: meta.admin_note,
        read_at: null,
        created_at: meta.decided_at ?? companyRes.data.updated_at,
        synthetic: true,
      });
    }

    const notifications = [...syntheticNotifs, ...dbNotifs];
    const unreadCount = notifications.filter((n) => !n.read_at).length;

    return {
      company: {
        id: companyRes.data.id,
        name: companyRes.data.name,
        verified: companyRes.data.verified,
        verification_status: companyRes.data.verified ? "approved" : meta.verification_status,
        admin_note: meta.admin_note,
      },
      owner_name: profileRes.data?.full_name || "Employer",
      unread_count: unreadCount,
      notifications,
      first_job_id: firstJobRes.data?.[0]?.id ?? null,
    };
  });

export const markEmployerNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const res = await context.supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", context.userId)
      .is("read_at", null);

    if (res.error) throw new Error("Could not mark notifications as read.");
    return { ok: true };
  });

export type EmployerOverviewPayload = {
  owner_first_name: string;
  company: {
    id: string;
    name: string;
    verified: boolean;
    verification_status: string;
    admin_note: string | null;
  };
  metrics: {
    open_vacancies: number;
    draft_vacancies: number;
    total_applicants: number;
    recent_applicants: number;
    recommended_candidates: number;
    interviews_this_week: number;
    unread_notifications: number;
  };
  vacancies: Array<{
    id: string;
    title: string;
    location: string | null;
    work_type: string | null;
    employment_type: string | null;
    status: "draft" | "published" | "closed";
    closing_date: string | null;
    applicants_count: number;
    recent_applicants_count: number;
  }>;
  upcoming_interviews: Array<{
    id: string;
    scheduled_at: string;
    mode: string;
    job_title: string;
  }>;
};

export const getEmployerOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EmployerOverviewPayload> => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const [companyRes, profileRes, notificationsRes, eligibleSeekersRes] = await Promise.all([
      db
        .from("companies")
        .select("id,name,verified,description")
        .eq("owner_id", context.userId)
        .order("created_at")
        .limit(1)
        .single(),
      db.from("profiles").select("full_name,email").eq("id", context.userId).single(),
      db
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", context.userId)
        .is("read_at", null),
      db
        .from("seeker_profiles")
        .select("id", { count: "exact", head: true })
        .neq("visibility", "hidden"),
    ]);

    if (companyRes.error) {
      throw new Error("Could not load your employer overview.");
    }

    const jobsRes = await db
      .from("jobs")
      .select("id,title,location,work_type,employment_type,status,closing_date,updated_at")
      .eq("company_id", companyRes.data.id)
      .order("updated_at", { ascending: false })
      .limit(20);

    if (jobsRes.error) {
      throw new Error("Could not load your vacancies.");
    }

    const jobIds = jobsRes.data.map((j) => j.id);
    const appsRes =
      jobIds.length > 0
        ? await db
            .from("applications")
            .select("id,job_id,created_at")
            .in("job_id", jobIds)
            .limit(500)
        : { data: [], error: null };

    const appIds = (appsRes.data ?? []).map((a) => a.id);
    const nowIso = new Date().toISOString();
    const weekAheadIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const interviewsRes =
      appIds.length > 0
        ? await db
            .from("interviews")
            .select("id,application_id,scheduled_at,mode")
            .in("application_id", appIds)
            .gte("scheduled_at", nowIso)
            .order("scheduled_at", { ascending: true })
            .limit(10)
        : { data: [], error: null };

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const appsByJob = new Map<string, { total: number; recent: number }>();
    const jobByApp = new Map<string, string>();
    let totalApplicants = 0;
    let recentApplicants = 0;

    for (const app of appsRes.data ?? []) {
      totalApplicants += 1;
      const isRecent = Date.parse(app.created_at) >= sevenDaysAgo;
      if (isRecent) recentApplicants += 1;
      const entry = appsByJob.get(app.job_id) ?? { total: 0, recent: 0 };
      entry.total += 1;
      if (isRecent) entry.recent += 1;
      appsByJob.set(app.job_id, entry);
      jobByApp.set(app.id, app.job_id);
    }

    const jobTitleById = new Map(jobsRes.data.map((j) => [j.id, j.title]));
    const upcomingInterviews = (interviewsRes.data ?? []).map((item) => {
      const jobId = jobByApp.get(item.application_id);
      return {
        id: item.id,
        scheduled_at: item.scheduled_at,
        mode: item.mode === "online" ? "Video call" : "In person",
        job_title: (jobId && jobTitleById.get(jobId)) || "Vacancy",
      };
    });

    const interviewsThisWeek = upcomingInterviews.filter(
      (i) => i.scheduled_at <= weekAheadIso,
    ).length;

    const { meta } = parseCompanyDescription(companyRes.data.description, companyRes.data.verified);
    const fullName = profileRes.data?.full_name?.trim() || "";
    const firstName =
      fullName.split(/\s+/)[0] ||
      (profileRes.data?.email ? profileRes.data.email.split("@")[0] : "") ||
      "there";

    return {
      owner_first_name: firstName,
      company: {
        id: companyRes.data.id,
        name: companyRes.data.name,
        verified: companyRes.data.verified,
        verification_status: companyRes.data.verified ? "approved" : meta.verification_status,
        admin_note: meta.admin_note,
      },
      metrics: {
        open_vacancies: jobsRes.data.filter((j) => j.status === "published").length,
        draft_vacancies: jobsRes.data.filter((j) => j.status === "draft").length,
        total_applicants: totalApplicants,
        recent_applicants: recentApplicants,
        recommended_candidates: eligibleSeekersRes.count ?? 0,
        interviews_this_week: interviewsThisWeek,
        unread_notifications:
          (notificationsRes.count ?? 0) + (!companyRes.data.verified && meta.admin_note ? 1 : 0),
      },
      vacancies: jobsRes.data.map((job) => {
        const counts = appsByJob.get(job.id) ?? { total: 0, recent: 0 };
        return {
          id: job.id,
          title: job.title,
          location: job.location,
          work_type: job.work_type,
          employment_type: job.employment_type,
          status: job.status,
          closing_date: job.closing_date,
          applicants_count: counts.total,
          recent_applicants_count: counts.recent,
        };
      }),
      upcoming_interviews: upcomingInterviews.slice(0, 4),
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

export type EmployerNotificationItem = {
  id: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
  synthetic?: boolean;
};

export type EmployerHeaderPayload = {
  company: {
    id: string;
    name: string;
    verified: boolean;
    verification_status: string;
    admin_note: string | null;
  };
  owner_name: string;
  unread_count: number;
  notifications: EmployerNotificationItem[];
  first_job_id: string | null;
};

export const getEmployerHeaderData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EmployerHeaderPayload> => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const [companyRes, profileRes, notificationsRes] = await Promise.all([
      db
        .from("companies")
        .select("id,name,verified,description,updated_at")
        .eq("owner_id", context.userId)
        .order("created_at")
        .limit(1)
        .single(),
      db.from("profiles").select("full_name").eq("id", context.userId).single(),
      db
        .from("notifications")
        .select("id,title,body,read_at,created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    if (companyRes.error) {
      throw new Error("Could not load employer workspace header.");
    }

    const firstJobRes = await db
      .from("jobs")
      .select("id")
      .eq("company_id", companyRes.data.id)
      .order("updated_at", { ascending: false })
      .limit(1);

    const { meta } = parseCompanyDescription(companyRes.data.description, companyRes.data.verified);
    const dbNotifs: EmployerNotificationItem[] = (notificationsRes.data ?? []).map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      read_at: n.read_at,
      created_at: n.created_at,
    }));

    // Surface admin verification feedback as an actionable notification if present.
    const syntheticNotifs: EmployerNotificationItem[] = [];
    if (!companyRes.data.verified && meta.admin_note) {
      syntheticNotifs.push({
        id: `verification-${companyRes.data.id}`,
        title:
          meta.verification_status === "rejected"
            ? "Company verification rejected"
            : "More information requested for verification",
        body: meta.admin_note,
        read_at: null,
        created_at: meta.decided_at ?? companyRes.data.updated_at,
        synthetic: true,
      });
    }

    const notifications = [...syntheticNotifs, ...dbNotifs];
    const unreadCount = notifications.filter((n) => !n.read_at).length;

    return {
      company: {
        id: companyRes.data.id,
        name: companyRes.data.name,
        verified: companyRes.data.verified,
        verification_status: companyRes.data.verified ? "approved" : meta.verification_status,
        admin_note: meta.admin_note,
      },
      owner_name: profileRes.data?.full_name || "Employer",
      unread_count: unreadCount,
      notifications,
      first_job_id: firstJobRes.data?.[0]?.id ?? null,
    };
  });

export const markEmployerNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const res = await context.supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", context.userId)
      .is("read_at", null);

    if (res.error) throw new Error("Could not mark notifications as read.");
    return { ok: true };
  });

export type EmployerOverviewPayload = {
  owner_first_name: string;
  company: {
    id: string;
    name: string;
    verified: boolean;
    verification_status: string;
    admin_note: string | null;
  };
  metrics: {
    open_vacancies: number;
    draft_vacancies: number;
    total_applicants: number;
    recent_applicants: number;
    recommended_candidates: number;
    interviews_this_week: number;
    unread_notifications: number;
  };
  vacancies: Array<{
    id: string;
    title: string;
    location: string | null;
    work_type: string | null;
    employment_type: string | null;
    status: "draft" | "published" | "closed";
    closing_date: string | null;
    applicants_count: number;
    recent_applicants_count: number;
  }>;
  upcoming_interviews: Array<{
    id: string;
    scheduled_at: string;
    mode: string;
    job_title: string;
  }>;
};

export const getEmployerOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EmployerOverviewPayload> => {
    const { requireActiveRole } = await import("./phase-two.server");
    await requireActiveRole(context.supabase, context.userId, "employer");

    const db = context.supabase;
    const [companyRes, profileRes, notificationsRes, eligibleSeekersRes] = await Promise.all([
      db
        .from("companies")
        .select("id,name,verified,description")
        .eq("owner_id", context.userId)
        .order("created_at")
        .limit(1)
        .single(),
      db.from("profiles").select("full_name,email").eq("id", context.userId).single(),
      db
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", context.userId)
        .is("read_at", null),
      db
        .from("seeker_profiles")
        .select("id", { count: "exact", head: true })
        .neq("visibility", "hidden"),
    ]);

    if (companyRes.error) {
      throw new Error("Could not load your employer overview.");
    }

    const jobsRes = await db
      .from("jobs")
      .select("id,title,location,work_type,employment_type,status,closing_date,updated_at")
      .eq("company_id", companyRes.data.id)
      .order("updated_at", { ascending: false })
      .limit(20);

    if (jobsRes.error) {
      throw new Error("Could not load your vacancies.");
    }

    const jobIds = jobsRes.data.map((j) => j.id);
    const appsRes =
      jobIds.length > 0
        ? await db
            .from("applications")
            .select("id,job_id,created_at")
            .in("job_id", jobIds)
            .limit(500)
        : { data: [], error: null };

    const appIds = (appsRes.data ?? []).map((a) => a.id);
    const nowIso = new Date().toISOString();
    const weekAheadIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const interviewsRes =
      appIds.length > 0
        ? await db
            .from("interviews")
            .select("id,application_id,scheduled_at,mode")
            .in("application_id", appIds)
            .gte("scheduled_at", nowIso)
            .order("scheduled_at", { ascending: true })
            .limit(10)
        : { data: [], error: null };

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const appsByJob = new Map<string, { total: number; recent: number }>();
    const jobByApp = new Map<string, string>();
    let totalApplicants = 0;
    let recentApplicants = 0;

    for (const app of appsRes.data ?? []) {
      totalApplicants += 1;
      const isRecent = Date.parse(app.created_at) >= sevenDaysAgo;
      if (isRecent) recentApplicants += 1;
      const entry = appsByJob.get(app.job_id) ?? { total: 0, recent: 0 };
      entry.total += 1;
      if (isRecent) entry.recent += 1;
      appsByJob.set(app.job_id, entry);
      jobByApp.set(app.id, app.job_id);
    }

    const jobTitleById = new Map(jobsRes.data.map((j) => [j.id, j.title]));
    const upcomingInterviews = (interviewsRes.data ?? []).map((item) => {
      const jobId = jobByApp.get(item.application_id);
      return {
        id: item.id,
        scheduled_at: item.scheduled_at,
        mode: item.mode === "online" ? "Video call" : "In person",
        job_title: (jobId && jobTitleById.get(jobId)) || "Vacancy",
      };
    });

    const interviewsThisWeek = upcomingInterviews.filter(
      (i) => i.scheduled_at <= weekAheadIso,
    ).length;

    const { meta } = parseCompanyDescription(companyRes.data.description, companyRes.data.verified);
    const fullName = profileRes.data?.full_name?.trim() || "";
    const firstName =
      fullName.split(/\s+/)[0] ||
      (profileRes.data?.email ? profileRes.data.email.split("@")[0] : "") ||
      "there";

    return {
      owner_first_name: firstName,
      company: {
        id: companyRes.data.id,
        name: companyRes.data.name,
        verified: companyRes.data.verified,
        verification_status: companyRes.data.verified ? "approved" : meta.verification_status,
        admin_note: meta.admin_note,
      },
      metrics: {
        open_vacancies: jobsRes.data.filter((j) => j.status === "published").length,
        draft_vacancies: jobsRes.data.filter((j) => j.status === "draft").length,
        total_applicants: totalApplicants,
        recent_applicants: recentApplicants,
        recommended_candidates: eligibleSeekersRes.count ?? 0,
        interviews_this_week: interviewsThisWeek,
        unread_notifications:
          (notificationsRes.count ?? 0) + (!companyRes.data.verified && meta.admin_note ? 1 : 0),
      },
      vacancies: jobsRes.data.map((job) => {
        const counts = appsByJob.get(job.id) ?? { total: 0, recent: 0 };
        return {
          id: job.id,
          title: job.title,
          location: job.location,
          work_type: job.work_type,
          employment_type: job.employment_type,
          status: job.status,
          closing_date: job.closing_date,
          applicants_count: counts.total,
          recent_applicants_count: counts.recent,
        };
      }),
      upcoming_interviews: upcomingInterviews.slice(0, 4),
    };
  });
