import { useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Building2,
  CheckCircle2,
  MapPin,
  Search,
  ShieldCheck,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { MatchExplanation } from "@/components/MatchExplanation";
import { seekerMatchesOptions } from "@/lib/matching.queries";
import { applyToJob, toggleSavedJob } from "@/lib/seeker.functions";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/seeker/matches")({
  validateSearch: z.object({
    state: z.string().optional(),
    types: z.string().optional(),
    level: z.string().optional(),
    q: z.string().optional(),
  }),
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "job_seeker");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(seekerMatchesOptions()).then(() => undefined),
  head: () =>
    dashboardHead(
      "Find matches",
      "Explore published SmartRecruit vacancies with deterministic, explainable match scores.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load matches</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

type FilterMode = "all" | "essentials_met" | "strong";

function formatSalary(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  const fmt = (value: number) => `₦${Math.round(value).toLocaleString("en-NG")}`;
  if (min !== null && max !== null) return `${fmt(min)} – ${fmt(max)}`;
  if (min !== null) return `From ${fmt(min)}`;
  return `Up to ${fmt(max as number)}`;
}

function Screen() {
  return (
    <DashboardShell role="job_seeker" activeItem="Find matches">
      <SeekerMatchesView />
    </DashboardShell>
  );
}

function SeekerMatchesView() {
  const { data } = useSuspenseQuery(seekerMatchesOptions());
  const search = Route.useSearch();
  const [query, setQuery] = useState(search.q ?? "");
  const [filter, setFilter] = useState<FilterMode>("all");
  const preferredState = (search.state ?? "").trim().toLowerCase();
  const preferredTypes = useMemo(
    () =>
      (search.types ?? "")
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    [search.types],
  );
  const [selectedId, setSelectedId] = useState<string | null>(data.items[0]?.job.id ?? null);
  const qc = useQueryClient();
  const saveFn = useServerFn(toggleSavedJob);
  const applyFn = useServerFn(applyToJob);

  const saveMutation = useMutation({
    mutationFn: saveFn,
    onSuccess: async (res) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["matches", "seeker"] }),
        qc.invalidateQueries({ queryKey: ["seeker"] }),
      ]);
      toast.success(res.saved ? "Job saved" : "Removed from saved jobs");
    },
    onError: (err) => {
      toast.error("Could not update saved job", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const applyMutation = useMutation({
    mutationFn: applyFn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["matches", "seeker"] }),
        qc.invalidateQueries({ queryKey: ["seeker"] }),
      ]);
      toast.success("Application sent", {
        description: "Track it anytime in Applications.",
      });
    },
    onError: (err) => {
      toast.error("Could not submit application", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = data.items.filter((item) => {
      if (filter === "essentials_met" && !item.match.essentials_met) return false;
      if (filter === "strong" && item.match.band !== "strong") return false;
      if (preferredTypes.length > 0) {
        const jobMode = `${item.job.work_type ?? ""} ${item.job.employment_type ?? ""}`.toLowerCase();
        if (!preferredTypes.some((t) => jobMode.includes(t))) return false;
      }
      if (!needle) return true;
      const haystack = [
        item.job.title,
        item.job.company_name,
        item.job.location ?? "",
        item.job.department ?? "",
        item.job.work_type ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
    if (!preferredState) return list;
    const stateToken = preferredState.replace(" (abuja)", "");
    return [...list].sort((a, b) => {
      const aLocal = (a.job.location ?? "").toLowerCase().includes(stateToken) ? 1 : 0;
      const bLocal = (b.job.location ?? "").toLowerCase().includes(stateToken) ? 1 : 0;
      if (aLocal !== bLocal) return bLocal - aLocal;
      return b.match.score - a.match.score;
    });
  }, [data.items, filter, preferredState, preferredTypes, query]);

  const active =
    filtered.find((item) => item.job.id === selectedId) ?? filtered[0] ?? null;

  const profileEmpty =
    data.profile_summary.skills_count === 0 &&
    data.profile_summary.education_count === 0 &&
    data.profile_summary.experience_count === 0;

  return (
    <div className="match-page">
      <div className="p2-heading">
        <div>
          <p className="eyebrow">DETERMINISTIC MATCHING</p>
          <h1>Find matches</h1>
          <p>
            Every published role is scored transparently from your skills, education, experience
            and certifications.
          </p>
        </div>
        <span className="recruit-badge">
          <ShieldCheck size={15} />
          Fairness-checked scoring
        </span>
      </div>

      {profileEmpty && (
        <div className="me-warning-banner" role="status">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>Complete your profile to improve match accuracy</strong>
            <p>
              Add your skills, education and work experience so we can calculate your fit
              against published roles.{" "}
              <Link className="me-inline-link" to="/seeker/profile">
                Open your profile <ArrowRight size={13} />
              </Link>
            </p>
          </div>
        </div>
      )}

      <div className="match-toolbar">
        <label className="match-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search by job title, company or location"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search published vacancies"
          />
        </label>
        <div className="match-pills" role="group" aria-label="Filter matches">
          {(
            [
              ["all", `All (${data.items.length})`],
              [
                "essentials_met",
                `Essentials met (${data.items.filter((i) => i.match.essentials_met).length})`,
              ],
              [
                "strong",
                `Strong match (${data.items.filter((i) => i.match.band === "strong").length})`,
              ],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`match-pill${filter === value ? " is-active" : ""}`}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <Building2 size={32} />
            <h2>
              {data.items.length === 0 ? "No published vacancies yet" : "No roles match your filter"}
            </h2>
            <p>
              {data.items.length === 0
                ? "Verified employers are preparing new opportunities. Check back soon."
                : "Try clearing your search or switching back to all matches."}
            </p>
          </div>
        </section>
      ) : (
        <div className="match-split">
          <div className="match-list" role="list" aria-label="Matched vacancies">
            {filtered.map((item) => {
              const isSelected = active?.job.id === item.job.id;
              const salary = formatSalary(item.job.salary_min, item.job.salary_max);
              return (
                <button
                  key={item.job.id}
                  type="button"
                  role="listitem"
                  className={`match-list-card${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(item.job.id)}
                >
                  <div className="match-list-card-top">
                    <div className="match-list-card-copy">
                      <strong>{item.job.title}</strong>
                      <span>
                        {item.job.company_name}
                        {item.job.company_verified ? " · Verified" : ""}
                      </span>
                    </div>
                    <span className={`me-score-chip me-band-${item.match.band}`}>
                      {item.match.band === "unscored" ? "—" : `${Math.round(item.match.score)}%`}
                    </span>
                  </div>
                  <div className="match-list-card-meta">
                    <span>
                      <MapPin size={12} aria-hidden="true" />
                      {item.job.location || "Flexible"}
                    </span>
                    {item.job.work_type && <span>{item.job.work_type}</span>}
                    {item.job.employment_type && <span>{item.job.employment_type}</span>}
                  </div>
                  {salary && <p className="match-list-salary">{salary}</p>}
                  <div className="match-list-card-foot">
                    {item.match.essentials_total > 0 ? (
                      item.match.essentials_met ? (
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
                    {item.application_status && (
                      <span className="p2-pill">{item.application_status}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="match-detail">
            {active && (
              <>
                <MatchExplanation
                  result={active.match}
                  title={active.job.title}
                  subtitle={[
                    active.job.company_name,
                    active.job.location || "Flexible",
                    active.job.work_type,
                    active.job.employment_type,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
                <article className="p2-panel match-description">
                  <div className="e02-card-head">
                    <h3 style={{ margin: 0 }}>About this role</h3>
                    <div className="p2-actions">
                      <button
                        type="button"
                        className="button button-quiet"
                        style={{ borderColor: "var(--line)" }}
                        disabled={saveMutation.isPending}
                        onClick={() =>
                          saveMutation.mutate({
                            data: { jobId: active.job.id, save: !active.saved },
                          })
                        }
                      >
                        <Bookmark
                          size={15}
                          fill={active.saved ? "currentColor" : "none"}
                        />
                        {active.saved ? "Saved" : "Save job"}
                      </button>
                      {active.application_status ? (
                        <span
                          className="me-essentials-pill me-essentials-ok"
                          style={{ textTransform: "capitalize" }}
                        >
                          {active.application_status}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="button button-primary"
                          disabled={applyMutation.isPending}
                          onClick={() =>
                            applyMutation.mutate({ data: { jobId: active.job.id } })
                          }
                        >
                          {applyMutation.isPending ? "Applying…" : "Apply with my CV"}
                        </button>
                      )}
                    </div>
                  </div>
                  <p>{active.job.description}</p>
                </article>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
