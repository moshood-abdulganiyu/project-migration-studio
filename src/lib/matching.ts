/**
 * Phase 4 — Pure, deterministic candidate-to-job matching engine.
 *
 * Design invariants:
 * - Zero LLM / network / clock / randomness calls.
 * - All scoring weights and thresholds live in MATCH_CONFIG for tuning.
 * - Fairness invariant: only job-relevant qualifications are read. Protected
 *   personal attributes (name, gender, age, photo, religion, marital status,
 *   state of origin, location, email) are never accepted or inspected.
 * - `essentials_met` is computed independently of the numeric score so a high
 *   score never masks a missing mandatory requirement.
 */

export type RequirementType = "essential" | "preferred";
export type RequirementCategory =
  | "skill"
  | "education"
  | "experience"
  | "certification"
  | "other";
export type MatchStatus = "match" | "partial" | "missing";
export type MatchBand = "strong" | "good" | "limited" | "unscored";

export const MATCH_CONFIG = {
  /** Category weights sum to 1.0 (100%). */
  weights: {
    skill: 0.4,
    education: 0.2,
    experience: 0.2,
    certification: 0.1,
    other: 0.1,
  } satisfies Record<RequirementCategory, number>,
  /** Essential requirements carry 2x the weight of preferred requirements. */
  typeMultipliers: {
    essential: 2,
    preferred: 1,
  } satisfies Record<RequirementType, number>,
  /** Fractional credit awarded per requirement outcome. */
  statusCredit: {
    match: 1,
    partial: 0.5,
    missing: 0,
  } satisfies Record<MatchStatus, number>,
  /** Minimum fraction of `min_years` required to earn partial experience credit. */
  partialExperienceRatio: 0.5,
  /** Minimum meaningful token overlap for `other` requirements. */
  otherMatchThreshold: 0.65,
  otherPartialThreshold: 0.3,
  /** Human-readable score bands (non-colour-only labels accompany these). */
  bands: {
    strongMin: 75,
    goodMin: 50,
  },
} as const;

export const REQUIREMENT_CATEGORIES: readonly RequirementCategory[] = [
  "skill",
  "education",
  "experience",
  "certification",
  "other",
];

export type MatchRequirement = {
  id: string;
  type: RequirementType;
  category: RequirementCategory;
  value: string;
  min_years: number | null;
};

export type MatchEducation = {
  degree: string | null;
  field: string | null;
  institution?: string | null;
};

export type MatchExperience = {
  title: string;
  description: string | null;
  years: number;
};

export type MatchCertification = {
  name: string;
  issuer: string | null;
};

export type MatchProject = {
  name: string;
  description: string | null;
};

/**
 * Intentionally excludes name, email, gender, age, photo, religion,
 * marital status, state of origin, and location.
 */
export type MatchCandidate = {
  skills: readonly string[];
  education: readonly MatchEducation[];
  experience: readonly MatchExperience[];
  certifications: readonly MatchCertification[];
  projects: readonly MatchProject[];
  years_experience: number;
  headline?: string | null;
  summary?: string | null;
};

export type SkillSynonymEntry = {
  name: string;
  synonyms: readonly string[];
};

export type MatchBreakdownItem = {
  requirement_id: string;
  label: string;
  type: RequirementType;
  category: RequirementCategory;
  status: MatchStatus;
  points: number;
  max_points: number;
  note: string;
};

export type CategoryScoreSummary = {
  category: RequirementCategory;
  configured_weight: number;
  effective_weight: number;
  earned_points: number;
  max_points: number;
  percentage: number;
  requirement_count: number;
};

