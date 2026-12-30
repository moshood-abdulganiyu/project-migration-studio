import { useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { seekerApplicationsOptions } from "@/lib/seeker.queries";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/seeker/applications")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "job_seeker");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(seekerApplicationsOptions()).then(() => undefined),
  head: () =>
    dashboardHead("Applications", "Track all your SmartRecruit job applications and updates."),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load applications</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

type AppTab = "all" | "in_progress" | "interview" | "hired" | "closed";

function Screen() {
  return (
    <DashboardShell role="job_seeker" activeItem="Applications">
      <ApplicationsView />
    </DashboardShell>
  );
}

function ApplicationsView() {
  const { data } = useSuspenseQuery(seekerApplicationsOptions());
  const [tab, setTab] = useState<AppTab>("all");

  const filtered = useMemo(() => {
    if (tab === "all") return data.applications;
    if (tab === "in_progress") {
      return data.applications.filter((a) => a.status === "applied" || a.status === "shortlisted");
    }
    if (tab === "interview") return data.applications.filter((a) => a.status === "interview");
    if (tab === "hired") return data.applications.filter((a) => a.status === "hired");
    return data.applications.filter((a) => a.status === "rejected" || a.status === "withdrawn");
  }, [data.applications, tab]);

  const badgeClass = (status: string) => {
    if (status === "interview" || status === "hired") return "me-essentials-ok";
    if (status === "shortlisted") return "a04-pill-info";
    if (status === "rejected" || status === "withdrawn") return "me-essentials-warn";
    return "me-band-unscored";
  };

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Applications</h1>
          <p>Every role you&apos;ve applied to and where each one stands.</p>
        </div>
        <Link className="button button-primary" to="/seeker/matches">
          Find more matches
        </Link>
      </div>

      <div className="match-pills" role="group" aria-label="Filter applications">
        {(
          [
            ["all", `All (${data.applications.length})`],
            [
              "in_progress",
              `In progress (${data.applications.filter((a) => a.status === "applied" || a.status === "shortlisted").length})`,
            ],
            [
              "interview",
              `Interviews (${data.applications.filter((a) => a.status === "interview").length})`,
            ],
            [
              "hired",
              `Offers / Hired (${data.applications.filter((a) => a.status === "hired").length})`,
            ],
            [
              "closed",
              `Closed (${data.applications.filter((a) => a.status === "rejected" || a.status === "withdrawn").length})`,
            ],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`match-pill${tab === key ? " is-active" : ""}`}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <FileText size={32} />
            <h2>No applications in this tab</h2>
            <p>Explore published vacancies in Find matches and apply with your profile.</p>
          </div>
        </section>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {filtered.map((app) => (
            <article className="e03-card" key={app.id}>
              <div className="e03-card-top">
                <div className="e03-card-copy">
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <h2>{app.title}</h2>
                    <span
                      className={`me-essentials-pill ${badgeClass(app.status)}`}
                      style={{ textTransform: "capitalize" }}
                    >
                      {app.status}
                    </span>
                  </div>
                  <p>
                    {[app.company_name, app.location || "Flexible", app.work_type, app.employment_type]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <small>
                    Applied {new Date(app.created_at).toLocaleDateString("en-NG")}
                  </small>
                </div>
              </div>
              {app.cover_note && (
                <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{app.cover_note}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
