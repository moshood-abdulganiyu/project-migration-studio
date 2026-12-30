import { useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { UsersRound, X } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { employerPipelineOptions } from "@/lib/employer-pipeline.queries";
import {
  updateApplicationStatus,
  type ApplicationStage,
} from "@/lib/employer-pipeline.functions";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/employer/applicants")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "employer");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(employerPipelineOptions(null)).then(() => undefined),
  head: () =>
    dashboardHead(
      "Applicants",
      "Move candidates through hiring stages with transparent match scores.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load applicants</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

const STAGES: Array<{
  key: ApplicationStage;
  label: string;
  next?: ApplicationStage;
  nextLabel?: string;
  prev?: ApplicationStage;
  prevLabel?: string;
}> = [
  { key: "applied", label: "New", next: "shortlisted", nextLabel: "Shortlist →" },
  {
    key: "shortlisted",
    label: "Shortlisted",
    prev: "applied",
    prevLabel: "New",
    next: "interview",
    nextLabel: "Interview →",
  },
  {
    key: "interview",
    label: "Interview",
    prev: "shortlisted",
    prevLabel: "Shortlisted",
    next: "hired",
    nextLabel: "Mark hired →",
  },
  { key: "hired", label: "Hired", prev: "interview", prevLabel: "Interview" },
  { key: "rejected", label: "Not moving forward" },
];

function Screen() {
  return (
    <DashboardShell role="employer" activeItem="Applicants">
      <ApplicantsBoard />
    </DashboardShell>
  );
}

function ApplicantsBoard() {
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const { data } = useSuspenseQuery(employerPipelineOptions(selectedJobId));
  const qc = useQueryClient();
  const moveFn = useServerFn(updateApplicationStatus);

  const moveMutation = useMutation({
    mutationFn: moveFn,
    onSuccess: async (res) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["employer", "pipeline"] }),
        qc.invalidateQueries({ queryKey: ["employer", "overview"] }),
        qc.invalidateQueries({ queryKey: ["employer", "interviews"] }),
      ]);
      toast.success(`Moved applicant to ${res.status}`);
    },
    onError: (err) => {
      toast.error("Could not update stage", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const stats = useMemo(() => {
    const apps = data.applicants;
    const count = (s: ApplicationStage) => apps.filter((a) => a.status === s).length;
    return [
      { n: apps.length, label: "Applicants" },
      { n: count("shortlisted") + count("interview"), label: "In progress" },
      { n: count("interview"), label: "At interview" },
      { n: count("hired"), label: "Hired" },
    ];
  }, [data.applicants]);

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Applicants</h1>
          <p>Move people through your hiring stages. Candidates see a clear status update.</p>
        </div>

        {data.jobs.length > 0 && (
          <label className="p2-field" style={{ margin: 0, minWidth: 260 }}>
            <span>Vacancy</span>
            <select
              value={data.active_job_id ?? ""}
              onChange={(e) => setSelectedJobId(e.target.value || null)}
              style={{
                minHeight: 44,
                padding: "0 12px",
                borderRadius: 10,
                border: "1px solid var(--line)",
                background: "var(--paper)",
              }}
            >
              {data.jobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title} ({job.status})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {data.jobs.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <UsersRound size={32} />
            <h2>No vacancies yet</h2>
            <p>Create a vacancy first so candidates can apply to it.</p>
            <Link className="button button-primary" to="/employer/jobs/new">
              Post a job
            </Link>
          </div>
        </section>
      ) : (
        <>
          <div className="e02-kpis">
            {stats.map((s) => (
              <div className="e02-kpi-card" key={s.label}>
                <span className="e02-kpi-num">{s.n}</span>
                <small>{s.label}</small>
              </div>
            ))}
          </div>

          <div className="e07-scroll">
            <div className="e07-board">
              {STAGES.map((stage) => {
                const items = data.applicants
                  .filter((a) =>
                    stage.key === "rejected"
                      ? a.status === "rejected" || a.status === "withdrawn"
                      : a.status === stage.key,
                  )
                  .sort((a, b) => b.score - a.score);

                return (
                  <section className="e07-col" aria-label={stage.label} key={stage.key}>
                    <div className="e07-col-head">
                      <h2>{stage.label}</h2>
                      <span>{items.length}</span>
                    </div>

                    {items.length === 0 ? (
                      <p className="e07-empty">Nobody here yet</p>
                    ) : (
                      items.map((person) => (
                        <article className="e07-card" key={person.id}>
                          <strong>{person.headline}</strong>
                          <small>{person.years_experience} yrs experience</small>
                          <div className="e07-card-meta">
                            <span
                              className={`me-essentials-pill ${
                                person.essentials_met ? "me-essentials-ok" : "me-essentials-warn"
                              }`}
                            >
                              {person.score}% match
                            </span>
                            <small>{new Date(person.created_at).toLocaleDateString("en-NG")}</small>
                          </div>

                          <div className="e07-card-actions">
                            {stage.prev && (
                              <button
                                type="button"
                                className="e07-icon-btn"
                                title={`Move back to ${stage.prevLabel}`}
                                aria-label={`Move back to ${stage.prevLabel}`}
                                disabled={moveMutation.isPending}
                                onClick={() =>
                                  moveMutation.mutate({
                                    data: { applicationId: person.id, status: stage.prev! },
                                  })
                                }
                              >
                                ←
                              </button>
                            )}
                            {stage.next && (
                              <button
                                type="button"
                                className="e07-next-btn"
                                disabled={moveMutation.isPending}
                                onClick={() =>
                                  moveMutation.mutate({
                                    data: { applicationId: person.id, status: stage.next! },
                                  })
                                }
                              >
                                {stage.nextLabel}
                              </button>
                            )}
                            {stage.key !== "rejected" && stage.key !== "hired" && (
                              <button
                                type="button"
                                className="e07-icon-btn is-danger"
                                title="Not moving forward"
                                aria-label="Not moving forward"
                                disabled={moveMutation.isPending}
                                onClick={() =>
                                  moveMutation.mutate({
                                    data: { applicationId: person.id, status: "rejected" },
                                  })
                                }
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>
                        </article>
                      ))
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