export type MatchResult = {
  score: number;
  band: MatchBand;
  essentials_met: boolean;
  essentials_total: number;
  essentials_matched: number;
  preferred_total: number;
  preferred_matched: number;
  breakdown: MatchBreakdownItem[];
  categories: CategoryScoreSummary[];
};

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "has",
  "have",
  "in",
  "is",
  "it",
  "minimum",
  "must",
  "nice",
  "of",
  "on",
  "or",
  "plus",
  "preferred",
  "required",
  "strong",
  "that",
  "the",
  "to",
  "with",
  "work",
  "working",
  "year",
  "years",
  "experience",
]);

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9+#.\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactKey(value: string): string {
  return normalizeText(value).replace(/[\s.-]+/g, "");
}

function tokenize(value: string): string[] {
  const normalized = normalizeText(value);
  if (!normalized) return [];
  return [...new Set(normalized.split(" ").filter((t) => t.length > 1 && !STOP_WORDS.has(t)))];
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsPhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const pattern = new RegExp(`(^|[^a-z0-9+#])${escapeRegExp(needle)}([^a-z0-9+#]|$)`);
  return pattern.test(haystack);
}

/** Build a lowercase/synonym-to-canonical lookup map from taxonomy rows. */
export function buildSynonymLookup(
  taxonomy: readonly SkillSynonymEntry[],
): Map<string, string> {
  const lookup = new Map<string, string>();
  for (const entry of taxonomy) {
    const canonical = entry.name.trim();
    if (!canonical) continue;
    lookup.set(normalizeText(canonical), canonical);
    lookup.set(compactKey(canonical), canonical);
    for (const alias of entry.synonyms) {
      const cleanAlias = alias.trim();
      if (!cleanAlias) continue;
      lookup.set(normalizeText(cleanAlias), canonical);
      lookup.set(compactKey(cleanAlias), canonical);
    }
  }
  return lookup;
}

function canonicalizeSkill(value: string, lookup: Map<string, string>): string {
  const normalized = normalizeText(value);
  if (!normalized) return "";
  return lookup.get(normalized) ?? lookup.get(compactKey(value)) ?? value.trim();
}

type DegreeRule = { rank: number; label: string; patterns: readonly RegExp[] };

const DEGREE_RULES: readonly DegreeRule[] = [
  { rank: 5, label: "Doctorate", patterns: [/\bph\.?\s*d\b/, /\bdoctorate\b/, /\bdoctoral\b/] },
  {
    rank: 4,
    label: "Master's",
    patterns: [
      /\bm\.?\s*sc\b/,
      /\bm\.?\s*eng\b/,
      /\bm\.?\s*a\b/,
      /\bmba\b/,
      /\bmaster'?s?\b/,
      /\bll\.?\s*m\b/,
      /\bpostgraduate\b/,
    ],
  },
  {
    rank: 3,
    label: "Bachelor's / HND",
    patterns: [
      /\bb\.?\s*sc\b/,
      /\bb\.?\s*eng\b/,
      /\bb\.?\s*tech\b/,
      /\bb\.?\s*a\b/,
      /\bb\.?\s*ed\b/,
      /\bll\.?\s*b\b/,
      /\bbachelor'?s?\b/,
      /\bhnd\b/,
      /\bhigher national diploma\b/,
      /\bundergraduate\b/,
      /\bdegree\b/,
    ],
  },
  {
    rank: 2,
    label: "OND / Diploma",
    patterns: [
      /\bond\b/,
      /\bordinary national diploma\b/,
      /\bnational diploma\b/,
      /\bnce\b/,
      /\bassociate\b/,
      /\bdiploma\b/,
    ],
  },
  {
    rank: 1,
    label: "Secondary",
    patterns: [/\bssce\b/, /\bwaec\b/, /\bneco\b/, /\bsecondary\b/, /\bhigh school\b/],
  },
];

function detectDegree(text: string): { rank: number; label: string } | null {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  for (const rule of DEGREE_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(normalized))) {
      return { rank: rule.rank, label: rule.label };
    }
  }
  return null;
}

