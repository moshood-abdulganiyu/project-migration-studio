import { z } from "zod";

export const INDUSTRIES = [
  "Technology & Software",
  "Investment and asset management",
  "Banking & Financial Services",
  "Healthcare & Pharmaceuticals",
  "Oil, Gas & Energy",
  "Telecommunications",
  "Manufacturing & FMCG",
  "Retail & E-commerce",
  "Consulting & Professional Services",
  "Education & Training",
  "Logistics & Supply Chain",
  "Real Estate & Construction",
  "Media & Creative",
  "Other",
] as const;

export const COMPANY_SIZES = [
  "1–10 employees",
  "11–50 employees",
  "51–200 employees",
  "201–500 employees",
  "500+ employees",
] as const;

export const NIGERIAN_STATES = [
  "Lagos",
  "FCT (Abuja)",
  "Rivers",
  "Oyo",
  "Kano",
  "Ogun",
  "Enugu",
  "Kaduna",
  "Delta",
  "Edo",
  "Anambra",
  "Akwa Ibom",
  "Cross River",
  "Kwara",
  "Plateau",
  "Outside Nigeria",
] as const;

export type VerificationStatus =
  | "not_submitted"
  | "pending"
  | "approved"
  | "info_requested"
  | "rejected";

export type VerificationMethod = "documents" | "work_email";

export type UploadedDocMeta = {
  name: string;
  size_bytes: number;
  uploaded_at: string;
  mime_type?: string | undefined;
  data_url?: string | undefined;
};

export type CompanyMetadata = {
  rc_number: string;
  industry: string;
  company_size: string;
  state: string;
  city: string;
  benefits: string[];
  offices: string;
  verification_method: VerificationMethod;
  verification_status: VerificationStatus;
  cac_certificate: UploadedDocMeta | null;
  auth_letter: UploadedDocMeta | null;
  work_email_verified: boolean;
  submitted_at: string | null;
  decided_at: string | null;
  admin_note: string | null;
};

export type ParsedCompanyProfile = {
  id: string;
  name: string;
  location: string;
  website: string;
  about: string;
  verified: boolean;
  created_at: string;
  updated_at: string;
  meta: CompanyMetadata;
};

const META_MARKER_START = "<!--smartrecruit:company:";
const META_MARKER_END = "-->";

const DEFAULT_META: CompanyMetadata = {
  rc_number: "",
  industry: "",
  company_size: "",
  state: "",
  city: "",
  benefits: [],
  offices: "",
  verification_method: "documents",
  verification_status: "not_submitted",
  cac_certificate: null,
  auth_letter: null,
  work_email_verified: false,
  submitted_at: null,
  decided_at: null,
  admin_note: null,
};

const metaSchema = z.object({
  rc_number: z.string().max(40).catch(""),
  industry: z.string().max(120).catch(""),
  company_size: z.string().max(60).catch(""),
  state: z.string().max(80).catch(""),
  city: z.string().max(120).catch(""),
  benefits: z.array(z.string().max(80)).max(20).catch([]),
  offices: z.string().max(400).catch(""),
  verification_method: z.enum(["documents", "work_email"]).catch("documents"),
  verification_status: z
    .enum(["not_submitted", "pending", "approved", "info_requested", "rejected"])
    .catch("not_submitted"),
  cac_certificate: z
    .object({
      name: z.string().max(200),
      size_bytes: z.number().nonnegative(),
      uploaded_at: z.string(),
      mime_type: z.string().max(120).optional(),
      data_url: z.string().max(3_000_000).optional(),
    })
    .nullable()
    .catch(null),
  auth_letter: z
    .object({
      name: z.string().max(200),
      size_bytes: z.number().nonnegative(),
      uploaded_at: z.string(),
      mime_type: z.string().max(120).optional(),
      data_url: z.string().max(3_000_000).optional(),
    })
    .nullable()
    .catch(null),
  work_email_verified: z.boolean().catch(false),
  submitted_at: z.string().nullable().catch(null),
  decided_at: z.string().nullable().catch(null),
  admin_note: z.string().max(1000).nullable().catch(null),
});

export function parseCompanyDescription(
  rawDescription: string | null,
  verified: boolean,
): { about: string; meta: CompanyMetadata } {
  const raw = rawDescription ?? "";
  const markerIdx = raw.lastIndexOf(META_MARKER_START);
  if (markerIdx === -1) {
    return {
      about: raw.trim(),
      meta: {
        ...DEFAULT_META,
        verification_status: verified ? "approved" : "not_submitted",
      },
    };
  }

  const endIdx = raw.indexOf(META_MARKER_END, markerIdx + META_MARKER_START.length);
  if (endIdx === -1) {
    return {
      about: raw.trim(),
      meta: {
        ...DEFAULT_META,
        verification_status: verified ? "approved" : "not_submitted",
      },
    };
  }

  const about = raw.slice(0, markerIdx).trim();
  const jsonText = raw.slice(markerIdx + META_MARKER_START.length, endIdx);
  try {
    const parsed = metaSchema.parse(JSON.parse(jsonText));
    return {
      about,
      meta: {
        ...parsed,
        verification_status: verified
          ? "approved"
          : parsed.verification_status === "approved"
            ? "not_submitted"
            : parsed.verification_status,
      },
    };
  } catch {
    return {
      about,
      meta: {
        ...DEFAULT_META,
        verification_status: verified ? "approved" : "not_submitted",
      },
    };
  }
}

