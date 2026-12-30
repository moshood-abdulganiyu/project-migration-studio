import { useMemo, useState } from "react";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { CheckCircle2, Download } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/DashboardShell";
import { adminReportsOptions } from "@/lib/company.queries";
import { buildCsvReport, downloadCsvFile } from "@/lib/admin-helpers";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/admin/reports")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "admin");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(adminReportsOptions()).then(() => undefined),
  head: () =>
    dashboardHead("Activity and reports", "Platform activity summary, CSV export, and audit log."),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load reports</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

type AuditFilter = "all" | "account" | "verification" | "job" | "complaint";
type ReportKind = "hiring_activity" | "user_growth" | "location_breakdown";

function normalizeAuditType(targetType: string): { key: Exclude<AuditFilter, "all">; label: string } {
  const lower = targetType.toLowerCase();
  if (lower.includes("compan") || lower.includes("verif")) {
    return { key: "verification", label: "Verification" };
  }
  if (lower.includes("job")) {
    return { key: "job", label: "Job posting" };
  }
  if (lower.includes("report") || lower.includes("complaint")) {
    return { key: "complaint", label: "Complaint" };
  }
  return { key: "account", label: "Account" };
}

function Screen() {
  return (
    <DashboardShell role="admin" activeItem="Activity and reports">
      <AdminReportsView />
    </DashboardShell>
  );
}

