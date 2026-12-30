import { describe, expect, it } from "vitest";
import { bytesToBase64, extractTextFromPdfBytes, parseCvTextToProfile } from "@/lib/cv-parser";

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
