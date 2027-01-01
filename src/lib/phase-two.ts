import { z } from "zod";

export const MAX_CV_BYTES = 5 * 1024 * 1024;
export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const DOC_MIME = "application/msword";

const text = z.string().trim().max(4000);
const name = z.string().trim().min(1).max(200);
const year = z.number().int().min(1900).max(2200).nullable();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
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

export const educationItemSchema = z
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
    "End year must be on or after start year",
  );

export const experienceItemSchema = z
  .object({
    title: name,
    company: text.nullable(),
    start_date: date,
    end_date: date,
    is_current: z.boolean(),
    description: text.nullable(),
    years: z.number().min(0).max(80),
  })
  .refine(
    (value) =>
      value.is_current || !value.start_date || !value.end_date || value.end_date >= value.start_date,
    "End date must be on or after start date",
  );

export const extractedProfileSchema = z.object({
  headline: text.nullable(),
  summary: text.nullable(),
  location: text.nullable(),
  education: z.array(educationItemSchema).max(40),
  experience: z.array(experienceItemSchema).max(40),
  skills: z.array(name).max(100),
  certifications: z.array(z.object({ name, issuer: text.nullable(), year })).max(40),
  projects: z.array(z.object({ name, description: text.nullable() })).max(40),
});

export type ExtractedProfile = z.infer<typeof extractedProfileSchema>;

export const profileSchema = z.object({
  headline: text,
  summary: text,
  location: text,
  education: z.array(educationItemSchema).max(40),
  experience: z.array(experienceItemSchema).max(40),
  skills: z.array(name).max(100),
  certifications: z.array(z.object({ name, issuer: text.nullable(), year })).max(40),
  projects: z.array(z.object({ name, description: text.nullable() })).max(40),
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

export const companyProfileSchema = z.object({
  name: z.string().trim().min(2, "Enter your company name").max(200),
  location: z.string().trim().max(300),
  website: z
    .string()
    .trim()
    .max(500)
    .refine((value) => {
      if (!value) return true;
      try {
        const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
        const url = new URL(candidate);
        return (
          (url.protocol === "https:" || url.protocol === "http:") &&
          url.hostname.includes(".")
        );
      } catch {
        return false;
      }
    }, "Enter a valid website URL (e.g. https://company.com)"),
  description: z.string().trim().max(4000),
});

export type CompanyProfileDraft = z.infer<typeof companyProfileSchema>;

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
    throw new Error("Choose a non-empty PDF, DOCX, or DOC file up to 5 MB.");
  }

  const extension = file.name.toLowerCase().split(".").pop();
  const validPdf = extension === "pdf" && file.type === PDF_MIME;
  const validDocx = extension === "docx" && file.type === DOCX_MIME;
  const validDoc = extension === "doc" && file.type === DOC_MIME;
  if (!validPdf && !validDocx && !validDoc) {
    throw new Error("Only PDF, DOCX, and DOC files are accepted.");
  }
}

export function validateCvSignature(bytes: Uint8Array, type: string) {
  const valid =
    type === PDF_MIME
      ? new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-"
      : type === DOCX_MIME
        ? bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
        : type === DOC_MIME &&
          bytes[0] === 0xd0 &&
          bytes[1] === 0xcf &&
          bytes[2] === 0x11 &&
          bytes[3] === 0xe0;

  if (!valid) {
    throw new Error("The file contents do not match its PDF, DOCX, or DOC type.");
  }
}

export type TaxonomySkill = {
  id: string;
  name: string;
  synonyms: readonly string[];
};

export function resolveCanonicalSkill(
  raw: string,
  taxonomy: readonly TaxonomySkill[],
): string | null {
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!normalized) return null;
  for (const skill of taxonomy) {
    if (skill.name.trim().toLowerCase().replace(/\s+/g, " ") === normalized) {
      return skill.name;
    }
    if (
      skill.synonyms.some(
        (alias) => alias.trim().toLowerCase().replace(/\s+/g, " ") === normalized,
      )
    ) {
      return skill.name;
    }
  }
  return null;
}

