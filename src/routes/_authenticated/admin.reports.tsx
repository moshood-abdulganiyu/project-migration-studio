import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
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

function Screen() {
  return (
    <DashboardShell role="admin" activeItem="Activity and reports">
      <AdminReportsView />
    </DashboardShell>
  );
}

function AdminReportsView() {
  const { data } = useSuspenseQuery(adminReportsOptions());
  const maxLoc = Math.max(1, ...data.locations.map((l) => l.count));

  function exportSummaryCsv() {
    const csv = buildCsvReport(
      ["Metric", "Value"],
      [
        ["Total Accounts", data.metrics.accounts],
        ["Applications Sent", data.metrics.applications],
        ["Published Vacancies", data.metrics.published_jobs],
        ["Hires Reported", data.metrics.hires],
        ...data.locations.map((l) => [`Open Vacancies (${l.location})`, l.count]),
      ],
    );
    downloadCsvFile(`smartrecruit-report-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    toast.success("CSV report downloaded");
  }

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Activity and reports</h1>
          <p>Reports never include passwords, CVs, or private message text.</p>
        </div>
        <button type="button" className="button button-primary" onClick={exportSummaryCsv}>
          <Download size={15} /> Export CSV report
        </button>
      </div>

      <div className="e02-kpis">
        <div className="e02-kpi-card">
          <small>Total accounts</small>
          <span className="e02-kpi-num">{data.metrics.accounts}</span>
        </div>
        <div className="e02-kpi-card">
          <small>Applications</small>
          <span className="e02-kpi-num">{data.metrics.applications}</span>
        </div>
        <div className="e02-kpi-card">
          <small>Vacancies published</small>
          <span className="e02-kpi-num">{data.metrics.published_jobs}</span>
        </div>
        <div className="e02-kpi-card">
          <small>Hires reported</small>
          <span className="e02-kpi-num">{data.metrics.hires}</span>
        </div>
      </div>

      <section className="p2-panel e02-card">
        <h2>Open vacancies by location</h2>
        {data.locations.length === 0 ? (
          <p style={{ margin: 0 }}>No published vacancies yet.</p>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {data.locations.map((loc) => (
              <div className="me-cat-row" key={loc.location} style={{ gridTemplateColumns: "160px 1fr 48px" }}>
                <span className="me-cat-label">{loc.location}</span>
                <div className="me-cat-track">
                  <span
                    className="me-cat-fill"
                    style={{ width: `${Math.round((loc.count / maxLoc) * 100)}%` }}
                  />
                </div>
                <span className="me-cat-pct">{loc.count}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="p2-panel e02-card">
        <h2>Audit log</h2>
        {data.audit_log.length === 0 ? (
          <p style={{ margin: 0 }}>No audit log entries recorded yet.</p>
        ) : (
          <div className="a04-table-wrap">
            <table className="a04-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Action</th>
                  <th>Target type</th>
                  <th>Target ID</th>
                </tr>
              </thead>
              <tbody>
                {data.audit_log.map((row) => (
                  <tr key={row.id}>
                    <td>{new Date(row.created_at).toLocaleString("en-NG")}</td>
                    <td><strong>{row.action}</strong></td>
                    <td>{row.target_type}</td>
                    <td style={{ color: "var(--muted)", fontSize: 11 }}>{row.target_id || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
