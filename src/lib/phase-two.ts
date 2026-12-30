import { z } from "zod";

export const MAX_CV_BYTES = 5 * 1024 * 1024;
export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const text = z.string().trim().max(4000);
const name = z.string().trim().min(1).max(200);
const year = z.number().int().min(1900).max(2200).nullable();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [yearValue, monthValue, dayValue] = value.split("-").map(Number);
    if (yearValue === undefined || monthValue === undefined || dayValue === undefined) return false;
    const parsed = new Date(Date.UTC(yearValue, monthValue - 1, dayValue));
    return (
      parsed.getUTCFullYear() === yearValue &&
      parsed.getUTCMonth() === monthValue - 1 &&
      parsed.getUTCDate() === dayValue
    );
  }, "Enter a valid date")
  .nullable();

export const extractedProfileSchema = z.object({
  education: z
    .array(
      z
        .object({
          institution: name,
          degree: text.nullable(),
          field: text.nullable(),
          start_year: year,
          end_year: year,
        })
        .refine(
          (value) =>
            value.start_year === null ||
            value.end_year === null ||
            value.end_year >= value.start_year,
          "Education end year must follow start year",
        ),
    )
    .max(40),
  experience: z
    .array(
      z
        .object({
          title: name,
          company: text.nullable(),
          start_date: date,
          end_date: date,
          description: text.nullable(),
          years: z.number().min(0).max(80),
        })
        .refine(
          (value) => !value.start_date || !value.end_date || value.end_date >= value.start_date,
          "Experience end date must follow start date",
        ),
    )
    .max(40),
  skills: z.array(name).max(100),
  certifications: z.array(z.object({ name, issuer: text.nullable(), year })).max(40),
  projects: z.array(z.object({ name, description: text.nullable() })).max(40),
});

export type ExtractedProfile = z.infer<typeof extractedProfileSchema>;

export const profileSchema = extractedProfileSchema.extend({
  headline: text,
  summary: text,
  location: text,
});

export type ProfileDraft = z.infer<typeof profileSchema>;

export const emptyProfile = (): ProfileDraft => ({
  headline: "",
  summary: "",
  location: "",
  education: [],
  experience: [],
  skills: [],
  certifications: [],
  projects: [],
});

export const requirementSchema = z.object({
  type: z.enum(["essential", "preferred"]),
  category: z.enum(["skill", "education", "experience", "certification", "other"]),
  value: name,
  min_years: z.number().min(0).max(80).nullable(),
});

export const vacancySchema = z
  .object({
    title: name,
    department: text,
    location: text,
    work_type: z.enum(["On-site", "Hybrid", "Remote"]),
    employment_type: z.enum(["Full-time", "Part-time", "Contract", "Internship", "Temporary"]),
    salary_min: z.number().min(0).nullable(),
    salary_max: z.number().min(0).nullable(),
    description: z.string().trim().min(1).max(20000),
    closing_date: date,
    status: z.enum(["draft", "published", "closed"]),
    requirements: z.array(requirementSchema).max(100),
  })
  .refine(
    (value) =>
      value.salary_min === null ||
      value.salary_max === null ||
      value.salary_max >= value.salary_min,
    "Maximum salary must be at least the minimum",
  );

export type VacancyDraft = z.infer<typeof vacancySchema>;

export function validateCompanyStatus(verified: boolean, status: VacancyDraft["status"]) {
  if (!verified && status !== "draft") {
    throw new Error("Unverified companies can save drafts only.");
  }
}

export function validateCvMeta(file: { name: string; size: number; type: string }) {
  if (file.size === 0 || file.size > MAX_CV_BYTES) {
    throw new Error("Choose a non-empty PDF or DOCX file up to 5 MB.");
  }

  const extension = file.name.toLowerCase().split(".").pop();
  const validPdf = extension === "pdf" && file.type === PDF_MIME;
  const validDocx = extension === "docx" && file.type === DOCX_MIME;
  if (!validPdf && !validDocx) {
    throw new Error("Only PDF and DOCX files are accepted.");
  }
}

export function validateCvSignature(bytes: Uint8Array, type: string) {
  const valid =
    type === PDF_MIME
      ? new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-"
      : type === DOCX_MIME &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        bytes[2] === 0x03 &&
        bytes[3] === 0x04;

  if (!valid) {
    throw new Error("The file contents do not match its PDF or DOCX type.");
  }
}