export function normalizeAndDedupeSkills(
  rawSkills: readonly string[],
  taxonomy: readonly TaxonomySkill[],
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawSkills) {
    const trimmed = raw.trim().replace(/\s+/g, " ");
    if (!trimmed) continue;
    const resolved = resolveCanonicalSkill(trimmed, taxonomy) ?? trimmed;
    const key = resolved.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(resolved.slice(0, 200));
  }
  return result.slice(0, 100);
}

/** Extract custom skills array safely from `seeker_profiles.preferences` JSONB. */
export function readCustomSkills(preferences: unknown): string[] {
  if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) return [];
  const raw = (preferences as Record<string, unknown>)["custom_skills"];
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const clean = item.trim().replace(/\s+/g, " ").slice(0, 200);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.slice(0, 100);
}

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

const CURRENT_DATE_MARKERS = /^(present|current|currently|now|ongoing|till\s*date|to\s*date)$/i;

/** Convert messy CV dates ("Jan 2022", "2022", "03/2021", "Present") to YYYY-MM-DD or null. */
export function normalizeLooseDate(raw: unknown): { value: string | null; isCurrent: boolean } {
  if (raw === null || raw === undefined) return { value: null, isCurrent: false };
  if (typeof raw !== "string") return { value: null, isCurrent: false };
  const clean = raw.trim();
  if (!clean) return { value: null, isCurrent: false };
  if (CURRENT_DATE_MARKERS.test(clean)) return { value: null, isCurrent: true };

  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return date.safeParse(clean).success
      ? { value: clean, isCurrent: false }
      : { value: null, isCurrent: false };
  }

  const yearMonth = clean.match(/^(\d{4})[-/](\d{1,2})$/);
  if (yearMonth && yearMonth[1] && yearMonth[2]) {
    const candidate = `${yearMonth[1]}-${yearMonth[2].padStart(2, "0")}-01`;
    return date.safeParse(candidate).success
      ? { value: candidate, isCurrent: false }
      : { value: null, isCurrent: false };
  }

  const slashMonthYear = clean.match(/^(\d{1,2})[-/](\d{4})$/);
  if (slashMonthYear && slashMonthYear[1] && slashMonthYear[2]) {
    const candidate = `${slashMonthYear[2]}-${slashMonthYear[1].padStart(2, "0")}-01`;
    return date.safeParse(candidate).success
      ? { value: candidate, isCurrent: false }
      : { value: null, isCurrent: false };
  }

  const monthName = clean.match(/^([a-zA-Z]+)[.,]?\s+(\d{4})$/);
  if (monthName && monthName[1] && monthName[2]) {
    const mm = MONTH_MAP[monthName[1].toLowerCase()];
    if (mm) {
      const candidate = `${monthName[2]}-${mm}-01`;
      return date.safeParse(candidate).success
        ? { value: candidate, isCurrent: false }
        : { value: null, isCurrent: false };
    }
  }

  const yearOnly = clean.match(/^(\d{4})$/);
  if (yearOnly && yearOnly[1]) {
    const candidate = `${yearOnly[1]}-01-01`;
    return date.safeParse(candidate).success
      ? { value: candidate, isCurrent: false }
      : { value: null, isCurrent: false };
  }

  return { value: null, isCurrent: false };
}

function normalizeYear(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const rounded = Math.trunc(raw);
    return rounded >= 1900 && rounded <= 2200 ? rounded : null;
  }
  if (typeof raw === "string") {
    const match = raw.match(/\b(19\d{2}|20\d{2}|21\d{2})\b/);
    if (match && match[1]) return Number(match[1]);
  }
  return null;
}

