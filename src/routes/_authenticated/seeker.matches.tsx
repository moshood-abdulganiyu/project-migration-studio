import { useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Building2,
  CheckCircle2,
  ClipboardCheck,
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
      "Jobs for you",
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
type SortMode = "best" | "newest" | "closing";
type DatePostedFilter = "any" | "1" | "7" | "14" | "30";

const EXPERIENCE_LEVEL_OPTIONS = [
  "Any level",
  "Internship",
  "Graduate Trainee",
  "NYSC",
  "Entry-level",
  "Junior",
  "Senior",
] as const;

function matchesExperienceLevel(
  job: { title: string; employment_type: string | null; description: string },
  level: string,
): boolean {
  if (!level || level === "Any level") return true;
  const hay = `${job.title} ${job.employment_type ?? ""} ${job.description}`.toLowerCase();
  if (level === "Internship") return /\b(intern|internship|siwes|industrial training)\b/.test(hay);
  if (level === "Graduate Trainee") return /\b(graduate trainee|management trainee|trainee)\b/.test(hay);
  if (level === "NYSC") return /\b(nysc|corps member|corp member)\b/.test(hay);
  if (level === "Entry-level") return /\b(entry[\s-]?level|0[\s–-]+1\s*yr|fresh graduate|associate)\b/.test(hay);
  if (level === "Junior") return /\b(junior|[1-3]\+?\s*(?:yr|year)s?)\b/.test(hay);
  if (level === "Senior") return /\b(senior|lead|principal|head of|manager|[5-9]\+?\s*(?:yr|year)s?)\b/.test(hay);
  return true;
}

function formatSalary(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  const fmt = (value: number) => `₦${Math.round(value).toLocaleString("en-NG")}`;
  if (min !== null && max !== null) return `${fmt(min)} – ${fmt(max)}`;
  if (min !== null) return `From ${fmt(min)}`;
  return `Up to ${fmt(max as number)}`;
}

function monogram(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "CO";
}

function Screen() {
  return (
    <DashboardShell role="job_seeker" activeItem="Jobs for you">
      <SeekerMatchesView />
    </DashboardShell>
  );
}

function SeekerMatchesView() {
  const { data } = useSuspenseQuery(seekerMatchesOptions());
  const search = Route.useSearch();
  const [query, setQuery] = useState(search.q ?? "");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [workFilter, setWorkFilter] = useState<string>("any");
  const [levelFilter, setLevelFilter] = useState<string>(() => {
    const first = (search.level ?? "").split(",")[0]?.trim();
    return first && (EXPERIENCE_LEVEL_OPTIONS as readonly string[]).includes(first)
      ? first
      : "Any level";
  });
  const [locationFilter, setLocationFilter] = useState<string>(() =>
    search.state?.trim() ? "__preferred_all__" : "all",
  );
  const [dateFilter, setDateFilter] = useState<DatePostedFilter>("any");
  const [sortMode, setSortMode] = useState<SortMode>("best");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [reviewingApply, setReviewingApply] = useState(false);
  const [coverNote, setCoverNote] = useState("");
  const [shareMatchSummary, setShareMatchSummary] = useState(true);

  const preferredState = (search.state ?? "").trim();
  const stateToken = preferredState.toLowerCase().replace(" (abuja)", "");
  const locationOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const item of data.items) {
      const loc = item.job.location?.trim();
      if (loc) unique.add(loc);
    }
    return [...unique].sort((a, b) => a.localeCompare(b));
  }, [data.items]);
  const preferredTypes = useMemo(
    () =>
      (search.types ?? "")
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    [search.types],
  );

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
      setReviewingApply(false);
      setCoverNote("");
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
    const nowMs = Date.now();
    const list = data.items.filter((item) => {
      if (filter === "essentials_met" && !item.match.essentials_met) return false;
      if (filter === "strong" && item.match.band !== "strong") return false;
      if (
        workFilter !== "any" &&
        (item.job.work_type ?? "").toLowerCase() !== workFilter
      ) {
        return false;
      }
      if (!matchesExperienceLevel(item.job, levelFilter)) {
        return false;
      }
      if (locationFilter !== "all" && locationFilter !== "__preferred_all__") {
        if (locationFilter === "__preferred_only__" && stateToken) {
          if (!(item.job.location ?? "").toLowerCase().includes(stateToken)) return false;
        } else if ((item.job.location ?? "").trim().toLowerCase() !== locationFilter.toLowerCase()) {
          return false;
        }
      }
      if (dateFilter !== "any") {
        const days = Number(dateFilter);
        const createdMs = Date.parse(item.job.created_at);
        if (!Number.isNaN(createdMs) && nowMs - createdMs > days * 24 * 60 * 60 * 1000) {
          return false;
        }
      }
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

    return [...list].sort((a, b) => {
      if (stateToken && locationFilter === "__preferred_all__") {
        const aLocal = (a.job.location ?? "").toLowerCase().includes(stateToken) ? 1 : 0;
        const bLocal = (b.job.location ?? "").toLowerCase().includes(stateToken) ? 1 : 0;
        if (aLocal !== bLocal) return bLocal - aLocal;
      }
      if (sortMode === "newest") {
        return b.job.created_at.localeCompare(a.job.created_at);
      }
      if (sortMode === "closing") {
        return (a.job.closing_date ?? "9999").localeCompare(b.job.closing_date ?? "9999");
      }
      return b.match.score - a.match.score;
    });
  }, [
    data.items,
    dateFilter,
    filter,
    levelFilter,
    locationFilter,
    preferredTypes,
    query,
    sortMode,
    stateToken,
    workFilter,
  ]);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    filter !== "all" ||
    workFilter !== "any" ||
    levelFilter !== "Any level" ||
    dateFilter !== "any" ||
    (locationFilter !== "all" && locationFilter !== "__preferred_all__");

  function clearFilters() {
    setQuery("");
    setFilter("all");
    setWorkFilter("any");
    setLevelFilter("Any level");
    setDateFilter("any");
    setLocationFilter(stateToken ? "__preferred_all__" : "all");
  }

  const localJobs = stateToken
    ? filtered.filter((i) => (i.job.location ?? "").toLowerCase().includes(stateToken))
    : filtered;
  const otherJobs = stateToken
    ? filtered.filter((i) => !(i.job.location ?? "").toLowerCase().includes(stateToken))
    : [];

  const active = selectedId
    ? filtered.find((item) => item.job.id === selectedId) ?? null
    : null;

  const profileEmpty =
    data.profile_summary.skills_count === 0 &&
    data.profile_summary.education_count === 0 &&
    data.profile_summary.experience_count === 0;

  // J05_Job_Details__01_Job_details view
  if (detailsOpen && active) {
    const salary = formatSalary(active.job.salary_min, active.job.salary_max);
    const essentials = active.match.breakdown.filter((b) => b.type === "essential");
    const preferred = active.match.breakdown.filter((b) => b.type === "preferred");

    return (
      <div className="j04-page">
        <button
          type="button"
          className="j05-back-link"
          onClick={() => setDetailsOpen(false)}
        >
          <ArrowLeft size={16} /> Back to jobs for you
        </button>

        <section className="j05-hero">
          <div className="j05-hero-main">
            <span className="j05-monogram">{monogram(active.job.company_name)}</span>
            <div className="j05-hero-copy">
              <h1>{active.job.title}</h1>
              <p>
                {active.job.company_name}
                {active.job.location ? ` · ${active.job.location}` : ""}
                {active.job.company_verified ? " · Verified" : ""}
              </p>
              <div className="j05-meta-pills">
                {active.job.work_type && <span>{active.job.work_type}</span>}
                {active.job.employment_type && <span>{active.job.employment_type}</span>}
                {salary && <span>{salary}</span>}
                {active.job.closing_date && (
                  <span>Closes {new Date(active.job.closing_date).toLocaleDateString("en-NG")}</span>
                )}
              </div>
            </div>
          </div>

          <div className="p2-actions">
            {active.application_status ? (
              <span
                className="me-essentials-pill me-essentials-ok"
                style={{ textTransform: "capitalize" }}
              >
                <CheckCircle2 size={14} /> {active.application_status}
              </span>
            ) : (
              <button
                type="button"
                className="button button-primary"
                disabled={applyMutation.isPending}
                onClick={() => setReviewingApply(true)}
              >
                Apply with my CV
              </button>
            )}
            <button
              type="button"
              className="button button-secondary"
              disabled={saveMutation.isPending}
              onClick={() =>
                saveMutation.mutate({
                  data: { jobId: active.job.id, save: !active.saved },
                })
              }
            >
              <Bookmark size={15} fill={active.saved ? "currentColor" : "none"} />
              {active.saved ? "Saved" : "Save job"}
            </button>
          </div>
        </section>

        {/* J06_Check_Before_You_Send inline review panel */}
        {reviewingApply && !active.application_status && (
          <section className="j06-card" aria-labelledby="j06-heading">
            <div className="j06-head">
              <h2 id="j06-heading">Check before you send</h2>
              <p>
                You&apos;re applying for <strong>{active.job.title}</strong> at{" "}
                <strong>{active.job.company_name}</strong>. Nothing is sent until you press Send.
              </p>
            </div>

            {active.match.essentials_total > 0 && !active.match.essentials_met && (
              <div className="j10-hidden-alert" role="status" style={{ margin: 0 }}>
                Some essential requirements are missing from your profile. You can still apply, or
                update your profile first for a stronger match.
              </div>
            )}

            <div className="j06-grid">
              <div className="j06-share-col">
                <strong className="j06-label">What {active.job.company_name} will receive</strong>
                <div className="j06-summary-box">
                  <div className="j06-summary-row">
                    <span>Reviewed profile</span>
                    <strong>{data.profile_summary.skills_count} skills listed</strong>
                  </div>
                  <div className="j06-summary-row">
                    <span>Work experience</span>
                    <strong>{data.profile_summary.experience_count} roles</strong>
                  </div>
                  <div className="j06-summary-row">
                    <span>Education</span>
                    <strong>{data.profile_summary.education_count} entries</strong>
                  </div>
                </div>

                <div className="j06-toggle-row">
                  <div>
                    <strong>Share my {Math.round(active.match.score)}% match summary</strong>
                    <small>The employer sees which skills align. Your other matches stay private.</small>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={shareMatchSummary}
                    aria-label="Share match summary"
                    className={`j11-switch${shareMatchSummary ? " is-on" : ""}`}
                    onClick={() => setShareMatchSummary((v) => !v)}
                  >
                    <span />
                  </button>
                </div>
                <Link className="me-inline-link" to="/seeker/profile">
                  Use a different CV or update profile →
                </Link>
              </div>

              <label className="j06-note-col">
                <strong className="j06-label">Cover note (optional)</strong>
                <textarea
                  rows={5}
                  maxLength={2000}
                  value={coverNote}
                  placeholder={`A few lines on why you're a great fit for ${active.job.title}.`}
                  onChange={(e) => setCoverNote(e.target.value)}
                />
                <small>Employers are more likely to reply when you add a short note.</small>
              </label>
            </div>

            <div className="j06-actions">
              <button
                type="button"
                className="button button-primary"
                disabled={applyMutation.isPending}
                onClick={() =>
                  applyMutation.mutate({
                    data: {
                      jobId: active.job.id,
                      coverNote: coverNote.trim() || undefined,
                    },
                  })
                }
              >
                {applyMutation.isPending ? "Sending…" : "Send application"}
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={applyMutation.isPending}
                onClick={() => setReviewingApply(false)}
              >
                Cancel
              </button>
              <small>You can withdraw later from Applications.</small>
            </div>
          </section>
        )}

        <div className="j05-layout">
          <div className="j05-main">
            <section className="j04-card">
              <h2>About the role</h2>
              <p className="j05-desc">
                {active.job.description || "No detailed description was provided for this vacancy."}
              </p>
            </section>

            <section className="j04-card">
              <h2>What they are looking for</h2>
              {active.match.breakdown.length === 0 ? (
                <p className="a04-muted">No structured requirements were listed yet.</p>
              ) : (
                <div style={{ display: "grid", gap: 14 }}>
                  {essentials.length > 0 && (
                    <div>
                      <strong className="j05-req-heading">Essential requirements</strong>
                      <ul className="j05-req-list">
                        {essentials.map((req) => (
                          <li key={req.requirement_id}>
                            <span>{req.label}</span>
                            <small className={`j05-status is-${req.status}`}>{req.status}</small>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {preferred.length > 0 && (
                    <div>
                      <strong className="j05-req-heading">Preferred (nice to have)</strong>
                      <ul className="j05-req-list">
                        {preferred.map((req) => (
                          <li key={req.requirement_id}>
                            <span>{req.label}</span>
                            <small className={`j05-status is-${req.status}`}>{req.status}</small>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          <aside className="j05-side">
            <MatchExplanation
              result={active.match}
              title="How you match"
              subtitle="Deterministic, fairness-checked comparison"
            />
            <Link className="me-inline-link" to="/seeker/profile" style={{ paddingLeft: 4 }}>
              Have a missing skill? Add it in Profile →
            </Link>
          </aside>
        </div>
      </div>
    );
  }

  function renderJobCard(item: (typeof filtered)[number], outsideState = false) {
    const isSelected = active?.job.id === item.job.id;
    const salary = formatSalary(item.job.salary_min, item.job.salary_max);
    return (
      <article
        key={item.job.id}
        className={`j04-job-card${isSelected ? " is-selected" : ""}`}
      >
        <div className="j04-job-top">
          <span className="j04-monogram" aria-hidden="true">
            {monogram(item.job.company_name)}
          </span>
          <div className="j04-job-copy">
            <strong>{item.job.title}</strong>
            <span>
              {item.job.company_name}
              {item.job.company_verified ? " · Verified" : ""}
            </span>
            <small>
              <MapPin size={12} aria-hidden="true" /> {item.job.location || "Flexible"}
              {item.job.work_type ? ` · ${item.job.work_type}` : ""}
              {item.job.employment_type ? ` · ${item.job.employment_type}` : ""}
            </small>
            {outsideState && (
              <span className="j04-outside-pill">
                Outside your state · {item.job.location || "Other"}
              </span>
            )}
          </div>
        </div>

        <div className="j04-job-foot">
          <span className="j04-job-meta">
            {salary || (item.match.band === "unscored" ? "Open role" : `${Math.round(item.match.score)}% match`)}
          </span>
          {isSelected ? (
            <button
              type="button"
              className="j04-viewing-btn"
              onClick={() => setDetailsOpen(true)}
            >
              Viewing your match →
            </button>
          ) : (
            <button
              type="button"
              className="button j04-check-btn"
              onClick={() => {
                setSelectedId(item.job.id);
                setDetailsOpen(false);
              }}
            >
              Check my match
            </button>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="j04-page">
      <div className="j04-head">
        <div>
          <h1>
            {filtered.length} {filtered.length === 1 ? "job" : "jobs"} found for you
          </h1>
          <p>Choose a job you like to see how your skills compare.</p>
        </div>
        <Link className="button button-secondary" to="/seeker/find-matches">
          Edit my search
        </Link>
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

      {/* Search & filter bar */}
      <section className="j04-filter-card" aria-label="Search and filter jobs">
        <label className="j04-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search by job title, company or skill"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search published vacancies"
          />
        </label>
        <div className="j04-filter-controls">
          <label className="j04-select">
            <span>Work type</span>
            <select value={workFilter} onChange={(e) => setWorkFilter(e.target.value)}>
              <option value="any">Any</option>
              <option value="on-site">On-site</option>
              <option value="hybrid">Hybrid</option>
              <option value="remote">Remote</option>
            </select>
          </label>
          <label className="j04-select">
            <span>Experience level</span>
            <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}>
              {EXPERIENCE_LEVEL_OPTIONS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </label>
          <label className="j04-select">
            <span>Location</span>
            <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)}>
              {preferredState ? (
                <>
                  <option value="__preferred_all__">{preferredState} and other states</option>
                  <option value="__preferred_only__">{preferredState} only</option>
                </>
              ) : (
                <option value="all">All locations</option>
              )}
              {locationOptions.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </label>
          <label className="j04-select">
            <span>Date posted</span>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as DatePostedFilter)}
            >
              <option value="any">Any time</option>
              <option value="1">Last 24 hours</option>
              <option value="7">Last 7 days</option>
              <option value="14">Last 14 days</option>
              <option value="30">Last 30 days</option>
            </select>
          </label>
          <label className="j04-select">
            <span>Sort by</span>
            <select value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)}>
              <option value="best">Best fit for your search</option>
              <option value="newest">Most recent</option>
              <option value="closing">Closing soonest</option>
            </select>
          </label>
        </div>
        <div className="j04-filter-meta">
          <small>
            <strong>{filtered.length}</strong> of {data.items.length} jobs shown
          </small>
          {hasActiveFilters && (
            <button type="button" className="j05-link-btn" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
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
      </section>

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
                : "Try clearing your search or adjusting your filters."}
            </p>
          </div>
        </section>
      ) : (
        <div className="j04-split">
          <div className="j04-list">
            <div className="j04-group">
              <div className="j04-group-head">
                <h2>{preferredState ? `In ${preferredState} (${localJobs.length})` : `Available jobs (${filtered.length})`}</h2>
                {preferredState && <small>Jobs in your state</small>}
              </div>
              {localJobs.length === 0 ? (
                <p className="a04-muted">No published roles found in {preferredState} right now.</p>
              ) : (
                localJobs.map((item) => renderJobCard(item, false))
              )}
            </div>

            {otherJobs.length > 0 && (
              <div className="j04-group">
                <div className="j04-group-head">
                  <h2>In other states ({otherJobs.length})</h2>
                  <small>Still open to you if you are willing to relocate</small>
                </div>
                {otherJobs.map((item) => renderJobCard(item, true))}
              </div>
            )}
          </div>

          <aside className="j04-detail">
            {!active ? (
              <div className="j04-pick-card">
                <span className="j04-pick-icon" aria-hidden="true">
                  <ClipboardCheck size={24} />
                </span>
                <h2>Pick a job you like</h2>
                <p>
                  Look through the jobs and click <strong>Check my match</strong> on the one you
                  prefer. We&apos;ll show how your skills and experience compare.
                </p>
                <small className="j04-fairness-tag">
                  <ShieldCheck size={14} aria-hidden="true" /> Fairness-checked scoring
                </small>
              </div>
            ) : (
              <div className="j04-match-panel">
                <MatchExplanation
                  result={active.match}
                  title={active.job.title}
                  subtitle={[
                    active.job.company_name,
                    active.job.location || "Flexible",
                    active.job.work_type,
                    active.job.employment_type,
                    formatSalary(active.job.salary_min, active.job.salary_max),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />

                <div className="j04-card">
                  <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>About the role</h3>
                  <p className="a04-muted" style={{ margin: "0 0 10px" }}>
                    {active.job.description.slice(0, 260)}
                    {active.job.description.length > 260 ? "…" : ""}
                  </p>
                  <button
                    type="button"
                    className="j05-link-btn"
                    onClick={() => setDetailsOpen(true)}
                  >
                    View full job description →
                  </button>
                </div>

                <div className="j04-cta-bar">
                  {active.application_status ? (
                    <span
                      className="me-essentials-pill me-essentials-ok"
                      style={{ textTransform: "capitalize" }}
                    >
                      <CheckCircle2 size={14} /> {active.application_status}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="button button-primary"
                      style={{ flex: 1, justifyContent: "center" }}
                      disabled={applyMutation.isPending}
                      onClick={() => {
                        setDetailsOpen(true);
                        setReviewingApply(true);
                      }}
                    >
                      Apply with my CV
                    </button>
                  )}
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={saveMutation.isPending}
                    onClick={() =>
                      saveMutation.mutate({
                        data: { jobId: active.job.id, save: !active.saved },
                      })
                    }
                  >
                    <Bookmark size={15} fill={active.saved ? "currentColor" : "none"} />
                    {active.saved ? "Saved" : "Save job"}
                  </button>
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => setSelectedId(null)}
                  >
                    Back to jobs
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
