import { describe, expect, it } from "vitest";
import {
  DOCX_MIME,
  MAX_CV_BYTES,
  PDF_MIME,
  profileSchema,
  validateCompanyStatus,
  validateCvMeta,
  validateCvSignature,
  vacancySchema,
} from "@/lib/phase-two";
import { createCvOutputSchema } from "@/lib/profile-ai.server";

describe("Phase 2 input validation", () => {
  it("accepts only correctly named, typed CVs within the upload limit", () => {
    expect(() =>
      validateCvMeta({ name: "profile.pdf", size: MAX_CV_BYTES, type: PDF_MIME }),
    ).not.toThrow();
    expect(() =>
      validateCvMeta({
        name: "profile.docx",
        size: 1024,
        type: DOCX_MIME,
      }),
    ).not.toThrow();

    expect(() =>
      validateCvMeta({
        name: "profile.pdf",
        size: MAX_CV_BYTES + 1,
        type: PDF_MIME,
      }),
    ).toThrow(/up to 5 MB/);
    expect(() => validateCvMeta({ name: "profile.pdf", size: 10, type: DOCX_MIME })).toThrow(
      /Only PDF and DOCX/,
    );
  });

  it("checks file signatures instead of trusting the browser MIME type", () => {
    expect(() => validateCvSignature(new TextEncoder().encode("%PDF-1.7"), PDF_MIME)).not.toThrow();
    expect(() => validateCvSignature(new Uint8Array([0x50, 0x4b, 3, 4]), DOCX_MIME)).not.toThrow();
    expect(() => validateCvSignature(new TextEncoder().encode("not a PDF"), PDF_MIME)).toThrow(
      /contents do not match/,
    );
  });

  it("rejects impossible dates in extracted profile data", () => {
    const result = profileSchema.safeParse({
      headline: "",
      summary: "",
      location: "",
      education: [],
      experience: [
        {
          title: "Designer",
          company: null,
          start_date: "2025-02-31",
          end_date: null,
          description: null,
          years: 1,
        },
      ],
      skills: [],
      certifications: [],
      projects: [],
    });

    expect(result.success).toBe(false);
  });

  it("omits constraints unsupported by strict structured output", () => {
    const outputSchema = createCvOutputSchema();
    const unsupportedKeywords = [
      "$schema",
      "exclusiveMaximum",
      "exclusiveMinimum",
      "format",
      "maximum",
      "maxItems",
      "maxLength",
      "minimum",
      "minItems",
      "minLength",
      "multipleOf",
      "pattern",
      "uniqueItems",
    ];

    for (const keyword of unsupportedKeywords) {
      expect(JSON.stringify(outputSchema)).not.toContain(`"${keyword}"`);
    }
    expect(outputSchema).toMatchObject({
      type: "object",
      properties: {
        education: { type: "array" },
        experience: { type: "array" },
        skills: { type: "array" },
      },
    });
  });

  it("keeps salary ranges ordered and requirements structured", () => {
    const vacancy = {
      title: "Finance Analyst",
      department: "Finance",
      location: "Lagos",
      work_type: "Hybrid",
      employment_type: "Full-time",
      salary_min: 400000,
      salary_max: 700000,
      description: "Support planning and reporting.",
      closing_date: null,
      status: "draft",
      requirements: [
        {
          type: "essential",
          category: "skill",
          value: "Financial modelling",
          min_years: null,
        },
        {
          type: "preferred",
          category: "experience",
          value: "Investment analysis",
          min_years: 2,
        },
      ],
    };

    expect(vacancySchema.safeParse(vacancy).success).toBe(true);
    expect(vacancySchema.safeParse({ ...vacancy, salary_min: 800000 }).success).toBe(false);
  });

  it("restricts unverified companies to draft vacancies", () => {
    expect(() => validateCompanyStatus(false, "draft")).not.toThrow();
    expect(() => validateCompanyStatus(false, "published")).toThrow(/drafts only/);
    expect(() => validateCompanyStatus(true, "published")).not.toThrow();
  });
});
