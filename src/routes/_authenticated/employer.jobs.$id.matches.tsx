import { useState } from "react";
import { createFileRoute, Link, notFound, redirect, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { MatchExplanation } from "@/components/MatchExplanation";
import { employerJobMatchesOptions } from "@/lib/matching.queries";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/employer/jobs/$id/matches")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "employer");
    if (to) throw redirect({ to });
  },
  loader: ({ context, params }) => {
    if (!z.uuid().safeParse(params.id).success) throw notFound();
    return context.queryClient
      .ensureQueryData(employerJobMatchesOptions(params.id))
      .then(() => undefined);
  },
  head: () =>
    dashboardHead(
      "Candidate matches",
      "Review deterministic, explainable candidate match scores for your vacancy.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load candidate matches</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
  notFoundComponent: () => <p>Vacancy not found.</p>,
});

function Screen() {
  const params = Route.useParams();
  return (
    <DashboardShell role="employer" activeItem="Recommended candidates">
      <EmployerJobMatchesView jobId={params.id} />
    </DashboardShell>
  );
}

function EmployerJobMatchesView({ jobId }: { jobId: string }) {
  const { data } = useSuspenseQuery(employerJobMatchesOptions(jobId));
  const [selectedId, setSelectedId] = useState<string | null>(
    data.candidates[0]?.candidate_id ?? null,
  );
  const [onlyEssentialsMet, setOnlyEssentialsMet] = useState(false);

  const visible = onlyEssentialsMet
    ? data.candidates.filter((candidate) => candidate.match.essentials_met)
    : data.candidates;

  const active =
    visible.find((candidate) => candidate.candidate_id === selectedId) ?? visible[0] ?? null;

  return (
    <div className="match-page">
      <Link className="phase-back-link" to="/employer/jobs">
        <ArrowLeft size={14} aria-hidden="true" />
        Back to job postings
      </Link>
      <div className="p2-heading">
        <div>
          <p className="eyebrow">EXPLAINABLE SHORTLISTING</p>
          <h1>{data.job.title}</h1>
          <p>
            Candidates are ranked deterministically using role requirements only. Protected
            personal details are excluded from scoring.
          </p>
        </div>
        <span className="recruit-badge">
          <ShieldCheck size={15} />
          Hidden profiles excluded
        </span>
      </div>

      <div className="match-toolbar">
        <div className="match-pills" role="group" aria-label="Filter candidates">
          <button
            type="button"
            className={`match-pill${!onlyEssentialsMet ? " is-active" : ""}`}
            aria-pressed={!onlyEssentialsMet}
            onClick={() => setOnlyEssentialsMet(false)}
          >
            All eligible ({data.candidates.length})
          </button>
          <button
            type="button"
            className={`match-pill${onlyEssentialsMet ? " is-active" : ""}`}
            aria-pressed={onlyEssentialsMet}
            onClick={() => setOnlyEssentialsMet(true)}
          >
            Essentials met ({data.candidates.filter((c) => c.match.essentials_met).length})
          </button>
        </div>
        <Link
          className="button button-secondary"
          to="/employer/jobs/$id/edit"
          params={{ id: data.job.id }}
        >
          Edit requirements
        </Link>
      </div>

      {visible.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <UsersRound size={32} />
            <h2>No eligible candidates to show yet</h2>
            <p>
              Only applicants for this role and candidates who chose public visibility appear here.
            </p>
          </div>
        </section>
      ) : (
        <div className="match-split">
          <div className="match-list" role="list" aria-label="Matched candidates">
            {visible.map((candidate, index) => {
              const isSelected = active?.candidate_id === candidate.candidate_id;
              return (
                <button
                  key={candidate.candidate_id}
                  type="button"
                  role="listitem"
                  className={`match-list-card${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(candidate.candidate_id)}
                >
                  <div className="match-list-card-top">
                    <div className="match-list-card-copy">
                      <strong>Candidate #{index + 1}</strong>
                      <span>{candidate.headline}</span>
                    </div>
                    <span className={`me-score-chip me-band-${candidate.match.band}`}>
                      {candidate.match.band === "unscored"
                        ? "—"
                        : `${Math.round(candidate.match.score)}%`}
                    </span>
                  </div>
                  <div className="match-list-card-meta">
                    <span>{candidate.years_experience} yrs experience</span>
                    <span>
                      {candidate.visibility === "public" ? "Public profile" : "Applicant"}
                    </span>
                  </div>
                  <div className="match-list-card-foot">
                    {candidate.match.essentials_total > 0 ? (
                      candidate.match.essentials_met ? (
                        <span className="me-essentials-pill me-essentials-ok">
                          <CheckCircle2 size={12} aria-hidden="true" />
                          Essentials met
                        </span>
                      ) : (
                        <span className="me-essentials-pill me-essentials-warn">
                          <AlertTriangle size={12} aria-hidden="true" />
                          Missing essentials
                        </span>
                      )
                    ) : (
                      <span className="me-band-pill me-band-unscored">No requirements yet</span>
                    )}
                    {candidate.application_status && (
                      <span className="p2-pill">{candidate.application_status}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="match-detail">
            {active && (
              <MatchExplanation
                result={active.match}
                title={`Candidate #${visible.findIndex((c) => c.candidate_id === active.candidate_id) + 1}`}
                subtitle={`${active.headline} · ${active.years_experience} yrs experience`}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