const EDUCATION_NOISE_TOKENS = new Set([
  "bsc",
  "b.sc",
  "beng",
  "b.eng",
  "btech",
  "ba",
  "bed",
  "llb",
  "msc",
  "m.sc",
  "meng",
  "ma",
  "mba",
  "llm",
  "phd",
  "hnd",
  "ond",
  "nce",
  "waec",
  "neco",
  "ssce",
  "bachelor",
  "bachelors",
  "master",
  "masters",
  "doctorate",
  "doctoral",
  "degree",
  "diploma",
  "higher",
  "national",
  "ordinary",
  "undergraduate",
  "postgraduate",
  "equivalent",
  "honours",
  "honors",
  "related",
  "relevant",
  "discipline",
  "field",
]);

function fieldTokens(text: string): string[] {
  return tokenize(text).filter((token) => !EDUCATION_NOISE_TOKENS.has(token));
}

function effectiveYears(candidate: SafeCandidate): number {
  const roleSum = candidate.experience.reduce(
    (sum, role) => sum + (Number.isFinite(role.years) && role.years > 0 ? role.years : 0),
    0,
  );
  const declared =
    Number.isFinite(candidate.years_experience) && candidate.years_experience > 0
      ? candidate.years_experience
      : 0;
  return round2(Math.max(roleSum, declared));
}

type SafeCandidate = {
  skills: readonly string[];
  education: readonly MatchEducation[];
  experience: readonly MatchExperience[];
  certifications: readonly MatchCertification[];
  projects: readonly MatchProject[];
  years_experience: number;
  headline: string;
  summary: string;
};

/**
 * Defensive runtime projection ensuring protected personal fields are never
 * accessible to any evaluation helper even if callers pass a wider record.
 */
function projectCandidate(raw: MatchCandidate): SafeCandidate {
  return {
    skills: Array.isArray(raw.skills) ? raw.skills : [],
    education: Array.isArray(raw.education) ? raw.education : [],
    experience: Array.isArray(raw.experience) ? raw.experience : [],
    certifications: Array.isArray(raw.certifications) ? raw.certifications : [],
    projects: Array.isArray(raw.projects) ? raw.projects : [],
    years_experience: typeof raw.years_experience === "number" ? raw.years_experience : 0,
    headline: typeof raw.headline === "string" ? raw.headline : "",
    summary: typeof raw.summary === "string" ? raw.summary : "",
  };
}

function formatYears(years: number): string {
  const rounded = round2(years);
  return `${rounded} ${rounded === 1 ? "yr" : "yrs"}`;
}

