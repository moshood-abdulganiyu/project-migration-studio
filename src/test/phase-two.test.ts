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
});
