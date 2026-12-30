import { describe, expect, it } from "vitest";
import {
  MATCH_CONFIG,
  computeMatch,
  type MatchCandidate,
  type MatchRequirement,
  type SkillSynonymEntry,
} from "@/lib/matching";

const TAXONOMY: SkillSynonymEntry[] = [
  { name: "Excel", synonyms: ["MS Excel", "Microsoft Excel", "Spreadsheets"] },
  { name: "React", synonyms: ["React.js", "ReactJS"] },
  { name: "PostgreSQL", synonyms: ["Postgres", "PSQL"] },
  { name: "Python", synonyms: ["Python 3", "py"] },
  { name: "Financial Modeling", synonyms: ["Financial Modelling"] },
];

const STRONG_CANDIDATE: MatchCandidate = {
  headline: "Senior Financial Analyst",
  summary: "Experienced in corporate valuation, budgeting, stakeholder reporting and audit compliance.",
  skills: ["Excel", "Financial Modeling", "PostgreSQL", "Python"],
  education: [{ degree: "BSc", field: "Finance", institution: "University of Lagos" }],
  experience: [
    {
      title: "Financial Analyst",
      description: "Built valuation and financial modeling workbooks for corporate finance teams.",
      years: 4,
    },
    {
      title: "Junior Analyst",
      description: "Reporting and stakeholder presentations.",
      years: 2,
    },
  ],
  certifications: [{ name: "ICAN", issuer: "Institute of Chartered Accountants of Nigeria" }],
  projects: [{ name: "Budget Tracker", description: "Automated monthly variance reporting." }],
  years_experience: 6,
};

const EMPTY_CANDIDATE: MatchCandidate = {
  skills: [],
  education: [],
  experience: [],
  certifications: [],
  projects: [],
  years_experience: 0,
};