function evaluateSkill(
  req: MatchRequirement,
  candidate: SafeCandidate,
  lookup: Map<string, string>,
  totalYears: number,
): { status: MatchStatus; note: string } {
  const reqRaw = req.value.trim();
  const reqCanonical = canonicalizeSkill(reqRaw, lookup);
  const reqCanonicalNorm = normalizeText(reqCanonical);
  const reqRawNorm = normalizeText(reqRaw);

  let matchedSkill: string | null = null;
  let viaSynonym = false;

  for (const candidateSkill of candidate.skills) {
    const clean = candidateSkill.trim();
    if (!clean) continue;
    const candidateCanonical = canonicalizeSkill(clean, lookup);
    const candidateNorm = normalizeText(clean);
    const candidateCanonicalNorm = normalizeText(candidateCanonical);

    if (candidateNorm === reqRawNorm) {
      matchedSkill = clean;
      viaSynonym = false;
      break;
    }
    if (
      candidateCanonicalNorm === reqCanonicalNorm ||
      compactKey(candidateCanonical) === compactKey(reqCanonical)
    ) {
      matchedSkill = clean;
      viaSynonym = candidateNorm !== reqRawNorm;
      break;
    }
  }

  if (matchedSkill) {
    const synonymDetail = viaSynonym
      ? `Matched via synonym '${matchedSkill}' → '${reqCanonical}'`
      : `Listed skill '${matchedSkill}' matches requirement`;

    if (req.min_years !== null && req.min_years > 0) {
      if (totalYears >= req.min_years) {
        return {
          status: "match",
          note: `${synonymDetail} (${formatYears(totalYears)} vs ${formatYears(req.min_years)} requested).`,
        };
      }
      return {
        status: "partial",
        note: `${synonymDetail}, but ${formatYears(totalYears)} experience is below ${formatYears(req.min_years)} requested.`,
      };
    }

    return { status: "match", note: `${synonymDetail}.` };
  }

  // Fallback: check experience/project text for partial evidence of the skill.
  const evidenceText = normalizeText(
    [
      ...candidate.experience.map((e) => `${e.title} ${e.description ?? ""}`),
      ...candidate.projects.map((p) => `${p.name} ${p.description ?? ""}`),
    ].join(" "),
  );

  if (evidenceText && (containsPhrase(evidenceText, reqRawNorm) || containsPhrase(evidenceText, reqCanonicalNorm))) {
    return {
      status: "partial",
      note: `Mentioned in experience or projects, not listed under skills.`,
    };
  }

  // Partial overlap for multi-word skills (e.g. "Financial Modeling" vs "Financial Analysis").
  const reqTokens = tokenize(reqCanonical);
  if (reqTokens.length >= 2) {
    const skillTokenPool = new Set(candidate.skills.flatMap((s) => tokenize(canonicalizeSkill(s, lookup))));
    const overlap = reqTokens.filter((token) => skillTokenPool.has(token));
    if (overlap.length > 0 && overlap.length / reqTokens.length >= 0.5) {
      return {
        status: "partial",
        note: `Related skill overlap (${overlap.join(", ")}); exact skill not listed.`,
      };
    }
  }

  return {
    status: "missing",
    note: `Skill '${reqRaw}' is not listed on the profile.`,
  };
}

function evaluateEducation(
  req: MatchRequirement,
  candidate: SafeCandidate,
): { status: MatchStatus; note: string } {
  if (candidate.education.length === 0) {
    return { status: "missing", note: "No education entries on the profile." };
  }

  const reqDegree = detectDegree(req.value);
  const reqFields = fieldTokens(req.value);
  let bestPartial: string | null = null;

  for (const edu of candidate.education) {
    const eduDegree = detectDegree(edu.degree ?? "");
    const eduText = normalizeText(`${edu.degree ?? ""} ${edu.field ?? ""} ${edu.institution ?? ""}`);
    const degreeSatisfied =
      reqDegree === null || (eduDegree !== null && eduDegree.rank >= reqDegree.rank);
    const fieldSatisfied =
      reqFields.length === 0 ||
      reqFields.some((token) => containsPhrase(eduText, token));

    const summary = [edu.degree, edu.field].filter(Boolean).join(" in ") || edu.institution || "Qualification";

    if (degreeSatisfied && fieldSatisfied) {
      if (reqDegree && eduDegree && eduDegree.rank > reqDegree.rank) {
        return {
          status: "match",
          note: `Exceeds requested level (${summary}).`,
        };
      }
      return {
        status: "match",
        note: `Meets requirement (${summary}).`,
      };
    }

    if (degreeSatisfied && reqFields.length > 0) {
      bestPartial = bestPartial ?? `Degree level met (${summary}), but field differs from '${req.value}'.`;
    } else if (fieldSatisfied && reqDegree !== null) {
      bestPartial = bestPartial ?? `Related field (${summary}), below requested ${reqDegree.label} level.`;
    }
  }

  if (bestPartial) return { status: "partial", note: bestPartial };
  return {
    status: "missing",
    note: `No matching qualification found for '${req.value}'.`,
  };
}