/** Calculate rounded years between start_date and end_date (or today if current). */
export function computeExperienceYears(
  startDate: string | null,
  endDate: string | null,
  isCurrent: boolean,
  todayIso?: string,
): number {
  if (!startDate || !date.safeParse(startDate).success) return 0;
  const endSource = isCurrent ? todayIso ?? new Date().toISOString().slice(0, 10) : endDate;
  if (!endSource || !date.safeParse(endSource).success) return 0;

  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endSource}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return 0;

  const years = (endMs - startMs) / (365.25 * 24 * 60 * 60 * 1000);
  return Math.min(80, Math.round(years * 10) / 10);
}

function cleanString(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

/** Normalize raw AI extraction JSON so partial dates, missing nulls, or ongoing roles never crash extraction. */
export function normalizeExtractedProfile(raw: unknown, todayIso?: string): ExtractedProfile {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  const educationRaw = Array.isArray(source["education"]) ? source["education"] : [];
  const education = educationRaw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const institution = cleanString(row["institution"], 200);
      if (!institution) return null;
      const startYear = normalizeYear(row["start_year"]);
      const endYear = normalizeYear(row["end_year"]);
      return {
        institution,
        degree: cleanString(row["degree"], 4000),
        field: cleanString(row["field"], 4000),
        start_year: startYear,
        end_year: startYear !== null && endYear !== null && endYear < startYear ? null : endYear,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 40);

  const experienceRaw = Array.isArray(source["experience"]) ? source["experience"] : [];
  const experience = experienceRaw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const title = cleanString(row["title"], 200);
      if (!title) return null;
      const parsedStart = normalizeLooseDate(row["start_date"]);
      const parsedEnd = normalizeLooseDate(row["end_date"]);
      const explicitlyCurrent = row["is_current"] === true;
      const isCurrent =
        explicitlyCurrent ||
        parsedEnd.isCurrent ||
        (parsedStart.value !== null && parsedEnd.value === null);
      const endDate = isCurrent ? null : parsedEnd.value;
      const rawYears = typeof row["years"] === "number" && Number.isFinite(row["years"]) ? row["years"] : 0;
      const years =
        rawYears > 0
          ? Math.min(80, Math.round(rawYears * 10) / 10)
          : computeExperienceYears(parsedStart.value, endDate, isCurrent, todayIso);
      return {
        title,
        company: cleanString(row["company"], 4000),
        start_date: parsedStart.value,
        end_date: endDate,
        is_current: isCurrent,
        description: cleanString(row["description"], 4000),
        years,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 40);

  const skillsRaw = Array.isArray(source["skills"]) ? source["skills"] : [];
  const skills = skillsRaw
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 100);

  const certsRaw = Array.isArray(source["certifications"]) ? source["certifications"] : [];
  const certifications = certsRaw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const certName = cleanString(row["name"], 200);
      if (!certName) return null;
      return {
        name: certName,
        issuer: cleanString(row["issuer"], 4000),
        year: normalizeYear(row["year"]),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 40);

  const projectsRaw = Array.isArray(source["projects"]) ? source["projects"] : [];
  const projects = projectsRaw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const projectName = cleanString(row["name"], 200);
      if (!projectName) return null;
      return {
        name: projectName,
        description: cleanString(row["description"], 4000),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 40);

  return extractedProfileSchema.parse({
    headline: cleanString(source["headline"], 4000),
    summary: cleanString(source["summary"], 4000),
    location: cleanString(source["location"], 4000),
    education,
    experience,
    skills,
    certifications,
    projects,
  });
}

const SECTION_LABELS: Record<string, string> = {
  education: "Education",
  experience: "Work experience",
  certifications: "Certification",
  projects: "Project",
  skills: "Skill",
  headline: "Professional headline",
  summary: "Professional summary",
  location: "Location",
};

/** Format the first Zod validation issue into a readable field-level message for toasts/alerts. */
export function formatZodIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Please check your entries and try again.";
  const [section, index] = issue.path;
  const label = typeof section === "string" ? SECTION_LABELS[section] ?? section : "";
  if (label && typeof index === "number") {
    return `${label} ${index + 1}: ${issue.message}.`;
  }
  if (label) {
    return `${label}: ${issue.message}.`;
  }
  return issue.message;
}
