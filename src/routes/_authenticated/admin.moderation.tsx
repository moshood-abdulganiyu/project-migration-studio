import { useMemo, useState } from "react";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, BriefcaseBusiness } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { adminJobModerationOptions } from "@/lib/company.queries";
import { moderateJob } from "@/lib/admin.functions";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/admin/moderation")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "admin");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(adminJobModerationOptions()).then(() => undefined),
  head: () =>
    dashboardHead("Job moderation", "Review auto-flagged and draft job postings."),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load job moderation</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

type ModFilter = "all" | "flagged" | "draft" | "published";

function Screen() {
  return (
    <DashboardShell role="admin" activeItem="Job moderation">
      <ModerationView />
    </DashboardShell>
  );
}

function ModerationView() {
  const { data } = useSuspenseQuery(adminJobModerationOptions());
  const [filter, setFilter] = useState<ModFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(data.jobs[0]?.id ?? null);
  const qc = useQueryClient();
  const moderateFn = useServerFn(moderateJob);

  const mutation = useMutation({
    mutationFn: moderateFn,
    onSuccess: async (res) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin"] }),
        qc.invalidateQueries({ queryKey: ["matches"] }),
      ]);
      toast.success(`${res.title} set to ${res.status}`);
    },
    onError: (err) => {
      toast.error("Moderation update failed", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const filtered = useMemo(() => {
    if (filter === "flagged") return data.jobs.filter((j) => j.flags.length > 0);
    if (filter === "draft") return data.jobs.filter((j) => j.status === "draft");
    if (filter === "published") return data.jobs.filter((j) => j.status === "published");
    return data.jobs;
  }, [data.jobs, filter]);

  const active = filtered.find((j) => j.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Job moderation</h1>
          <p>Review postings flagged automatically for fees, off-platform contact, or policy issues.</p>
        </div>
      </div>

      <div className="match-pills">
        {(
          [
            ["all", `All (${data.jobs.length})`],
            ["flagged", `Auto-flagged (${data.jobs.filter((j) => j.flags.length > 0).length})`],
            ["draft", `Drafts (${data.jobs.filter((j) => j.status === "draft").length})`],
            ["published", `Published (${data.jobs.filter((j) => j.status === "published").length})`],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            className={`match-pill${filter === k ? " is-active" : ""}`}
            onClick={() => setFilter(k)}
          >
            {l}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <BriefcaseBusiness size={32} />
            <h2>No postings in this queue</h2>
          </div>
        </section>
      ) : (
        <div className="match-split">
          <div className="match-list">
            {filtered.map((job) => (
              <button
                key={job.id}
                type="button"
                className={`match-list-card${active?.id === job.id ? " is-selected" : ""}`}
                onClick={() => setSelectedId(job.id)}
              >
                <div className="match-list-card-top">
                  <div className="match-list-card-copy">
                    <strong>{job.title}</strong>
                    <span>{job.company_name}</span>
                  </div>
                  <span
                    className={`me-essentials-pill ${
                      job.flags.length > 0 ? "me-essentials-warn" : "me-band-unscored"
                    }`}
                  >
                    {job.flags.length > 0 ? "Auto-flagged" : job.status}
                  </span>
                </div>
                <div className="match-list-card-meta">
                  <span>{job.applicants_count} applicants</span>
                  <span>{new Date(job.created_at).toLocaleDateString("en-NG")}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="match-detail">
            {active && (
              <section className="me-card">
                {active.flags.length > 0 && (
                  <div className="me-warning-banner" role="alert">
                    <AlertTriangle size={18} />
                    <div>
                      <strong>Why it&apos;s flagged</strong>
                      {active.flags.map((f) => (
                        <p key={f.code}>
                          <strong>{f.label}:</strong> {f.detail}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h2 className="me-title">{active.title}</h2>
                  <p className="me-subtitle">
                    {active.company_name} · {active.location || "Flexible"} · {active.status}
                  </p>
                </div>

                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, whiteSpace: "pre-line" }}>
                  {active.description}
                </p>

                <div className="p2-actions">
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={mutation.isPending || active.status === "published"}
                    onClick={() =>
                      mutation.mutate({ data: { jobId: active.id, status: "published" } })
                    }
                  >
                    Approve &amp; publish
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={mutation.isPending || active.status === "draft"}
                    onClick={() =>
                      mutation.mutate({ data: { jobId: active.id, status: "draft" } })
                    }
                  >
                    Return to draft
                  </button>
                  <button
                    type="button"
                    className="button a04-reject-btn"
                    disabled={mutation.isPending || active.status === "closed"}
                    onClick={() =>
                      mutation.mutate({ data: { jobId: active.id, status: "closed" } })
                    }
                  >
                    Close posting
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