function evaluateExperience(
  req: MatchRequirement,
  candidate: SafeCandidate,
  totalYears: number,
): { status: MatchStatus; note: string } {
  const reqTokens = tokenize(req.value).filter((t) => !/^\d+$/.test(t));
  const expText = normalizeText(
    [
      ...candidate.experience.map((e) => `${e.title} ${e.description ?? ""}`),
      ...candidate.projects.map((p) => `${p.name} ${p.description ?? ""}`),
    ].join(" "),
  );

  const yearsFromRoleMatch =
    reqTokens.length > 0
      ? round2(
          candidate.experience.reduce((sum, role) => {
            const roleText = normalizeText(`${role.title} ${role.description ?? ""}`);
            const hasToken = reqTokens.some((token) => containsPhrase(roleText, token));
            return hasToken && Number.isFinite(role.years) && role.years > 0 ? sum + role.years : sum;
          }, 0),
        )
      : totalYears;

  const textMatchedCount = reqTokens.filter((token) => containsPhrase(expText, token)).length;
  const textCoverage = reqTokens.length === 0 ? 1 : textMatchedCount / reqTokens.length;
  const relevantYears = reqTokens.length > 0 && yearsFromRoleMatch > 0 ? yearsFromRoleMatch : totalYears;
  const minYears = req.min_years;

  if (minYears !== null && minYears > 0) {
    const yearsMet = totalYears >= minYears;
    const yearsClose = totalYears >= minYears * MATCH_CONFIG.partialExperienceRatio;

    if (yearsMet && (reqTokens.length === 0 || textCoverage >= 0.5)) {
      const overNote = totalYears > minYears * 1.5 ? " (exceeds minimum)" : "";
      return {
        status: "match",
        note: `${formatYears(totalYears)} total experience meets ${formatYears(minYears)} required${overNote}.`,
      };
    }

    if (yearsMet && textCoverage > 0) {
      return {
        status: "partial",
        note: `${formatYears(totalYears)} meets years, with partial domain overlap for '${req.value}'.`,
      };
    }

    if (yearsMet && reqTokens.length > 0 && textCoverage === 0) {
      return {
        status: "partial",
        note: `${formatYears(totalYears)} meets years, but no direct experience found for '${req.value}'.`,
      };
    }

    if (yearsClose || relevantYears > 0) {
      if (yearsClose) {
        return {
          status: "partial",
          note: `${formatYears(totalYears)} experience vs ${formatYears(minYears)} requested.`,
        };
      }
      if (textCoverage >= 0.5) {
        return {
          status: "partial",
          note: `Relevant experience found, but ${formatYears(totalYears)} is below ${formatYears(minYears)} requested.`,
        };
      }
    }

    return {
      status: "missing",
      note:
        totalYears === 0
          ? `No work experience recorded (${formatYears(minYears)} requested).`
          : `${formatYears(totalYears)} experience is below ${formatYears(minYears)} requested.`,
    };
  }

  // No minimum years specified: rely on role/description relevance.
  if (candidate.experience.length === 0 && candidate.projects.length === 0) {
    return { status: "missing", note: "No work experience recorded on the profile." };
  }

  if (reqTokens.length === 0) {
    return totalYears > 0
      ? { status: "match", note: `${formatYears(totalYears)} recorded work experience.` }
      : { status: "partial", note: "Experience listed without recorded years." };
  }

  if (textCoverage >= 0.6) {
    return {
      status: "match",
      note: `Relevant experience found for '${req.value}'.`,
    };
  }
  if (textCoverage > 0) {
    return {
      status: "partial",
      note: `Partial experience overlap found for '${req.value}'.`,
    };
  }
  return {
    status: "missing",
    note: `No experience matching '${req.value}' found.`,
  };
}

