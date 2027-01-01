import { describe, expect, it } from "vitest";
import {
  bytesToBase64,
  extractTextFromDocBytes,
  extractTextFromPdfBytes,
  parseCvTextToProfile,
} from "@/lib/cv-parser";
import { DOC_MIME, validateCvMeta, validateCvSignature } from "@/lib/phase-two";

describe("parseCvTextToProfile", () => {
  it("extracts headline, summary, location, experience, education, skills, and certifications", () => {
    const sample = `
Adaeze Okafor
Senior Financial Analyst
Lagos, Nigeria | adaeze@example.com | +234 803 000 0000

Summary
Detail-oriented financial analyst with 5 years of experience in budgeting, valuation, and reporting.

Work Experience
Senior Financial Analyst | Kestrel Capital | Jan 2022 - Present
- Built three-statement financial models for mid-market clients.
Financial Analyst | Apex Holdings | 2019 - 2021
- Automated monthly variance reports in Excel.

Education
B.Sc in Accounting, University of Lagos, 2014 - 2018

Skills
Financial Modeling, Microsoft Excel, SQL, Power BI

Certifications
ICAN Chartered Accountant (2021)

Projects
Budget Automation: Reduced monthly close time by 35%
`;

    const result = parseCvTextToProfile(sample, ["Excel", "SQL", "Power BI", "React"]);
    expect(result.headline).toBe("Senior Financial Analyst");
    expect(result.location).toContain("Lagos");
    expect(result.summary).toContain("budgeting, valuation");
    expect(result.experience.length).toBe(2);
    expect(result.experience[0]?.is_current).toBe(true);
    expect(result.experience[0]?.end_date).toBeNull();
    expect(result.education.length).toBe(1);
    expect(result.education[0]?.degree).toMatch(/B\.?Sc/i);
    expect(result.skills).toContain("SQL");
    expect(result.skills).toContain("Power BI");
    expect(result.certifications.length).toBe(1);
    expect(result.projects.length).toBe(1);
  });
});

describe("extractTextFromPdfBytes", () => {
  it("extracts plain text from an uncompressed PDF stream", () => {
    const pdf = `%PDF-1.4
1 0 obj << /Length 55 >> stream
BT /F1 12 Tf (Senior Software Engineer Lagos) Tj ET
endstream endobj`;
    const bytes = new TextEncoder().encode(pdf);
    expect(extractTextFromPdfBytes(bytes)).toContain("Senior Software Engineer Lagos");
  });
});

describe("bytesToBase64", () => {
  it("encodes arbitrary bytes safely", () => {
    const bytes = new TextEncoder().encode("SmartRecruit");
    expect(bytesToBase64(bytes)).toBe(btoa("SmartRecruit"));
  });
});

describe("legacy Word .doc validation & extraction", () => {
  it("accepts valid .doc metadata and OLE2 magic bytes", () => {
    expect(() =>
      validateCvMeta({ name: "resume.doc", type: DOC_MIME, size: 4096 }),
    ).not.toThrow();
    const ole2Header = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(() => validateCvSignature(ole2Header, DOC_MIME)).not.toThrow();
    expect(() =>
      validateCvSignature(new TextEncoder().encode("fake-doc"), DOC_MIME),
    ).toThrow();
  });

  it("extracts readable text from binary .doc content", () => {
    const payload = new TextEncoder().encode(
      "Root Entry\0\0\0Senior Product Manager Lagos\0\0\0Built fintech products using SQL and Jira",
    );
    const extracted = extractTextFromDocBytes(payload);
    expect(extracted).toContain("Senior Product Manager Lagos");
    expect(extracted).toContain("SQL and Jira");
    expect(extracted).not.toContain("Root Entry");
  });

  it("extracts multi-page Adaeze Okonkwo CV sections accurately", () => {
    const adaeze = `
Adaeze Okonkwo
Business Analyst
Ikeja, Lagos, Nigeria | +234 800 000 0000 | adaeze.okonkwo@example.com | linkedin.com/in/adaeze-okonkwo-test
PROFESSIONAL SUMMARY
Analytical and detail-oriented Business Analyst with 5 years of experience in business analysis and systems analysis.
CORE SKILLS
Requirements: Requirements gathering, stakeholder interviews, workshops
Documentation: BRD, FRD, user stories, acceptance criteria
Data and tools: Excel, KPI definition, Power BI, Jira, Confluence, Visio
PROFESSIONAL EXPERIENCE
Business Analyst | Sample Fintech Limited, Lagos | March 2023 – Present
• Gathered and documented requirements with 25 stakeholders.
Junior Business Analyst | Example Digital Services Limited, Abuja | January 2021 – February 2023
• Analysed operational data in Excel.
KEY PROJECT
Customer Onboarding Redesign | Lead Business Analyst | 2024
• Turnaround time fell by 30% after launch.
EDUCATION
B.Sc. Computer Science | University of Lagos | 2019
CERTIFICATIONS AND TRAINING
Agile Foundations Training (fictional test entry), 2022
ADDITIONAL INFORMATION
NYSC: Completed, 2020
Languages: English, Igbo
`;
    const parsed = parseCvTextToProfile(adaeze, ["Excel", "Power BI", "Jira", "Confluence", "Visio"]);
    expect(parsed.headline).toBe("Business Analyst");
    expect(parsed.location).toContain("Lagos");
    expect(parsed.experience).toHaveLength(2);
    expect(parsed.experience[0]?.is_current).toBe(true);
    expect(parsed.experience[0]?.end_date).toBeNull();
    expect(parsed.experience[0]?.start_date).toBe("2023-03-01");
    expect(parsed.experience[1]?.start_date).toBe("2021-01-01");
    expect(parsed.experience[1]?.end_date).toBe("2023-02-01");
    expect(parsed.education).toHaveLength(1);
    expect(parsed.education[0]?.degree).toMatch(/B\.?Sc/i);
    expect(parsed.education[0]?.field).toBe("Computer Science");
    expect(parsed.education[0]?.end_year).toBe(2019);
    expect(parsed.skills).toEqual(expect.arrayContaining(["Excel", "Power BI", "Jira", "Confluence", "Visio"]));
    expect(parsed.certifications.length).toBeGreaterThanOrEqual(2); // Agile Foundations + NYSC
    expect(parsed.projects.length).toBeGreaterThanOrEqual(1);
  });
});
