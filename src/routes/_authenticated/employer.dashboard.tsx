import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, Check, Plus } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";
import { employerOverviewOptions } from "@/lib/company.queries";

export const Route = createFileRoute("/_authenticated/employer/dashboard")({
  beforeLoad: ({ context }) => {
    const destination = dashboardRedirect(context.account, "employer");
    if (destination) throw redirect({ to: destination, replace: true });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(employerOverviewOptions()).then(() => undefined),
  head: () =>
    dashboardHead(
      "Employer overview",
      "Track your vacancies, applicants, recommended candidates, and company verification.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load employer overview</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatMonthDay(iso: string): { mon: string; day: string; time: string } {
  const date = new Date(iso);
  return {
    mon: date.toLocaleDateString("en-GB", { month: "short" }).toUpperCase(),
    day: date.toLocaleDateString("en-GB", { day: "2-digit" }),
    time: date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
  };
}

function Screen() {
  return (
    <DashboardShell role="employer" activeItem="Overview">
      <EmployerOverview />
    </DashboardShell>
  );
}

function EmployerOverview() {
  const { data } = useSuspenseQuery(employerOverviewOptions());
  const { company, metrics, vacancies, upcoming_interviews: interviews } = data;
  const firstJob = vacancies[0] ?? null;

  const attentionItems: Array<{
    dot: string;
    title: string;
    text: string;
    cta: string;
    to: string;
    params?: { id: string };
  }> = [];

  if (!company.verified) {
    attentionItems.push({
      dot: company.verification_status === "rejected" ? "#B42318" : "#F79009",
      title:
        company.verification_status === "pending"
          ? `${company.name} verification is under review`
          : company.verification_status === "info_requested"
            ? "Administrator requested more verification details"
            : `Verify ${company.name} to publish vacancies`,
      text:
        company.admin_note ||
        "Complete your company profile and CAC check so candidates see a verified badge.",
      cta: company.verification_status === "pending" ? "View status" : "Verify",
      to: "/employer/company",
    });
  }

  for (const job of vacancies.filter((v) => v.status === "draft").slice(0, 2)) {
    attentionItems.push({
      dot: "#F79009",
      title: `${job.title} is still a draft`,
      text: company.verified
        ? "Publish it so job seekers can discover and match with this role."
        : "Finish your requirements now; publish once your company is verified.",
      cta: "Finish",
      to: "/employer/jobs/$id/edit",
      params: { id: job.id },
    });
  }

  for (const job of vacancies.filter((v) => v.status === "published").slice(0, 2)) {
    attentionItems.push({
      dot: "#0F766E",
      title:
        job.applicants_count > 0
          ? `${job.applicants_count} applicant${job.applicants_count === 1 ? "" : "s"} for ${job.title}`
          : `Review candidate matches for ${job.title}`,
      text:
        job.recent_applicants_count > 0
          ? `${job.recent_applicants_count} new in the last 7 days`
          : "See explainable match scores for eligible candidates.",
      cta: "Review",
      to: "/employer/jobs/$id/matches",
      params: { id: job.id },
    });
  }

  if (attentionItems.length === 0) {
    attentionItems.push({
      dot: "#0F766E",
      title: "Create your first vacancy",
      text: "Define essential and preferred requirements to start receiving deterministic matches.",
      cta: "Post a job",
      to: "/employer/jobs/new",
    });
  }

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>
            {greetingForNow()}, {data.owner_first_name}
          </h1>
          <p>Here&apos;s what&apos;s happening with {company.name}&apos;s hiring.</p>
        </div>
        <Link className="button button-primary" to="/employer/jobs/new">
          <Plus size={16} />
          Post a job
        </Link>
      </div>

      <div
        role="status"
        className={`e02-verify-banner ${company.verified ? "is-verified" : "is-pending"}`}
      >
        {company.verified ? (
          <span className="emp-verified-check" aria-hidden="true">
            <Check size={12} strokeWidth={3} />
          </span>
        ) : (
          <AlertTriangle size={17} aria-hidden="true" />
        )}
        <span>
          <strong>
            {company.verified
              ? `${company.name} is verified.`
              : `${company.name} is awaiting verification.`}
          </strong>{" "}
          {company.verified
            ? "Your vacancies show a verified badge to job seekers."
            : "You can draft vacancies now and publish them once an administrator approves your organisation."}
        </span>
        <Link className="e02-banner-link" to="/employer/company">
          {company.verified ? "Verification details" : "Complete verification"}
        </Link>
      </div>

      <div className="e02-kpis">
        <Link className="e02-kpi-card" to="/employer/jobs">
          <span className="e02-kpi-num">{metrics.open_vacancies}</span>
          <strong>Open vacancies</strong>
          <small>
            {metrics.draft_vacancies === 1
              ? "1 draft not published yet"
              : `${metrics.draft_vacancies} drafts not published yet`}
          </small>
        </Link>

        <Link className="e02-kpi-card" to="/employer/jobs">
          <span className="e02-kpi-num">{metrics.total_applicants}</span>
          <strong>Applicants</strong>
          <small>
            {metrics.recent_applicants > 0
              ? `${metrics.recent_applicants} new in the last 7 days`
              : "Across your vacancies"}
          </small>
        </Link>

        {firstJob ? (
          <Link
            className="e02-kpi-card"
            to="/employer/jobs/$id/matches"
            params={{ id: firstJob.id }}
          >
            <span className="e02-kpi-num">{metrics.recommended_candidates}</span>
            <strong>Recommended candidates</strong>
            <small>Across your open vacancies</small>
          </Link>
        ) : (
          <Link className="e02-kpi-card" to="/employer/jobs/new">
            <span className="e02-kpi-num">{metrics.recommended_candidates}</span>
            <strong>Recommended candidates</strong>
            <small>Post a vacancy to view matches</small>
          </Link>
        )}

        <div className="e02-kpi-card">
          <span className="e02-kpi-num">{metrics.interviews_this_week}</span>
          <strong>Interviews this week</strong>
          <small>
            {interviews[0]
              ? `Next: ${formatMonthDay(interviews[0].scheduled_at).mon} ${formatMonthDay(interviews[0].scheduled_at).day}, ${formatMonthDay(interviews[0].scheduled_at).time}`
              : "None scheduled yet"}
          </small>
        </div>
      </div>

      <div className="e02-middle-grid">
        <section className="p2-panel e02-card" aria-labelledby="att-h">
          <h2 id="att-h">Needs your attention</h2>
          <div className="e02-todo-list">
            {attentionItems.slice(0, 4).map((item, idx) =>
              item.params ? (
                <Link
                  key={idx}
                  className="e02-todo-row"
                  to={item.to as "/employer/jobs/$id/edit" | "/employer/jobs/$id/matches"}
                  params={item.params}
                >
                  <span className="e02-dot" style={{ background: item.dot }} />
                  <span className="e02-todo-copy">
                    <strong>{item.title}</strong>
                    <small>{item.text}</small>
                  </span>
                  <span className="e02-todo-cta">{item.cta} →</span>
                </Link>
              ) : (
                <Link
                  key={idx}
                  className="e02-todo-row"
                  to={item.to as "/employer/company" | "/employer/jobs/new"}
                >
                  <span className="e02-dot" style={{ background: item.dot }} />
                  <span className="e02-todo-copy">
                    <strong>{item.title}</strong>
                    <small>{item.text}</small>
                  </span>
                  <span className="e02-todo-cta">{item.cta} →</span>
                </Link>
              ),
            )}
          </div>
        </section>

        <section className="p2-panel e02-card" aria-labelledby="int-h">
          <div className="e02-card-head">
            <h2 id="int-h">Upcoming interviews</h2>
          </div>
          {interviews.length === 0 ? (
            <div className="e02-empty-mini">
              <CalendarDays size={24} />
              <p>No upcoming interviews scheduled yet.</p>
            </div>
          ) : (
            <div className="e02-interview-list">
              {interviews.map((item) => {
                const when = formatMonthDay(item.scheduled_at);
                return (
                  <div className="e02-interview-row" key={item.id}>
                    <span className="e02-date-tile">
                      <small>{when.mon}</small>
                      <strong>{when.day}</strong>
                    </span>
                    <span className="e02-todo-copy">
                      <strong>{item.job_title}</strong>
                      <small>
                        {when.time} · {item.mode}
                      </small>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <section className="p2-panel e02-card" aria-labelledby="vac-h">
        <div className="e02-card-head">
          <h2 id="vac-h">Your vacancies</h2>
          <Link className="me-inline-link" to="/employer/jobs">
            Manage vacancies
          </Link>
        </div>

        {vacancies.length === 0 ? (
          <div className="p2-empty">
            <p>You haven&apos;t created any vacancies yet.</p>
            <Link className="button button-primary" to="/employer/jobs/new">
              <Plus size={15} /> Post your first job
            </Link>
          </div>
        ) : (
          <div className="a04-table-wrap">
            <table className="a04-table">
              <thead>
                <tr>
                  <th>Vacancy</th>
                  <th>Status</th>
                  <th>Applicants</th>
                  <th>Matches</th>
                  <th>Closes</th>
                </tr>
              </thead>
              <tbody>
                {vacancies.map((vac) => {
                  const statusClass =
                    vac.status === "published"
                      ? "me-essentials-ok"
                      : vac.status === "closed"
                        ? "me-essentials-warn"
                        : "me-band-unscored";
                  return (
                    <tr key={vac.id}>
                      <td>
                        <Link
                          to="/employer/jobs/$id/edit"
                          params={{ id: vac.id }}
                          style={{ fontWeight: 700, color: "var(--ink)" }}
                        >
                          {vac.title}
                        </Link>
                        <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                          {[vac.location || "Flexible", vac.employment_type, vac.work_type]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`me-essentials-pill ${statusClass}`}
                          style={{ textTransform: "capitalize" }}
                        >
                          {vac.status}
                        </span>
                      </td>
                      <td>
                        {vac.applicants_count > 0
                          ? vac.recent_applicants_count > 0
                            ? `${vac.applicants_count} (${vac.recent_applicants_count} new)`
                            : vac.applicants_count
                          : "—"}
                      </td>
                      <td>
                        <Link
                          className="me-inline-link"
                          to="/employer/jobs/$id/matches"
                          params={{ id: vac.id }}
                        >
                          View matches
                        </Link>
                      </td>
                      <td style={{ color: "var(--muted)" }}>
                        {vac.closing_date
                          ? new Date(vac.closing_date).toLocaleDateString("en-NG")
                          : "Not set"}
                      </td>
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