function evaluateCertification(
  req: MatchRequirement,
  candidate: SafeCandidate,
): { status: MatchStatus; note: string } {
  if (candidate.certifications.length === 0) {
    return {
      status: "missing",
      note: `No certifications listed ('${req.value}' requested).`,
    };
  }

  const reqNorm = normalizeText(req.value);
  const reqCompact = compactKey(req.value);
  const reqTokens = tokenize(req.value);
  let partialMatch: string | null = null;

  for (const cert of candidate.certifications) {
    const certName = cert.name.trim();
    const certNorm = normalizeText(certName);
    const certIssuer = normalizeText(cert.issuer ?? "");
    const combined = normalizeText(`${certName} ${cert.issuer ?? ""}`);

    if (
      certNorm === reqNorm ||
      compactKey(certName) === reqCompact ||
      containsPhrase(combined, reqNorm) ||
      (reqTokens.length === 1 &&
        reqTokens[0] !== undefined &&
        reqTokens[0].length >= 2 &&
        containsPhrase(combined, reqTokens[0]))
    ) {
      return {
        status: "match",
        note: `Holds '${certName}'${cert.issuer ? ` (${cert.issuer})` : ""}.`,
      };
    }

    if (!partialMatch) {
      const overlap = reqTokens.filter(
        (token) => containsPhrase(certNorm, token) || containsPhrase(certIssuer, token),
      );
      if (overlap.length > 0) {
        partialMatch = `Related credential '${certName}' listed, not exact '${req.value}'.`;
      }
    }
  }

  if (partialMatch) return { status: "partial", note: partialMatch };
  return {
    status: "missing",
    note: `Required credential '${req.value}' not found in certifications.`,
  };
}

function evaluateOther(
  req: MatchRequirement,
  candidate: SafeCandidate,
): { status: MatchStatus; note: string } {
  const reqTokens = tokenize(req.value);
  if (reqTokens.length === 0) {
    return { status: "partial", note: `Review '${req.value}' manually during screening.` };
  }

  // Strictly excludes protected fields and location.
  const corpus = normalizeText(
    [
      candidate.headline,
      candidate.summary,
      ...candidate.skills,
      ...candidate.education.map((e) => `${e.degree ?? ""} ${e.field ?? ""}`),
      ...candidate.experience.map((e) => `${e.title} ${e.description ?? ""}`),
      ...candidate.certifications.map((c) => `${c.name} ${c.issuer ?? ""}`),
      ...candidate.projects.map((p) => `${p.name} ${p.description ?? ""}`),
    ].join(" "),
  );

  if (!corpus) {
    return { status: "missing", note: `Not evidenced on the profile ('${req.value}').` };
  }

  const matched = reqTokens.filter((token) => containsPhrase(corpus, token));
  const ratio = matched.length / reqTokens.length;

  if (ratio >= MATCH_CONFIG.otherMatchThreshold) {
    return {
      status: "match",
      note: `Supported by profile details (${matched.length}/${reqTokens.length} key terms).`,
    };
  }
  if (ratio >= MATCH_CONFIG.otherPartialThreshold) {
    return {
      status: "partial",
      note: `Partially supported by profile details (${matched.length}/${reqTokens.length} key terms).`,
    };
  }
  return {
    status: "missing",
    note: `No clear evidence found for '${req.value}'.`,
  };
}

function scoreBand(score: number, hasRequirements: boolean): MatchBand {
  if (!hasRequirements) return "unscored";
  if (score >= MATCH_CONFIG.bands.strongMin) return "strong";
  if (score >= MATCH_CONFIG.bands.goodMin) return "good";
  return "limited";
}

/**
 * Compute a deterministic, explainable match score for a candidate-job pair.
 * Never reads protected personal attributes.
 */