function AdminReportsView() {
  const { data } = useSuspenseQuery(adminReportsOptions());
  const [auditFilter, setAuditFilter] = useState<AuditFilter>("all");
  const [reportKind, setReportKind] = useState<ReportKind>("hiring_activity");
  const [readyReport, setReadyReport] = useState<{ label: string; filename: string; csv: string } | null>(null);

  const maxLoc = Math.max(1, ...data.locations.map((l) => l.count));

  const filteredAudit = useMemo(() => {
    if (auditFilter === "all") return data.audit_log;
    return data.audit_log.filter((row) => normalizeAuditType(row.target_type).key === auditFilter);
  }, [data.audit_log, auditFilter]);

  function handleGenerateReport() {
    const dateStamp = new Date().toISOString().slice(0, 10);
    let label = "Hiring activity";
    let csv = "";

    if (reportKind === "user_growth") {
      label = "User growth";
      csv = buildCsvReport(
        ["Metric", "Value"],
        [
          ["Total Accounts", data.metrics.accounts],
          ["Published Vacancies", data.metrics.published_jobs],
        ],
      );
    } else if (reportKind === "location_breakdown") {
      label = "Open vacancies by state";
      csv = buildCsvReport(
        ["Location", "Published Vacancies"],
        data.locations.map((l) => [l.location, l.count]),
      );
    } else {
      label = "Hiring activity";
      csv = buildCsvReport(
        ["Metric", "Value"],
        [
          ["Total Accounts", data.metrics.accounts],
          ["Applications Sent", data.metrics.applications],
          ["Published Vacancies", data.metrics.published_jobs],
          ["Hires Reported", data.metrics.hires],
          ...data.locations.map((l) => [`Open Vacancies (${l.location})`, l.count]),
        ],
      );
    }

    setReadyReport({
      label: `${label} (CSV)`,
      filename: `smartrecruit-${reportKind.replace(/_/g, "-")}-${dateStamp}.csv`,
      csv,
    });
    toast.success(`${label} report is ready to download.`);
  }

  function handleDownloadReady() {
    if (!readyReport) return;
    downloadCsvFile(readyReport.filename, readyReport.csv);
    toast.success("CSV report downloaded");
  }

  return (
    <div className="a04-page">
      <div className="a04-head">
        <div>
          <p className="eyebrow">A07 · REPORTS &amp; AUDIT</p>
          <h1>Activity and reports</h1>
          <p className="a04-sub">
            Watch how SmartRecruit is used, generate safe CSV reports, and inspect the admin audit log.
          </p>
        </div>
      </div>

      <section className="a01-kpi-grid" aria-label="Platform activity summary">
        <div className="a01-kpi-card">
          <div className="a01-kpi-top"><span>Total accounts</span></div>
          <strong>{data.metrics.accounts}</strong>
          <small>Registered seekers, employers &amp; admins</small>
        </div>
        <div className="a01-kpi-card">
          <div className="a01-kpi-top"><span>Applications</span></div>
          <strong>{data.metrics.applications}</strong>
          <small>Submitted across all roles</small>
        </div>
        <div className="a01-kpi-card">
          <div className="a01-kpi-top"><span>Vacancies published</span></div>
          <strong>{data.metrics.published_jobs}</strong>
          <small>Live roles visible to seekers</small>
        </div>
        <div className="a01-kpi-card">
          <div className="a01-kpi-top"><span>Hires reported</span></div>
          <strong>{data.metrics.hires}</strong>
          <small>Applications marked hired</small>
        </div>
      </section>

      <div className="a01-main-grid">
        <section className="a04-card">
          <div className="a01-card-head">
            <div>
              <h2>Open vacancies by state</h2>
              <p className="a04-muted">Published roles grouped by location</p>
            </div>
          </div>
          {data.locations.length === 0 ? (
            <p className="a04-empty">No published vacancies yet.</p>
          ) : (
            <ul className="a01-health-list">
              {data.locations.map((loc) => (
                <li key={loc.location}>
                  <div className="a01-health-row">
                    <span>{loc.location}</span>
                    <strong>{loc.count}</strong>
                  </div>
                  <div className="a01-health-track">
                    <div
                      className="a01-health-fill"
                      style={{ width: `${Math.round((loc.count / maxLoc) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="a04-card" style={{ display: "grid", gap: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Generate a report</h2>
            <p className="a04-muted">Reports never include passwords, CVs, or private message text.</p>
          </div>

          <label className="a07-field">
            <span>Report</span>
            <select
              value={reportKind}
              onChange={(e) => {
                setReportKind(e.target.value as ReportKind);
                setReadyReport(null);
              }}
            >
              <option value="hiring_activity">Hiring activity summary</option>
              <option value="user_growth">User growth</option>
              <option value="location_breakdown">Open vacancies by state</option>
            </select>
          </label>

          <button type="button" className="button button-primary" onClick={handleGenerateReport}>
            Generate report
          </button>

          {readyReport && (
            <div className="a07-report-ready" role="status">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <CheckCircle2 size={16} aria-hidden="true" />
                {readyReport.label} is ready
              </span>
              <button
                type="button"
                className="a04-open-btn"
                onClick={handleDownloadReady}
              >
                <Download size={14} /> Download
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="a04-card" aria-labelledby="audit-log-heading">
        <div className="a01-card-head">
          <div>
            <h2 id="audit-log-heading">Audit log</h2>
            <p className="a04-muted">Every recorded administrator action with who performed it and when.</p>
          </div>
          <div className="a01-pills" role="tablist" aria-label="Audit log filter">
            {(
              [
                { id: "all", label: "All" },
                { id: "account", label: "Accounts" },
                { id: "verification", label: "Verification" },
                { id: "job", label: "Job postings" },
                { id: "complaint", label: "Complaints" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={auditFilter === opt.id}
                className={`a01-pill${auditFilter === opt.id ? " is-active" : ""}`}
                onClick={() => setAuditFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {filteredAudit.length === 0 ? (
          <p className="a04-empty">
            {data.audit_log.length === 0
              ? "No audit log entries exist in the database yet. Admin actions are not yet written because public.audit_log has SELECT-only RLS and no INSERT RPC/trigger configured in Supabase."
              : "No audit log entries match this filter."}
          </p>
        ) : (
          <div className="a04-table-wrap">
            <table className="a04-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>On</th>
                  <th>Type</th>
                </tr>
              </thead>
              <tbody>
                {filteredAudit.map((row) => {
                  const typeMeta = normalizeAuditType(row.target_type);
                  return (
                    <tr key={row.id}>
                      <td>
                        {new Date(row.created_at).toLocaleString("en-NG", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </td>
                      <td><strong>{row.actor_name}</strong></td>
                      <td>{row.action}</td>
                      <td style={{ color: "var(--muted)", fontSize: 12 }}>
                        {row.target_label || row.target_id || "—"}
                      </td>
                      <td><span className="a07-type-pill">{typeMeta.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
