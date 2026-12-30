import { useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Bookmark } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/DashboardShell";
import { seekerSavedJobsOptions } from "@/lib/seeker.queries";
import { applyToJob, toggleSavedJob } from "@/lib/seeker.functions";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/seeker/saved")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "job_seeker");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(seekerSavedJobsOptions()).then(() => undefined),
  head: () =>
    dashboardHead("Saved jobs", "Jobs you bookmarked. Apply before they close."),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load saved jobs</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

type SortMode = "closing" | "match";

function Screen() {
  return (
    <DashboardShell role="job_seeker" activeItem="Saved jobs">
      <SavedJobsView />
    </DashboardShell>
  );
}

function SavedJobsView() {
  const { data } = useSuspenseQuery(seekerSavedJobsOptions());
  const [sort, setSort] = useState<SortMode>("closing");
  const qc = useQueryClient();
  const unsaveFn = useServerFn(toggleSavedJob);
  const applyFn = useServerFn(applyToJob);

  const unsaveMutation = useMutation({
    mutationFn: unsaveFn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["seeker"] }),
        qc.invalidateQueries({ queryKey: ["matches", "seeker"] }),
      ]);
      toast.success("Removed from saved jobs");
    },
  });

  const applyMutation = useMutation({
    mutationFn: applyFn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["seeker"] }),
        qc.invalidateQueries({ queryKey: ["matches", "seeker"] }),
      ]);
      toast.success("Application sent");
    },
    onError: (err) => {
      toast.error("Could not apply", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const sorted = useMemo(() => {
    const list = [...data.jobs];
    if (sort === "match") {
      return list.sort((a, b) => b.score - a.score);
    }
    return list.sort((a, b) => {
      if (!a.closing_date && !b.closing_date) return 0;
      if (!a.closing_date) return 1;
      if (!b.closing_date) return -1;
      return a.closing_date.localeCompare(b.closing_date);
    });
  }, [data.jobs, sort]);

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Saved jobs</h1>
          <p>Jobs you liked. Apply before they close.</p>
        </div>
        <Link className="button button-secondary" to="/seeker/matches">
          See jobs for you
        </Link>
      </div>

      <div className="match-pills" role="group" aria-label="Sort saved jobs">
        <button
          type="button"
          className={`match-pill${sort === "closing" ? " is-active" : ""}`}
          aria-pressed={sort === "closing"}
          onClick={() => setSort("closing")}
        >
          Closing soonest
        </button>
        <button
          type="button"
          className={`match-pill${sort === "match" ? " is-active" : ""}`}
          aria-pressed={sort === "match"}
          onClick={() => setSort("match")}
        >
          Best match
        </button>
      </div>

      {sorted.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <Bookmark size={32} />
            <h2>No saved jobs yet</h2>
            <p>Bookmark roles from Find matches to keep them handy here.</p>
          </div>
        </section>
      ) : (
        <div className="j09-grid">
          {sorted.map((job) => (
            <article className="e03-card" key={job.job_id}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                <span className="emp-company-monogram" style={{ width: 38, height: 38, fontSize: 13 }}>
                  {job.company_name.slice(0, 2).toUpperCase()}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: 16 }}>{job.title}</h2>
                  <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--muted)" }}>
                    {job.company_name}
                  </p>
                </div>
                <button
                  type="button"
                  className="j09-bookmark-btn"
                  aria-label={`Remove ${job.title} from saved jobs`}
                  onClick={() =>
                    unsaveMutation.mutate({ data: { jobId: job.job_id, save: false } })
                  }
                >
                  <Bookmark size={16} fill="currentColor" />
                </button>
              </div>

              <div className="match-list-card-meta">
                <span className="me-essentials-pill me-essentials-ok">{job.score}% match</span>
                {job.location && <span>{job.location}</span>}
                {job.work_type && <span>{job.work_type}</span>}
              </div>

              <small style={{ color: "var(--muted)", fontSize: 12 }}>
                {job.closing_date
                  ? `Closes ${new Date(job.closing_date).toLocaleDateString("en-NG")}`
                  : "No closing date set"}
              </small>

              <div className="p2-actions">
                {job.application_status ? (
                  <span
                    className="me-essentials-pill me-essentials-ok"
                    style={{ textTransform: "capitalize" }}
                  >
                    {job.application_status}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={applyMutation.isPending || job.status !== "published"}
                    onClick={() => applyMutation.mutate({ data: { jobId: job.job_id } })}
                  >
                    Apply with my CV
                  </button>
                )}
                <Link className="button button-quiet" to="/seeker/matches">
                  View job
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
