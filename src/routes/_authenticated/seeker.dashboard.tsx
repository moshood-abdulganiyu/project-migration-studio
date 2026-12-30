import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { DashboardShell } from "@/components/DashboardShell";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";
import { seekerOverviewOptions } from "@/lib/seeker.queries";

export const Route = createFileRoute("/_authenticated/seeker/dashboard")({
  beforeLoad: ({ context }) => {
    const destination = dashboardRedirect(context.account, "job_seeker");
    if (destination) throw redirect({ to: destination, replace: true });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(seekerOverviewOptions()).then(() => undefined),
  head: () =>
    dashboardHead(
      "Job seeker overview",
      "Track your matched jobs, applications, saved roles, interviews, and profile strength.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load your overview</h1>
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

function Screen() {
  return (
    <DashboardShell role="job_seeker" activeItem="Overview">
      <SeekerOverview />
    </DashboardShell>
  );
}

function SeekerOverview() {
  const { data } = useSuspenseQuery(seekerOverviewOptions());

  const statusPill = (status: string) => {
    if (status === "interview" || status === "hired") return "me-essentials-ok";
    if (status === "shortlisted") return "a04-pill-info";
    if (status === "rejected" || status === "withdrawn") return "me-essentials-warn";
    return "me-band-unscored";
  };

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>
            {greetingForNow()}, {data.first_name}
          </h1>
          <p>
            You have {data.counts.jobs} open {data.counts.jobs === 1 ? "job" : "jobs"} waiting
            {data.next_interview ? " and an upcoming interview." : " to review."}
          </p>
        </div>
        <Link className="button button-primary" to="/seeker/matches">
          See jobs for you
        </Link>
      </div>

      <div className="e02-kpis">
        <Link className="e02-kpi-card" to="/seeker/matches">
          <small>Jobs for you</small>
          <span className="e02-kpi-num">{data.counts.jobs}</span>
          <small style={{ color: "var(--teal-dark)", fontWeight: 700 }}>
            Published roles ready to match
          </small>
        </Link>
        <Link className="e02-kpi-card" to="/seeker/applications">
          <small>Applications</small>
          <span className="e02-kpi-num">{data.counts.applications}</span>
          <small>{data.counts.in_progress} still in progress</small>
        </Link>
        <Link className="e02-kpi-card" to="/seeker/applications">
          <small>Interviews</small>
          <span className="e02-kpi-num">{data.counts.interviews}</span>
          <small>
            {data.next_interview
              ? new Date(data.next_interview.scheduled_at).toLocaleString("en-NG", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "None scheduled yet"}
          </small>
        </Link>
        <Link className="e02-kpi-card" to="/seeker/saved">
          <small>Saved jobs</small>
          <span className="e02-kpi-num">{data.counts.saved}</span>
          <small>
            {data.counts.closing_soon > 0
              ? `${data.counts.closing_soon} closing this week`
              : "Saved for later"}
          </small>
        </Link>
      </div>

      <div className="j07-layout">
        <div style={{ display: "grid", gap: 20, minWidth: 0 }}>
          <section className="j07-search-card" aria-labelledby="search-h">
            <div className="e02-card-head" style={{ marginBottom: 0 }}>
              <h2 id="search-h" style={{ color: "#FFFFFF", fontSize: 18, margin: 0 }}>
                Your job search
              </h2>
              <span style={{ fontSize: 12, color: "oklch(0.84 0.015 250)" }}>
                Visibility: {data.visibility.replace(/_/g, " ")}
              </span>
            </div>
            <div className="j07-search-pills">
              {data.headline && <span>{data.headline}</span>}
              <span>{data.skills_count} skills listed</span>
              {data.location && <span>{data.location}</span>}
              <span>{data.counts.jobs} open roles</span>
            </div>
            <div className="p2-actions">
              <Link className="button button-primary" to="/seeker/matches">
                See the {data.counts.jobs} jobs
              </Link>
              <Link
                className="button button-outline"
                to="/seeker/profile"
                style={{ color: "#FFFFFF", borderColor: "oklch(0.55 0.03 255)" }}
              >
                Edit my profile
              </Link>
            </div>
          </section>

          <section className="p2-panel e02-card" aria-labelledby="apps-h">
            <div className="e02-card-head">
              <h2 id="apps-h">Recent applications</h2>
              <Link className="me-inline-link" to="/seeker/applications">
                All applications →
              </Link>
            </div>
            {data.recent_applications.length === 0 ? (
              <p style={{ margin: 0 }}>
                No applications sent yet. Explore your matches and apply when you&apos;re ready.
              </p>
            ) : (
              data.recent_applications.map((app) => (
                <div className="j07-list-row" key={app.id}>
                  <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                    <strong style={{ display: "block", fontSize: 14 }}>{app.title}</strong>
                    <small style={{ color: "var(--muted)", fontSize: 12 }}>
                      {app.company_name}
                      {app.location ? ` · ${app.location}` : ""}
                    </small>
                  </div>
                  <span
                    className={`me-essentials-pill ${statusPill(app.status)}`}
                    style={{ textTransform: "capitalize" }}
                  >
                    {app.status}
                  </span>
                </div>
              ))
            )}
          </section>

          <section className="p2-panel e02-card" aria-labelledby="saved-h">
            <div className="e02-card-head">
              <h2 id="saved-h">Saved jobs</h2>
              <Link className="me-inline-link" to="/seeker/saved">
                All saved jobs →
              </Link>
            </div>
            {data.saved_jobs.length === 0 ? (
              <p style={{ margin: 0 }}>Save interesting jobs from Find matches to compare them.</p>
            ) : (
              data.saved_jobs.map((job) => (
                <div className="j07-list-row" key={job.job_id}>
                  <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                    <strong style={{ display: "block", fontSize: 14 }}>{job.title}</strong>
                    <small style={{ color: "var(--muted)", fontSize: 12 }}>
                      {job.company_name}
                      {job.location ? ` · ${job.location}` : ""}
                    </small>
                  </div>
                  <Link className="button button-secondary" to="/seeker/matches">
                    View job
                  </Link>
                </div>
              ))
            )}
          </section>
        </div>

        <aside style={{ display: "grid", gap: 18, minWidth: 0 }}>
          <section className="p2-panel e02-card">
            <h2 style={{ fontSize: 16 }}>Upcoming interview</h2>
            {data.next_interview ? (
              <div className="j07-interview-box">
                <div className="e02-date-tile" style={{ background: "var(--paper)" }}>
                  <small style={{ color: "var(--teal-dark)" }}>
                    {new Date(data.next_interview.scheduled_at)
                      .toLocaleDateString("en-GB", { month: "short" })
                      .toUpperCase()}
                  </small>
                  <strong>{new Date(data.next_interview.scheduled_at).getDate()}</strong>
                </div>
                <div>
                  <strong style={{ display: "block", fontSize: 14 }}>
                    {data.next_interview.company_name}
                  </strong>
                  <small style={{ display: "block", color: "var(--muted)", fontSize: 12 }}>
                    {data.next_interview.job_title} · {data.next_interview.mode}
                  </small>
                </div>
              </div>
            ) : (
              <p style={{ margin: 0 }}>No interviews scheduled yet.</p>
            )}
          </section>

          <section className="p2-panel e02-card">
            <h2 style={{ fontSize: 16 }}>Profile strength</h2>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 12 }}>
              <div
                className="j07-strength-ring"
                role="img"
                aria-label={`Profile ${data.profile_strength} percent complete`}
                style={{
                  background: `conic-gradient(var(--teal-dark) 0 ${data.profile_strength}%, oklch(0.89 0.01 250) 0)`,
                }}
              >
                <span>{data.profile_strength}%</span>
              </div>
              <p style={{ margin: 0, fontSize: 12 }}>
                {data.missing_parts.length === 0
                  ? "Your profile is complete and ready for matching."
                  : `Add ${data.missing_parts.slice(0, 2).join(" and ")} to strengthen your matches.`}
              </p>
            </div>
            <Link className="me-inline-link" to="/seeker/profile">
              Finish my profile →
            </Link>
          </section>

          <section className="p2-panel e02-card">
            <h2 style={{ fontSize: 16 }}>Skills that would boost your matches</h2>
            {data.boost_skills.length === 0 ? (
              <p style={{ margin: 0 }}>You&apos;re covering all skills from published roles.</p>
            ) : (
              <div style={{ display: "grid", gap: 8, marginBottom: 12 }}>
                {data.boost_skills.map((skill) => (
                  <div
                    key={skill.label}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <span className="j07-boost-pill">{skill.label}</span>
                    <small style={{ color: "var(--muted)", fontSize: 12 }}>
                      in {skill.count} {skill.count === 1 ? "job" : "jobs"}
                    </small>
                  </div>
                ))}
              </div>
            )}
            <Link className="me-inline-link" to="/seeker/profile">
              Add skills to my profile →
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
