import {
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  MatchBand,
  MatchBreakdownItem,
  MatchResult,
  MatchStatus,
  RequirementCategory,
} from "@/lib/matching";

const BAND_LABELS: Record<MatchBand, string> = {
  strong: "Strong match",
  good: "Good match",
  limited: "Limited match",
  unscored: "Not scored",
};

const CATEGORY_LABELS: Record<RequirementCategory, string> = {
  skill: "Skills",
  education: "Education",
  experience: "Experience",
  certification: "Certifications",
  other: "Other",
};

const STATUS_META: Record<
  MatchStatus,
  { label: string; icon: typeof CheckCircle2; className: string }
> = {
  match: {
    label: "Match",
    icon: CheckCircle2,
    className: "me-status-match",
  },
  partial: {
    label: "Partial",
    icon: MinusCircle,
    className: "me-status-partial",
  },
  missing: {
    label: "Missing",
    icon: XCircle,
    className: "me-status-missing",
  },
};

function ScoreRing({ score, band }: { score: number; band: MatchBand }) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const dashOffset = circumference * (1 - clamped / 100);
  const displayScore = Math.round(clamped);

  return (
    <div
      className={`me-ring me-ring-${band}`}
      role="img"
      aria-label={`Match score ${displayScore} percent, ${BAND_LABELS[band]}`}
    >
      <svg viewBox="0 0 84 84" width="84" height="84" aria-hidden="true">
        <circle className="me-ring-track" cx="42" cy="42" r={radius} />
        <circle
          className="me-ring-progress"
          cx="42"
          cy="42"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className="me-ring-value">
        <strong>{displayScore}</strong>
        <span>%</span>
      </div>
    </div>
  );
}

function RequirementRow({ item }: { item: MatchBreakdownItem }) {
  const meta = STATUS_META[item.status];
  const StatusIcon = meta.icon;

  return (
    <li className={`me-req-row ${meta.className}`}>
      <div className="me-req-status">
        <StatusIcon size={17} aria-hidden="true" />
        <span>{meta.label}</span>
      </div>
      <div className="me-req-copy">
        <div className="me-req-head">
          <strong>{item.label}</strong>
          <span className="me-category-tag">{CATEGORY_LABELS[item.category]}</span>
        </div>
        <p>{item.note}</p>
      </div>
      <div className="me-req-points" aria-label={`${item.points} of ${item.max_points} points`}>
        <strong>{item.points.toFixed(1)}</strong>
        <small>/ {item.max_points.toFixed(1)} pts</small>
      </div>
    </li>
  );
}

export function MatchExplanation({
  result,
  title,
  subtitle,
  compact = false,
}: {
  result: MatchResult;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const essentials = result.breakdown.filter((item) => item.type === "essential");
  const preferred = result.breakdown.filter((item) => item.type === "preferred");
  const unmetEssentials = essentials.filter((item) => item.status !== "match");

  return (
    <section
      className={`me-card${compact ? " me-card-compact" : ""}`}
      aria-label={title ? `Match explanation for ${title}` : "Match explanation"}
    >
      <header className="me-header">
        <ScoreRing score={result.score} band={result.band} />
        <div className="me-summary">
          <div className="me-badges">
            <span className={`me-band-pill me-band-${result.band}`}>
              {BAND_LABELS[result.band]}
            </span>
            {result.essentials_total > 0 && (
              <span
                className={`me-essentials-pill ${
                  result.essentials_met ? "me-essentials-ok" : "me-essentials-warn"
                }`}
              >
                {result.essentials_met ? (
                  <>
                    <CheckCircle2 size={13} aria-hidden="true" />
                    Essentials met ({result.essentials_matched}/{result.essentials_total})
                  </>
                ) : (
                  <>
                    <AlertTriangle size={13} aria-hidden="true" />
                    Missing essentials ({result.essentials_matched}/{result.essentials_total})
                  </>
                )}
              </span>
            )}
          </div>
          {title && <h2 className="me-title">{title}</h2>}
          {subtitle && <p className="me-subtitle">{subtitle}</p>}
          <p className="me-counts">
            {result.essentials_total > 0
              ? `${result.essentials_matched} of ${result.essentials_total} essential`
              : "No essential requirements"}
            {" · "}
            {result.preferred_total > 0
              ? `${result.preferred_matched} of ${result.preferred_total} preferred`
              : "No preferred requirements"}
          </p>
        </div>
      </header>

      {!result.essentials_met && unmetEssentials.length > 0 && (
        <div className="me-warning-banner" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>
              {unmetEssentials.length === 1
                ? "1 essential requirement is not fully met"
                : `${unmetEssentials.length} essential requirements are not fully met`}
            </strong>
            <p>
              Even when the overall score is high, review{" "}
              {unmetEssentials.map((item) => item.label).join(", ")} before making a decision.
            </p>
          </div>
        </div>
      )}

      {result.categories.length > 0 && (
        <div className="me-categories" aria-label="Category score breakdown">
          {result.categories.map((cat) => (
            <div className="me-cat-row" key={cat.category}>
              <span className="me-cat-label">{CATEGORY_LABELS[cat.category]}</span>
              <div
                className="me-cat-track"
                role="progressbar"
                aria-label={`${CATEGORY_LABELS[cat.category]} score`}
                aria-valuenow={cat.percentage}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span className="me-cat-fill" style={{ width: `${cat.percentage}%` }} />
              </div>
              <span className="me-cat-pct">{cat.percentage}%</span>
            </div>
          ))}
        </div>
      )}

      {result.breakdown.length === 0 ? (
        <div className="me-empty">
          <p>
            This vacancy has no structured requirements yet, so a deterministic match breakdown
            cannot be calculated.
          </p>
        </div>
      ) : (
        <div className="me-groups">
          {essentials.length > 0 && (
            <div className="me-group">
              <div className="me-group-heading">
                <h3>Essential requirements</h3>
                <span>Must have · 2× weight</span>
              </div>
              <ul className="me-req-list">
                {essentials.map((item) => (
                  <RequirementRow item={item} key={item.requirement_id} />
                ))}
              </ul>
            </div>
          )}

          {preferred.length > 0 && (
            <div className="me-group">
              <div className="me-group-heading">
                <h3>Preferred requirements</h3>
                <span>Nice to have · 1× weight</span>
              </div>
              <ul className="me-req-list">
                {preferred.map((item) => (
                  <RequirementRow item={item} key={item.requirement_id} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <footer className="me-footer">
        <ShieldCheck size={15} aria-hidden="true" />
        <span>
          Match estimates are a guide, not a guarantee. Protected personal details are never used
          in scoring, and hiring decisions belong to people.
        </span>
      </footer>
    </section>
  );
}
