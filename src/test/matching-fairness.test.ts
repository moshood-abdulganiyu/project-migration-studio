import { describe, expect, it } from "vitest";
import { computeMatch, type MatchCandidate, type MatchRequirement } from "@/lib/matching";

const TAXONOMY = [
  { name: "TypeScript", synonyms: ["TS"] },
  { name: "React", synonyms: ["React.js", "ReactJS"] },
  { name: "PostgreSQL", synonyms: ["Postgres"] },
  { name: "Financial Modeling", synonyms: ["Financial Modelling"] },
  { name: "Excel", synonyms: ["Microsoft Excel", "MS Excel"] },
];

describe("Phase 7 matching fairness & relative ranking calibration", () => {
  it("never alters score when protected personal attributes are present on the input object", () => {
    const requirements: MatchRequirement[] = [
      { id: "r1", type: "essential", category: "skill", value: "TypeScript", min_years: null },
      { id: "r2", type: "essential", category: "skill", value: "React", min_years: null },
      { id: "r3", type: "preferred", category: "education", value: "B.Sc Computer Science", min_years: null },
      { id: "r4", type: "essential", category: "experience", value: "Frontend engineering", min_years: 3 },
    ];

    const base: MatchCandidate = {
      skills: ["TS", "ReactJS", "CSS"],
      education: [{ degree: "B.Sc", field: "Computer Science" }],
      experience: [{ title: "Frontend Engineer", description: "Built React apps", years: 4 }],
      certifications: [],
      projects: [],
      years_experience: 4,
    };

    const withProtected = {
      ...base,
      full_name: "Ada Obi",
      email: "ada@example.com",
      gender: "female",
      age: 26,
      religion: "Christian",
      marital_status: "single",
      state_of_origin: "Enugu",
      location: "Lagos",
      photo_url: "https://example.com/photo.jpg",
    } as MatchCandidate;

    const cleanResult = computeMatch(base, requirements, TAXONOMY);
    const noisyResult = computeMatch(withProtected, requirements, TAXONOMY);

    expect(noisyResult).toEqual(cleanResult);
  });

  it("ranks stronger, partial, and weaker candidates consistently across diverse roles", () => {
    const financeReqs: MatchRequirement[] = [
      { id: "f1", type: "essential", category: "skill", value: "Financial Modeling", min_years: null },
      { id: "f2", type: "essential", category: "skill", value: "Excel", min_years: null },
      { id: "f3", type: "essential", category: "certification", value: "ICAN", min_years: null },
      { id: "f4", type: "preferred", category: "education", value: "B.Sc Accounting", min_years: null },
      { id: "f5", type: "essential", category: "experience", value: "Financial analysis", min_years: 3 },
    ];

    const strong: MatchCandidate = {
      skills: ["Financial Modelling", "MS Excel"],
      education: [{ degree: "B.Sc", field: "Accounting" }],
      experience: [{ title: "Financial Analyst", description: "Financial analysis and budgeting", years: 5 }],
      certifications: [{ name: "ICAN", issuer: "Institute of Chartered Accountants of Nigeria" }],
      projects: [],
      years_experience: 5,
    };

    const highScoreMissingCert: MatchCandidate = {
      ...strong,
      certifications: [],
    };

    const partial: MatchCandidate = {
      skills: ["MS Excel"],
      education: [{ degree: "B.Sc", field: "Economics" }],
      experience: [{ title: "Junior Analyst", description: "Reporting", years: 2 }],
      certifications: [],
      projects: [],
      years_experience: 2,
    };

    const weak: MatchCandidate = {
      skills: ["Customer Support"],
      education: [{ degree: "SSCE", field: "General" }],
      experience: [{ title: "Cashier", description: "Point of sale", years: 1 }],
      certifications: [],
      projects: [],
      years_experience: 1,
    };

    const s = computeMatch(strong, financeReqs, TAXONOMY);
    const m = computeMatch(highScoreMissingCert, financeReqs, TAXONOMY);
    const p = computeMatch(partial, financeReqs, TAXONOMY);
    const w = computeMatch(weak, financeReqs, TAXONOMY);

    expect(s.essentials_met).toBe(true);
    expect(m.essentials_met).toBe(false);
    expect(m.score).toBeGreaterThanOrEqual(75);
    expect(s.score).toBeGreaterThan(m.score);
    expect(m.score).toBeGreaterThan(p.score);
    expect(p.score).toBeGreaterThan(w.score);
  });

  it("ranks backend candidates consistently with PostgreSQL synonym matching", () => {
    const reqs: MatchRequirement[] = [
      { id: "b1", type: "essential", category: "skill", value: "PostgreSQL", min_years: 2 },
      { id: "b2", type: "essential", category: "skill", value: "TypeScript", min_years: null },
      { id: "b3", type: "preferred", category: "other", value: "API security testing", min_years: null },
    ];

    const strong = computeMatch(
      {
        skills: ["Postgres", "TS"],
        education: [],
        experience: [{ title: "Backend Engineer", description: "API security testing and SQL", years: 4 }],
        certifications: [],
        projects: [],
        years_experience: 4,
      },
      reqs,
      TAXONOMY,
    );

    const mid = computeMatch(
      {
        skills: ["Postgres"],
        education: [],
        experience: [{ title: "Backend Developer", description: "Built internal tools", years: 2 }],
        certifications: [],
        projects: [],
        years_experience: 2,
      },
      reqs,
      TAXONOMY,
    );

    const low = computeMatch(
      {
        skills: [],
        education: [],
        experience: [],
        certifications: [],
        projects: [],
        years_experience: 0,
      },
      reqs,
      TAXONOMY,
    );

    expect(strong.score).toBeGreaterThan(mid.score);
    expect(mid.score).toBeGreaterThan(low.score);
    expect(low.score).toBe(0);
    expect(low.essentials_met).toBe(false);
  });
});
