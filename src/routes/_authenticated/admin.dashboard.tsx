import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  Flag,
  RefreshCw,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { adminDashboardOptions } from "@/lib/company.queries";

export const Route = createFileRoute("/_authenticated/admin/dashboard")({
  component: AdminDashboardPage,
});

type SeriesKey = "all" | "seekers" | "employers";

function AdminDashboardPage() {
  const { data, isLoading, isError, refetch } = useQuery(adminDashboardOptions());
  const [series, setSeries] = useState<SeriesKey>("all");

  const maxCount = useMemo(() => {
    const vals = (data?.signups ?? []).map((b) => b[series]);
    return Math.max(1, ...vals);
  }, [data?.signups, series]);

  const seriesLabel =
    series === "all"
      ? "Total sign-ups"
      : series === "seekers"
        ? "Job seeker sign-ups"
        : "Employer sign-ups";

  const seriesTotal = useMemo(
    () => (data?.signups ?? []).reduce((sum, b) => sum + b[series], 0),
    [data?.signups, series],
  );

  return (
    <DashboardShell role="admin" activeItem="Dashboard">
      <div className="a04-page">
        <div className="a04-head">
          <div>
            <p className="eyebrow">A01 · ADMIN OVERVIEW</p>
            <h1>Welcome back, {data?.first_name ?? "Admin"}.</h1>
            <p className="a04-sub">
              Monitor account growth, pending employer verifications, flagged vacancies, and open complaints.
            </p>
          </div>
          <div className="a04-head-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void refetch()}
              disabled={isLoading}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
            <Link className="button button-primary" to="/admin/verification">
              Review verification queue <ArrowRight size={15} />
            </Link>
          </div>
        </div>

        {isError ? (
          <div className="a04-card" role="alert">
            <p className="a04-empty">Could not load admin dashboard metrics. Please try again.</p>
          </div>
        ) : (
          <>
            <section className="a01-kpi-grid" aria-label="Platform metrics">
              <Link className="a01-kpi-card" to="/admin/accounts">
                <div className="a01-kpi-top">
                  <span>Total accounts</span>
                  <UsersRound size={17} aria-hidden="true" />
                </div>
                <strong>{isLoading ? "…" : data?.totals.accounts ?? 0}</strong>
                <small>
                  {data
                    ? `${data.totals.seekers} seekers · ${data.totals.employers} employers`
                    : "Loading breakdown"}
                </small>
              </Link>

              <Link className="a01-kpi-card is-warn" to="/admin/verification">
                <div className="a01-kpi-top">
                  <span>Employers waiting</span>
                  <Building2 size={17} aria-hidden="true" />
                </div>
                <strong>{isLoading ? "…" : data?.totals.employers_waiting ?? 0}</strong>
                <small>Awaiting CAC verification</small>
              </Link>

              <Link className="a01-kpi-card" to="/admin/moderation">
                <div className="a01-kpi-top">
                  <span>Jobs to review</span>
                  <BriefcaseBusiness size={17} aria-hidden="true" />
                </div>
                <strong>{isLoading ? "…" : data?.totals.jobs_to_review ?? 0}</strong>
                <small>
                  {data ? `${data.totals.jobs_flagged} auto-flagged` : "Draft & flagged roles"}
                </small>
              </Link>

              <Link className="a01-kpi-card is-danger" to="/admin/complaints">
                <div className="a01-kpi-top">
                  <span>Open complaints</span>
                  <Flag size={17} aria-hidden="true" />
                </div>
                <strong>{isLoading ? "…" : data?.totals.open_complaints ?? 0}</strong>
                <small>
                  {data ? `${data.totals.applications} total applications` : "Trust & safety queue"}
                </small>
              </Link>
            </section>

            <div className="a01-main-grid">
              <section className="a04-card" aria-labelledby="weekly-signups-title">
                <div className="a01-card-head">
                  <div>
                    <h2 id="weekly-signups-title">Weekly sign-ups</h2>
                    <p className="a04-muted">
                      {seriesTotal} {seriesLabel.toLowerCase()} in the last 7 days
                    </p>
                  </div>
                  <div className="a01-pills" role="tablist" aria-label="Sign-up filter">
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "seekers", label: "Job seekers" },
                        { id: "employers", label: "Employers" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="tab"
                        aria-selected={series === opt.id}
                        className={`a01-pill${series === opt.id ? " is-active" : ""}`}
                        onClick={() => setSeries(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="a01-chart" role="img" aria-label={`${seriesLabel} over the last 7 days`}>
                  {(data?.signups ?? []).map((bucket) => {
                    const value = bucket[series];
                    const heightPct = value > 0 ? Math.max(10, Math.round((value / maxCount) * 100)) : 4;
                    return (
                      <div className="a01-bar-col" key={bucket.isoDate} title={`${bucket.isoDate}: ${value}`}>
                        <span className="a01-bar-val">{value}</span>
                        <div className="a01-bar-track">
                          <div
                            className={`a01-bar${value === 0 ? " is-zero" : ""}`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="a01-bar-label">{bucket.label}</span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="a04-card" aria-labelledby="needs-action-title">
                <div className="a01-card-head">
                  <div>
                    <h2 id="needs-action-title">Needs action</h2>
                    <p className="a04-muted">Prioritised queues requiring admin review</p>
                  </div>
                  <AlertTriangle size={18} className="a04-muted" aria-hidden="true" />
                </div>

                {!data || data.needs_action.length === 0 ? (
                  <p className="a04-empty">All queues are clear. Nothing urgent waiting right now.</p>
                ) : (
                  <ul className="a01-action-list">
                    {data.needs_action.map((item, idx) => (
                      <li key={`${item.tag}-${item.title}-${idx}`}>
                        <Link to={item.to} className="a01-action-item">
                          <span className={`a01-tag is-${item.tone}`}>{item.tag}</span>
                          <div className="a01-action-copy">
                            <strong>{item.title}</strong>
                            <small>{item.text}</small>
                          </div>
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <div className="a01-main-grid">
              <section className="a04-card" aria-labelledby="platform-health-title">
                <div className="a01-card-head">
                  <div>
                    <h2 id="platform-health-title">Platform health</h2>
                    <p className="a04-muted">Operational quality indicators across SmartRecruit</p>
                  </div>
                  <ShieldCheck size={18} className="a04-muted" aria-hidden="true" />
                </div>
                <ul className="a01-health-list">
                  {(data?.health ?? []).map((item) => (
                    <li key={item.label}>
                      <div className="a01-health-row">
                        <span>{item.label}</span>
                        <strong>{item.pct}%</strong>
                      </div>
                      <div className="a01-health-track">
                        <div className="a01-health-fill" style={{ width: `${item.pct}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="a04-card" aria-labelledby="recent-audit-title">
                <div className="a01-card-head">
                  <div>
                    <h2 id="recent-audit-title">Recent admin activity</h2>
                    <p className="a04-muted">Latest recorded actions from the audit log</p>
                  </div>
                  <Link to="/admin/reports" className="me-inline-link">
                    View all
                  </Link>
                </div>

                {!data || data.recent_audit.length === 0 ? (
                  <div className="a01-audit-empty">
                    <Activity size={18} aria-hidden="true" />
                    <p>No audit log entries recorded yet.</p>
                  </div>
                ) : (
                  <ul className="a01-audit-list">
                    {data.recent_audit.map((entry) => (
                      <li key={entry.id}>
                        <div>
                          <strong>{entry.action}</strong>
                          <small>{entry.target_type}</small>
                        </div>
                        <time dateTime={entry.created_at}>
                          {new Date(entry.created_at).toLocaleString("en-NG", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </time>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