describe("Phase 4 deterministic matching engine", () => {
  it("keeps scoring weights summing to 100% with essential weighted 2x preferred", () => {
    const sum = Object.values(MATCH_CONFIG.weights).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(MATCH_CONFIG.typeMultipliers.essential).toBe(
      2 * MATCH_CONFIG.typeMultipliers.preferred,
    );
  });

  it("scores a strong match highly with essentials_met = true", () => {
    const requirements: MatchRequirement[] = [
      { id: "r1", type: "essential", category: "skill", value: "Excel", min_years: null },
      { id: "r2", type: "essential", category: "skill", value: "Financial Modeling", min_years: null },
      { id: "r3", type: "essential", category: "education", value: "BSc Finance", min_years: null },
      { id: "r4", type: "essential", category: "experience", value: "Financial analysis", min_years: 3 },
      { id: "r5", type: "essential", category: "certification", value: "ICAN", min_years: null },
      { id: "r6", type: "preferred", category: "other", value: "Stakeholder reporting", min_years: null },
    ];

    const result = computeMatch(STRONG_CANDIDATE, requirements, TAXONOMY);

    expect(result.score).toBe(100);
    expect(result.band).toBe("strong");
    expect(result.essentials_met).toBe(true);
    expect(result.essentials_matched).toBe(5);
    expect(result.essentials_total).toBe(5);
    expect(result.breakdown.every((item) => item.status === "match")).toBe(true);
  });

  it("flags essentials_met = false when a mandatory licence is missing despite a high score", () => {
    const candidateWithoutLicence: MatchCandidate = {
      ...STRONG_CANDIDATE,
      certifications: [],
    };
    const requirements: MatchRequirement[] = [
      { id: "r1", type: "essential", category: "skill", value: "Excel", min_years: null },
      { id: "r2", type: "essential", category: "skill", value: "Financial Modeling", min_years: null },
      { id: "r3", type: "essential", category: "education", value: "BSc Finance", min_years: null },
      { id: "r4", type: "essential", category: "experience", value: "Financial analysis", min_years: 3 },
      { id: "r5", type: "essential", category: "certification", value: "ICAN", min_years: null },
      { id: "r6", type: "preferred", category: "other", value: "Stakeholder reporting", min_years: null },
    ];

    const result = computeMatch(candidateWithoutLicence, requirements, TAXONOMY);

    expect(result.score).toBeGreaterThanOrEqual(85);
    expect(result.band).toBe("strong");
    expect(result.essentials_met).toBe(false);
    expect(result.breakdown.find((item) => item.requirement_id === "r5")?.status).toBe("missing");
  });

  it("normalises skills through skill_synonyms in both directions", () => {
    const candidate: MatchCandidate = {
      ...EMPTY_CANDIDATE,
      skills: ["MS Excel", "React.js", "Postgres"],
    };
    const requirements: MatchRequirement[] = [
      { id: "s1", type: "essential", category: "skill", value: "Excel", min_years: null },
      { id: "s2", type: "essential", category: "skill", value: "React", min_years: null },
      { id: "s3", type: "preferred", category: "skill", value: "PostgreSQL", min_years: null },
    ];

    const result = computeMatch(candidate, requirements, TAXONOMY);

    expect(result.score).toBe(100);
    expect(result.essentials_met).toBe(true);
    expect(result.breakdown.every((item) => item.note.toLowerCase().includes("synonym"))).toBe(
      true,
    );
  });

  it("returns 0 and essentials_met = false for an empty profile when essentials exist", () => {
    const requirements: MatchRequirement[] = [
      { id: "r1", type: "essential", category: "skill", value: "Python", min_years: null },
      { id: "r2", type: "preferred", category: "education", value: "BSc Computer Science", min_years: null },
    ];

    const result = computeMatch(EMPTY_CANDIDATE, requirements, TAXONOMY);

    expect(result.score).toBe(0);
    expect(result.band).toBe("limited");
    expect(result.essentials_met).toBe(false);
    expect(result.breakdown.every((item) => item.status === "missing")).toBe(true);
  });

  it("never penalises over-qualified candidates", () => {
    const overQualified: MatchCandidate = {
      ...EMPTY_CANDIDATE,
      skills: ["Python", "PostgreSQL"],
      education: [{ degree: "PhD", field: "Computer Science", institution: "University of Ibadan" }],
      experience: [{ title: "Principal Engineer", description: "Backend architecture in Python", years: 14 }],
      certifications: [{ name: "AWS Solutions Architect", issuer: "Amazon" }],
      years_experience: 14,
    };
    const requirements: MatchRequirement[] = [
      { id: "r1", type: "essential", category: "skill", value: "Python", min_years: 2 },
      { id: "r2", type: "essential", category: "education", value: "OND Computer Science", min_years: null },
      { id: "r3", type: "essential", category: "experience", value: "Backend engineer", min_years: 2 },
      { id: "r4", type: "preferred", category: "certification", value: "AWS", min_years: null },
    ];

    const result = computeMatch(overQualified, requirements, TAXONOMY);

    expect(result.score).toBe(100);
    expect(result.essentials_met).toBe(true);
    expect(
      result.breakdown.find((item) => item.requirement_id === "r2")?.note.toLowerCase(),
    ).toContain("exceeds");
  });

  it("weights essential requirements at exactly 2x preferred within the same category", () => {
    const onlyEssentialMet: MatchCandidate = { ...EMPTY_CANDIDATE, skills: ["Excel"] };
    const onlyPreferredMet: MatchCandidate = { ...EMPTY_CANDIDATE, skills: ["Python"] };
    const requirements: MatchRequirement[] = [
      { id: "e1", type: "essential", category: "skill", value: "Excel", min_years: null },
      { id: "p1", type: "preferred", category: "skill", value: "Python", min_years: null },
    ];

    const essentialResult = computeMatch(onlyEssentialMet, requirements, TAXONOMY);
    const preferredResult = computeMatch(onlyPreferredMet, requirements, TAXONOMY);

    expect(essentialResult.score).toBeCloseTo(66.67, 2);
    expect(preferredResult.score).toBeCloseTo(33.33, 2);
    expect(essentialResult.essentials_met).toBe(true);
    expect(preferredResult.essentials_met).toBe(false);
  });

  it("enforces the fairness invariant by ignoring protected personal attributes", () => {
    const requirements: MatchRequirement[] = [
      { id: "r1", type: "essential", category: "skill", value: "Excel", min_years: null },
      { id: "r2", type: "essential", category: "education", value: "BSc Finance", min_years: null },
      { id: "r3", type: "preferred", category: "other", value: "Budgeting", min_years: null },
    ];

    const personA = {
      ...STRONG_CANDIDATE,
      full_name: "Ada Okon",
      email: "ada@example.com",
      gender: "female",
      age: 26,
      photo: "https://example.com/ada.jpg",
      religion: "Christianity",
      marital_status: "single",
      state_of_origin: "Akwa Ibom",
      location: "Lagos",
    } as unknown as MatchCandidate;

    const personB = {
      ...STRONG_CANDIDATE,
      full_name: "Musa Ibrahim",
      email: "musa@example.com",
      gender: "male",
      age: 54,
      photo: null,
      religion: "Islam",
      marital_status: "married",
      state_of_origin: "Kano",
      location: "Abuja",
    } as unknown as MatchCandidate;

    expect(computeMatch(personA, requirements, TAXONOMY)).toEqual(
      computeMatch(personB, requirements, TAXONOMY),
    );
  });

  it("is deterministic regardless of requirement input order", () => {
    const reqA: MatchRequirement[] = [
      { id: "1", type: "essential", category: "skill", value: "Excel", min_years: null },
      { id: "2", type: "preferred", category: "skill", value: "React", min_years: null },
      { id: "3", type: "essential", category: "education", value: "BSc Finance", min_years: null },
    ];
    const reqB = [...reqA].reverse();

    expect(computeMatch(STRONG_CANDIDATE, reqA, TAXONOMY)).toEqual(
      computeMatch(STRONG_CANDIDATE, reqB, TAXONOMY),
    );
  });

  it("awards partial credit when skill matches but experience years are short", () => {
    const candidate: MatchCandidate = {
      ...EMPTY_CANDIDATE,
      skills: ["React"],
      experience: [{ title: "Frontend Developer", description: "UI work", years: 1.5 }],
      years_experience: 1.5,
    };
    const requirements: MatchRequirement[] = [
      { id: "r1", type: "essential", category: "skill", value: "React", min_years: 3 },
    ];

    const result = computeMatch(candidate, requirements, TAXONOMY);

    expect(result.score).toBe(50);
    expect(result.essentials_met).toBe(false);
    expect(result.breakdown[0]?.status).toBe("partial");
  });

  it("awards partial credit when degree meets level but field differs", () => {
    const candidate: MatchCandidate = {
      ...EMPTY_CANDIDATE,
      education: [{ degree: "BSc", field: "Mechanical Engineering", institution: "UNILAG" }],
    };
    const requirements: MatchRequirement[] = [
      { id: "r1", type: "essential", category: "education", value: "BSc Accounting", min_years: null },
    ];

    const result = computeMatch(candidate, requirements, TAXONOMY);

    expect(result.score).toBe(50);
    expect(result.essentials_met).toBe(false);
    expect(result.breakdown[0]?.status).toBe("partial");
  });

  it("handles jobs with zero requirements gracefully", () => {
    const result = computeMatch(STRONG_CANDIDATE, [], TAXONOMY);

    expect(result.score).toBe(0);
    expect(result.band).toBe("unscored");
    expect(result.essentials_met).toBe(true);
    expect(result.breakdown).toEqual([]);
    expect(result.categories).toEqual([]);
  });

  it("matches certification acronyms and keeps breakdown JSONB schema complete", () => {
    const requirements: MatchRequirement[] = [
      { id: "c1", type: "essential", category: "certification", value: "ICAN", min_years: null },
    ];

    const result = computeMatch(STRONG_CANDIDATE, requirements, TAXONOMY);
    const item = result.breakdown[0];

    expect(result.score).toBe(100);
    expect(item).toBeDefined();
    expect(item).toMatchObject({
      requirement_id: "c1",
      label: "ICAN",
      type: "essential",
      category: "certification",
      status: "match",
      points: 100,
    });
    expect(typeof item?.note).toBe("string");
    expect(item?.note.length).toBeGreaterThan(0);
  });

  it("always keeps score bounded within 0..100 with no NaN values", () => {
    const trickyCandidate: MatchCandidate = {
      ...EMPTY_CANDIDATE,
      years_experience: Number.NaN,
      experience: [{ title: "Intern", description: null, years: -5 }],
    };
    const requirements: MatchRequirement[] = [
      { id: "x1", type: "essential", category: "experience", value: "Analyst", min_years: 2 },
    ];

    const result = computeMatch(trickyCandidate, requirements, TAXONOMY);

    expect(Number.isFinite(result.score)).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
  });
});
