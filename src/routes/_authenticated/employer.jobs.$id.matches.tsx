import { useMemo, useState } from "react";
import { createFileRoute, Link, notFound, redirect, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Lock,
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
      "Recommended candidates",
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

type CandidateFilter = "all" | "essentials" | "applied" | "not_applied" | "shortlisted";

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
  const [filter, setFilter] = useState<CandidateFilter>("all");

  const visible = useMemo(() => {
    return data.candidates.filter((c) => {
      if (filter === "essentials") return c.match.essentials_met;
      if (filter === "applied") return Boolean(c.application_status);
      if (filter === "not_applied") return !c.application_status;
      if (filter === "shortlisted") return c.application_status === "shortlisted";
      return true;
    });
  }, [data.candidates, filter]);

  const active =
    visible.find((candidate) => candidate.candidate_id === selectedId) ?? visible[0] ?? null;

  const activeIndex = active
    ? visible.findIndex((c) => c.candidate_id === active.candidate_id) + 1
    : 0;

  return (
    <div className="match-page">
      <Link className="phase-back-link" to="/employer/jobs">
        <ArrowLeft size={14} aria-hidden="true" />
        Back to vacancies
      </Link>

      <div className="p2-heading">
        <div>
          <p className="eyebrow">E05 · RECOMMENDED CANDIDATES</p>
          <h1>{data.job.title}</h1>
          <p>
            People whose profiles match your vacancy, best match first. Protected personal details
            are excluded from scoring.
          </p>
        </div>
        <span className="recruit-badge">
          <ShieldCheck size={15} />
          Privacy-first ranking
        </span>
      </div>

      {/* E05 Privacy Notice */}
      <div className="j02-info-bar" role="status">
        <Lock size={16} aria-hidden="true" />
        <span>
          <strong>We respect candidates&apos; privacy settings.</strong> You see profiles only for
          people who made their profile visible or applied to this vacancy. Hidden profiles are
          never listed.
        </span>
      </div>

      <div className="match-toolbar">
        <div className="match-pills" role="group" aria-label="Filter candidates">
          {(
            [
              ["all", `All (${data.candidates.length})`],
              [
                "essentials",
                `Meets all essentials (${data.candidates.filter((c) => c.match.essentials_met).length})`,
              ],
              [
                "applied",
                `Applied (${data.candidates.filter((c) => Boolean(c.application_status)).length})`,
              ],
              [
                "not_applied",
                `Not applied yet (${data.candidates.filter((c) => !c.application_status).length})`,
              ],
              [
                "shortlisted",
                `Shortlisted (${data.candidates.filter((c) => c.application_status === "shortlisted").length})`,
              ],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`match-pill${filter === key ? " is-active" : ""}`}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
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
            <h2>No eligible candidates match this filter</h2>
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
                      {candidate.visibility === "public" ? "Open profile" : "Applied"}
                    </span>
                  </div>
                  <div className="match-list-card-foot">
                    {candidate.match.essentials_total > 0 ? (
                      candidate.match.essentials_met ? (
                        <span className="me-essentials-pill me-essentials-ok">
                          <CheckCircle2 size={12} aria-hidden="true" />
                          {candidate.match.essentials_matched} of {candidate.match.essentials_total} essentials
                        </span>
                      ) : (
                        <span className="me-essentials-pill me-essentials-warn">
                          <AlertTriangle size={12} aria-hidden="true" />
                          {candidate.match.essentials_matched} of {candidate.match.essentials_total} essentials
                        </span>
                      )
                    ) : (
                      <span className="me-band-pill me-band-unscored">No requirements yet</span>
                    )}
                    {candidate.application_status && (
                      <span className="p2-pill" style={{ textTransform: "capitalize" }}>
                        {candidate.application_status}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="match-detail" style={{ display: "grid", gap: 14 }}>
            {active && (
              <>
                <MatchExplanation
                  result={active.match}
                  title={`Candidate #${activeIndex}`}
                  subtitle={`${active.headline} · ${active.years_experience} yrs experience · ${
                    active.application_status
                      ? `Applied (${active.application_status})`
                      : active.visibility === "public"
                        ? "Open profile"
                        : "Eligible candidate"
                  }`}
                />
                <div className="j04-card">
                  <div className="j04-cta-bar">
                    <Link
                      className="button button-primary"
                      to="/employer/interviews"
                      style={{ flex: 1, justifyContent: "center" }}
                    >
                      <CalendarDays size={15} /> Schedule interview
                    </Link>
                    <Link className="button button-secondary" to="/employer/applicants">
                      Manage in Applicants
                    </Link>
                    <span
                      className="button button-quiet"
                      aria-disabled="true"
                      title="Messaging requires the public.messages table in Supabase"
                    >
                      Message (Soon)
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
