import { useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Info } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/DashboardShell";
import { seekerApplicationsOptions } from "@/lib/seeker.queries";
import { withdrawApplication } from "@/lib/seeker.functions";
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

const STAGES = ["Applied", "Viewed", "Interview", "Offer"] as const;

function stageIndex(status: string): number {
  if (status === "hired") return 3;
  if (status === "interview") return 2;
  if (status === "shortlisted") return 1;
  if (status === "applied") return 0;
  return -1;
}

function statusMessage(status: string): { title: string; body: string; tone: "info" | "ok" | "muted" } {
  if (status === "hired") {
    return {
      title: "You have an offer",
      body: "The employer marked your application as hired / offer extended.",
      tone: "ok",
    };
  }
  if (status === "interview") {
    return {
      title: "Interview stage",
      body: "Check your notifications or email for interview date, time, and joining details.",
      tone: "info",
    };
  }
  if (status === "shortlisted") {
    return {
      title: "Shortlisted by employer",
      body: "The hiring team has reviewed your application and moved you to the shortlist.",
      tone: "info",
    };
  }
  if (status === "withdrawn") {
    return {
      title: "Application withdrawn",
      body: "You withdrew this application. You can continue exploring other matches.",
      tone: "muted",
    };
  }
  if (status === "rejected") {
    return {
      title: "Not selected this time",
      body: "Review your match breakdown on similar roles to strengthen future applications.",
      tone: "muted",
    };
  }
  return {
    title: "Waiting to hear back",
    body: "Your application was sent. We'll notify you as soon as the employer updates your status.",
    tone: "info",
  };
}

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
  const [acceptedIds, setAcceptedIds] = useState<Record<string, boolean>>({});
  const qc = useQueryClient();
  const withdrawFn = useServerFn(withdrawApplication);

  const withdrawMutation = useMutation({
    mutationFn: withdrawFn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["seeker"] }),
        qc.invalidateQueries({ queryKey: ["matches", "seeker"] }),
      ]);
      toast.success("Application withdrawn");
    },
    onError: (err) => {
      toast.error("Could not withdraw application", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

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
          <p>Every job you applied for, and where it is right now.</p>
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
              `Offers (${data.applications.filter((a) => a.status === "hired").length})`,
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
        <div className="j08-list">
          {filtered.map((app) => {
            const activeStage = stageIndex(app.status);
            const isAccepted = Boolean(acceptedIds[app.id]);
            const msg = isAccepted
              ? {
                  title: "Offer accepted",
                  body: `Congratulations! ${app.company_name} will email you the contract and a start date.`,
                  tone: "ok" as const,
                }
              : statusMessage(app.status);
            const canWithdraw =
              !isAccepted &&
              (app.status === "applied" || app.status === "shortlisted" || app.status === "interview" || app.status === "hired");

            return (
              <article className="j08-card" key={app.id}>
                <div className="j08-card-top">
                  <span className="emp-company-monogram" style={{ width: 42, height: 42, fontSize: 13 }}>
                    {app.company_name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="j08-card-copy">
                    <h2>{app.title}</h2>
                    <p>
                      {[app.company_name, app.location || "Flexible", app.work_type]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <small>Applied {new Date(app.created_at).toLocaleDateString("en-NG")}</small>
                  </div>
                  <span
                    className={`me-essentials-pill ${badgeClass(app.status)}`}
                    style={{ textTransform: "capitalize" }}
                  >
                    {isAccepted ? "Offer accepted" : app.status === "hired" ? "Offer" : app.status}
                  </span>
                </div>

                {activeStage >= 0 && (
                  <div className="j08-progress" aria-label={`Stage: ${STAGES[activeStage]}`}>
                    {STAGES.map((label, idx) => (
                      <div
                        key={label}
                        className={`j08-step${idx <= activeStage ? " is-done" : ""}${
                          idx === activeStage ? " is-current" : ""
                        }`}
                      >
                        <div className="j08-step-bar" />
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className={`j08-callout is-${msg.tone}`}>
                  <Info size={16} aria-hidden="true" />
                  <div>
                    <strong>{msg.title}</strong>
                    <p>{msg.body}</p>
                  </div>
                </div>

                {app.cover_note && (
                  <p className="j08-note">
                    <strong>Your note:</strong> {app.cover_note}
                  </p>
                )}

                <div className="j08-card-actions">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                    <Link className="button button-secondary" to="/seeker/matches">
                      View job
                    </Link>
                    {app.status === "hired" && !isAccepted && (
                      <button
                        type="button"
                        className="button j04-check-btn"
                        onClick={() => {
                          setAcceptedIds((prev) => ({ ...prev, [app.id]: true }));
                          toast.success("Offer accepted", {
                            description: `${app.company_name} will email you the contract and start date.`,
                          });
                        }}
                      >
                        Accept offer
                      </button>
                    )}
                  </div>
                  {canWithdraw && (
                    <button
                      type="button"
                      className="j08-withdraw-btn"
                      disabled={withdrawMutation.isPending}
                      onClick={() =>
                        withdrawMutation.mutate({ data: { applicationId: app.id } })
                      }
                    >
                      Withdraw application
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
