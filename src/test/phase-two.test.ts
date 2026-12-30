import { describe, it, expect } from "vitest";
import {
  vacancySchema,
  validateCompanyStatus,
  validateCvMeta,
  validateCvSignature,
  PDF_MIME,
  DOCX_MIME,
  MAX_CV_BYTES,
  profileSchema,
  emptyProfile,
  normalizeAndDedupeSkills,
  resolveCanonicalSkill,
  normalizeExtractedProfile,
  normalizeLooseDate,
  computeExperienceYears,
  readCustomSkills,
  companyProfileSchema,
  formatZodIssue,
} from "@/lib/phase-two";
import { readDocx } from "@/lib/phase-two.server";
import { zipSync, strToU8 } from "fflate";
describe("Phase 2 rules", () => {
  it("accepts PDFs and DOCX up to 5 MB", () => {
    expect(() =>
      validateCvMeta({ name: "cv.pdf", type: PDF_MIME, size: MAX_CV_BYTES }),
    ).not.toThrow();
    expect(() => validateCvMeta({ name: "cv.docx", type: DOCX_MIME, size: 1024 })).not.toThrow();
  });
  it("rejects empty and oversized CVs", () => {
    for (const size of [0, MAX_CV_BYTES + 1])
      expect(() => validateCvMeta({ name: "cv.pdf", type: PDF_MIME, size })).toThrow();
  });
  it("rejects mismatched extension and type", () => {
    expect(() => validateCvMeta({ name: "cv.exe", type: PDF_MIME, size: 100 })).toThrow();
  });
  it("checks the file signature", () => {
    expect(() => validateCvSignature(strToU8("%PDF-1.7"), PDF_MIME)).not.toThrow();
    expect(() => validateCvSignature(strToU8("not a pdf"), PDF_MIME)).toThrow();
  });
  it("rejects renamed zip files without a DOCX document", () => {
    expect(() => readDocx(zipSync({ "hello.txt": strToU8("hello") }))).toThrow();
  });
  it("reads real DOCX document text", () => {
    expect(
      readDocx(
        zipSync({
          "[Content_Types].xml": strToU8("<Types/>"),
          "word/document.xml": strToU8("<w:p><w:t>Engineer</w:t></w:p>"),
        }),
      ),
    ).toContain("Engineer");
  });
  it("only permits drafts for unverified companies", () => {
    expect(() => validateCompanyStatus(false, "draft")).not.toThrow();
    for (const status of ["published", "closed"] as const)
      expect(() => validateCompanyStatus(false, status)).toThrow();
  });
  it("permits all statuses for verified companies", () => {
    for (const status of ["draft", "published", "closed"] as const)
      expect(() => validateCompanyStatus(true, status)).not.toThrow();
  });
  it("keeps essential and preferred requirements structured", () => {
    const v = {
      title: "Engineer",
      department: "Engineering",
      location: "Lagos",
      work_type: "Hybrid",
      employment_type: "Full-time",
      salary_min: null,
      salary_max: null,
      description: "Build products",
      closing_date: null,
      status: "draft",
      requirements: [
        { type: "essential", category: "skill", value: "React", min_years: 2 },
        { type: "preferred", category: "certification", value: "AWS", min_years: null },
      ],
    };
    expect(vacancySchema.parse(v).requirements.map((r) => r.type)).toEqual([
      "essential",
      "preferred",
    ]);
    expect(vacancySchema.safeParse({ ...v, salary_min: 200, salary_max: 100 }).success).toBe(false);
  });
  it("validates extracted education and experience dates before saving", () => {
    expect(
      profileSchema.safeParse({
        ...emptyProfile(),
        education: [
          { institution: "School", degree: null, field: null, start_year: 2024, end_year: 2020 },
        ],
      }).success,
    ).toBe(false);
  });
  it("normalises synonyms and deduplicates extracted skills", () => {
    const taxonomy = [
      { id: "1", name: "Excel", synonyms: ["MS Excel", "Microsoft Excel"] },
      { id: "2", name: "React", synonyms: ["React.js"] },
    ];
    expect(resolveCanonicalSkill("  ms excel ", taxonomy)).toBe("Excel");
    expect(resolveCanonicalSkill("Unknown Tool", taxonomy)).toBeNull();
    expect(
      normalizeAndDedupeSkills(["MS Excel", "Excel", "react.js", "Custom Skill", "custom skill"], taxonomy),
    ).toEqual(["Excel", "React", "Custom Skill"]);
  });
  it("captures headline, summary, location, ongoing roles and loose dates in CV extraction", () => {
    const parsed = normalizeExtractedProfile(
      {
        headline: "  Senior Product Analyst ",
        summary: "Builds data products and financial dashboards.",
        location: "Lagos, Nigeria",
        education: [{ institution: "UNILAG", degree: "BSc", field: "Economics", start_year: "2015", end_year: 2019 }],
        experience: [
          {
            title: "Lead Analyst",
            company: "Kestrel Capital",
            start_date: "Jan 2022",
            end_date: "Present",
            description: "Leads analytics.",
            years: 0,
          },
          {
            title: "Analyst",
            company: "Meridian Ltd",
            start_date: "03/2020",
            end_date: "2021-12",
            description: "Reporting.",
            years: 0,
          },
        ],
        skills: ["Excel", "Power BI"],
        certifications: [{ name: "ICAN", issuer: "ICAN", year: "2021" }],
        projects: [{ name: "KPI Suite", description: "Executive reporting." }],
      },
      "2026-01-01",
    );

    expect(parsed.headline).toBe("Senior Product Analyst");
    expect(parsed.summary).toBe("Builds data products and financial dashboards.");
    expect(parsed.location).toBe("Lagos, Nigeria");
    expect(parsed.experience).toHaveLength(2);
    expect(parsed.experience[0]).toMatchObject({
      title: "Lead Analyst",
      start_date: "2022-01-01",
      end_date: null,
      is_current: true,
      years: 4,
    });
    expect(parsed.experience[1]).toMatchObject({
      start_date: "2020-03-01",
      end_date: "2021-12-01",
      is_current: false,
      years: 1.8,
    });
  });
  it("normalizes loose CV date formats safely", () => {
    expect(normalizeLooseDate("Present")).toEqual({ value: null, isCurrent: true });
    expect(normalizeLooseDate("2021")).toEqual({ value: "2021-01-01", isCurrent: false });
    expect(normalizeLooseDate("March 2023")).toEqual({ value: "2023-03-01", isCurrent: false });
    expect(normalizeLooseDate("not-a-date")).toEqual({ value: null, isCurrent: false });
    expect(computeExperienceYears("2022-01-01", null, true, "2025-01-01")).toBe(3);
  });
  it("allows current work experience without an end date and rejects invalid end dates", () => {
    const base = emptyProfile();
    expect(
      profileSchema.safeParse({
        ...base,
        experience: [
          {
            title: "Engineer",
            company: "SmartRecruit",
            start_date: "2024-01-01",
            end_date: null,
            is_current: true,
            description: null,
            years: 2,
          },
        ],
      }).success,
    ).toBe(true);

    const invalid = profileSchema.safeParse({
      ...base,
      experience: [
        {
          title: "Engineer",
          company: "SmartRecruit",
          start_date: "2024-06-01",
          end_date: "2023-01-01",
          is_current: false,
          description: null,
          years: 1,
        },
      ],
    });
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(formatZodIssue(invalid.error)).toContain("Work experience 1");
      expect(formatZodIssue(invalid.error)).toContain("End date must be on or after start date");
    }
  });
  it("reads custom skills safely and validates company profile URLs", () => {
    expect(readCustomSkills({ custom_skills: [" Power BI ", "power bi", 42, ""] })).toEqual([
      "Power BI",
    ]);
    expect(
      companyProfileSchema.safeParse({
        name: "Kestrel Capital",
        location: "Lagos",
        website: "kestrelcapital.ng",
        description: "Investment advisory firm.",
      }).success,
    ).toBe(true);
    expect(
      companyProfileSchema.safeParse({
        name: "Kestrel Capital",
        location: "Lagos",
        website: "not a url",
        description: "",
      }).success,
    ).toBe(false);
  });
  it("reads DOCX headers, line breaks and XML entities", () => {
    const text = readDocx(
      zipSync({
        "[Content_Types].xml": strToU8("<Types/>"),
        "word/header1.xml": strToU8("<w:p><w:t>Senior R&amp;D Lead</w:t></w:p>"),
        "word/document.xml": strToU8("<w:p><w:t>Summary</w:t><w:br/><w:t>Work&#32;History</w:t></w:p>"),
      }),
    );
    expect(text).toContain("Senior R&D Lead");
    expect(text).toContain("Summary");
    expect(text).toContain("Work History");
  });
});