export function computeMatch(
  rawCandidate: MatchCandidate,
  requirements: readonly MatchRequirement[],
  taxonomy: readonly SkillSynonymEntry[] = [],
): MatchResult {
  if (requirements.length === 0) {
    return {
      score: 0,
      band: "unscored",
      essentials_met: true,
      essentials_total: 0,
      essentials_matched: 0,
      preferred_total: 0,
      preferred_matched: 0,
      breakdown: [],
      categories: [],
    };
  }

  const candidate = projectCandidate(rawCandidate);
  const lookup = buildSynonymLookup(taxonomy);
  const totalYears = effectiveYears(candidate);

  // Deterministic ordering before evaluation so input order never changes results.
  const ordered = [...requirements].sort((a, b) => {
    if (a.type !== b.type) return a.type === "essential" ? -1 : 1;
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    const labelCompare = a.value.localeCompare(b.value);
    if (labelCompare !== 0) return labelCompare;
    return a.id.localeCompare(b.id);
  });

  // Group requirements by category to distribute category weights cleanly.
  const byCategory = new Map<RequirementCategory, MatchRequirement[]>();
  for (const req of ordered) {
    const group = byCategory.get(req.category) ?? [];
    group.push(req);
    byCategory.set(req.category, group);
  }

  const activeWeightSum = REQUIREMENT_CATEGORIES.reduce(
    (sum, category) => sum + (byCategory.has(category) ? MATCH_CONFIG.weights[category] : 0),
    0,
  );

  const breakdown: MatchBreakdownItem[] = [];
  const categories: CategoryScoreSummary[] = [];
  let totalScore = 0;
  let essentialsTotal = 0;
  let essentialsMatched = 0;
  let preferredTotal = 0;
  let preferredMatched = 0;

  for (const category of REQUIREMENT_CATEGORIES) {
    const group = byCategory.get(category);
    if (!group || group.length === 0) continue;

    const configuredWeight = MATCH_CONFIG.weights[category];
    const effectiveWeight = activeWeightSum > 0 ? configuredWeight / activeWeightSum : 0;
    const categoryMaxPoints = effectiveWeight * 100;
    const multiplierSum = group.reduce(
      (sum, req) => sum + MATCH_CONFIG.typeMultipliers[req.type],
      0,
    );

    let categoryEarned = 0;

    for (const req of group) {
      const outcome =
        req.category === "skill"
          ? evaluateSkill(req, candidate, lookup, totalYears)
          : req.category === "education"
            ? evaluateEducation(req, candidate)
            : req.category === "experience"
              ? evaluateExperience(req, candidate, totalYears)
              : req.category === "certification"
                ? evaluateCertification(req, candidate)
                : evaluateOther(req, candidate);

      const reqMaxPoints =
        multiplierSum > 0
          ? categoryMaxPoints * (MATCH_CONFIG.typeMultipliers[req.type] / multiplierSum)
          : 0;
      const reqPoints = reqMaxPoints * MATCH_CONFIG.statusCredit[outcome.status];

      categoryEarned += reqPoints;
      totalScore += reqPoints;

      if (req.type === "essential") {
        essentialsTotal += 1;
        if (outcome.status === "match") essentialsMatched += 1;
      } else {
        preferredTotal += 1;
        if (outcome.status === "match") preferredMatched += 1;
      }

      breakdown.push({
        requirement_id: req.id,
        label: req.value.trim(),
        type: req.type,
        category: req.category,
        status: outcome.status,
        points: round2(reqPoints),
        max_points: round2(reqMaxPoints),
        note: outcome.note,
      });
    }

    categories.push({
      category,
      configured_weight: configuredWeight,
      effective_weight: round2(effectiveWeight),
      earned_points: round2(categoryEarned),
      max_points: round2(categoryMaxPoints),
      percentage: categoryMaxPoints > 0 ? Math.round((categoryEarned / categoryMaxPoints) * 100) : 0,
      requirement_count: group.length,
    });
  }

  const boundedScore = Math.max(0, Math.min(100, round2(totalScore)));
  // Essentials met is computed independently of the numeric score.
  const essentialsMet = essentialsMatched === essentialsTotal;

  return {
    score: boundedScore,
    band: scoreBand(boundedScore, true),
    essentials_met: essentialsMet,
    essentials_total: essentialsTotal,
    essentials_matched: essentialsMatched,
    preferred_total: preferredTotal,
    preferred_matched: preferredMatched,
    breakdown,
    categories,
  };
}