export function serializeCompanyDescription(about: string, meta: CompanyMetadata): string {
  const cleanAbout = about.trim();
  const encoded = `${META_MARKER_START}${JSON.stringify(meta)}${META_MARKER_END}`;
  return cleanAbout ? `${cleanAbout}\n\n${encoded}` : encoded;
}

export const companyEditorSchema = z.object({
  name: z.string().trim().min(2, "Enter your company name").max(200),
  rc_number: z
    .string()
    .trim()
    .max(40)
    .refine(
      (val) => !val || /^(RC|BN|IT)?\s*[A-Z0-9-]{4,20}$/i.test(val),
      "Enter a valid RC / registration number (e.g. RC 1458823)",
    ),
  industry: z.string().trim().max(120),
  company_size: z.string().trim().max(60),
  state: z.string().trim().max(80),
  city: z.string().trim().max(120),
  website: z
    .string()
    .trim()
    .max(500)
    .refine((value) => {
      if (!value) return true;
      try {
        const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
        const url = new URL(candidate);
        return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".");
      } catch {
        return false;
      }
    }, "Enter a valid website URL (e.g. https://kestrel.example)"),
  about: z.string().trim().max(4000),
  benefits: z.array(z.string().trim().min(1).max(80)).max(20),
  offices: z.string().trim().max(400),
});

export type CompanyEditorDraft = z.infer<typeof companyEditorSchema>;

export const verificationSubmissionSchema = z.object({
  method: z.enum(["documents", "work_email"]),
  rc_number: z.string().trim().min(4, "Enter your CAC RC number before submitting").max(40),
  cac_certificate: z
    .object({
      name: z.string().min(1).max(200),
      size_bytes: z.number().positive().max(10 * 1024 * 1024),
      uploaded_at: z.string(),
      mime_type: z.string().max(120).optional(),
      data_url: z.string().max(3_000_000).optional(),
    })
    .nullable(),
  auth_letter: z
    .object({
      name: z.string().min(1).max(200),
      size_bytes: z.number().positive().max(10 * 1024 * 1024),
      uploaded_at: z.string(),
      mime_type: z.string().max(120).optional(),
      data_url: z.string().max(3_000_000).optional(),
    })
    .nullable(),
  work_email_code: z.string().trim().max(12).optional(),
  confirmed_authority: z.literal(true, {
    message: "Confirm that your details are true and you are authorised to hire for this company.",
  }),
});

export type VerificationRisk = "looks_good" | "needs_look" | "high_risk";

export type VerificationSignals = {
  risk: VerificationRisk;
  summary: string;
  domainMatchesEmail: boolean | null;
  hasRcNumber: boolean;
  hasCacDocument: boolean;
  hasCompleteProfile: boolean;
};

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "icloud.com",
  "proton.me",
  "protonmail.com",
]);

function extractHost(website: string): string | null {
  if (!website.trim()) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
    return url.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

function extractEmailDomain(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at === -1) return null;
  return email.slice(at + 1).trim().toLowerCase() || null;
}

export function computeVerificationSignals(
  company: ParsedCompanyProfile,
  ownerEmail: string,
): VerificationSignals {
  const hasRcNumber = company.meta.rc_number.trim().length >= 4;
  const hasCacDocument = Boolean(company.meta.cac_certificate);
  const hasCompleteProfile =
    company.name.trim().length >= 2 &&
    Boolean(company.location.trim() || company.meta.city.trim()) &&
    company.about.trim().length >= 20;

  const siteHost = extractHost(company.website);
  const emailDomain = extractEmailDomain(ownerEmail);
  const domainMatchesEmail =
    siteHost && emailDomain
      ? emailDomain === siteHost || emailDomain.endsWith(`.${siteHost}`)
      : null;

  const usingFreeEmail = emailDomain ? FREE_EMAIL_DOMAINS.has(emailDomain) : false;

  if (company.meta.verification_status === "rejected") {
    return {
      risk: "high_risk",
      summary: company.meta.admin_note || "Previously rejected — review carefully",
      domainMatchesEmail,
      hasRcNumber,
      hasCacDocument,
      hasCompleteProfile,
    };
  }

  if (!hasRcNumber && !hasCacDocument && !company.meta.work_email_verified) {
    return {
      risk: "needs_look",
      summary: "Missing RC number and verification document",
      domainMatchesEmail,
      hasRcNumber,
      hasCacDocument,
      hasCompleteProfile,
    };
  }

  if (hasRcNumber && (hasCacDocument || company.meta.work_email_verified) && hasCompleteProfile) {
    return {
      risk: "looks_good",
      summary: usingFreeEmail
        ? "Details submitted (free email domain used)"
        : "All details match",
      domainMatchesEmail,
      hasRcNumber,
      hasCacDocument,
      hasCompleteProfile,
    };
  }

  return {
    risk: "needs_look",
    summary: !hasCompleteProfile
      ? "Company profile details are incomplete"
      : "Certificate or domain check needs review",
    domainMatchesEmail,
    hasRcNumber,
    hasCacDocument,
    hasCompleteProfile,
  };
}
