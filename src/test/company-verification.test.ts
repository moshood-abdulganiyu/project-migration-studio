import { describe, expect, it } from "vitest";
import {
  companyEditorSchema,
  computeVerificationSignals,
  parseCompanyDescription,
  serializeCompanyDescription,
  verificationSubmissionSchema,
  type ParsedCompanyProfile,
} from "@/lib/company-profile";

describe("Employer & Admin verification alignment", () => {
  it("serializes and parses structured company metadata while preserving plain about text", () => {
    const serialized = serializeCompanyDescription("Lagos investment firm.", {
      rc_number: "RC 1458823",
      industry: "Investment and asset management",
      company_size: "51–200 employees",
      state: "Lagos",
      city: "Victoria Island",
      benefits: ["Health insurance (HMO)", "Hybrid working"],
      offices: "Victoria Island, Lagos",
      verification_method: "documents",
      verification_status: "pending",
      cac_certificate: {
        name: "CAC_Certificate.pdf",
        size_bytes: 120400,
        uploaded_at: "2026-12-29T10:00:00.000Z",
      },
      auth_letter: null,
      work_email_verified: false,
      submitted_at: "2026-12-29T10:00:00.000Z",
      decided_at: null,
      admin_note: null,
    });

    const parsed = parseCompanyDescription(serialized, false);
    expect(parsed.about).toBe("Lagos investment firm.");
    expect(parsed.meta.rc_number).toBe("RC 1458823");
    expect(parsed.meta.benefits).toEqual(["Health insurance (HMO)", "Hybrid working"]);
    expect(parsed.meta.cac_certificate?.name).toBe("CAC_Certificate.pdf");
    expect(parsed.meta.verification_status).toBe("pending");
  });

  it("handles legacy plain-text company descriptions gracefully", () => {
    const parsed = parseCompanyDescription("Plain legacy description.", true);
    expect(parsed.about).toBe("Plain legacy description.");
    expect(parsed.meta.verification_status).toBe("approved");
    expect(parsed.meta.rc_number).toBe("");
  });

  it("validates RC number format and website URL in companyEditorSchema", () => {
    expect(
      companyEditorSchema.safeParse({
        name: "Kestrel Capital Limited",
        rc_number: "RC 1458823",
        industry: "Investment and asset management",
        company_size: "51–200 employees",
        state: "Lagos",
        city: "Victoria Island",
        website: "https://kestrel.example",
        about: "Managing equity and fixed-income funds.",
        benefits: ["HMO"],
        offices: "Lagos",
      }).success,
    ).toBe(true);

    expect(
      companyEditorSchema.safeParse({
        name: "Kestrel Capital Limited",
        rc_number: "invalid!@#",
        industry: "",
        company_size: "",
        state: "",
        city: "",
        website: "",
        about: "",
        benefits: [],
        offices: "",
      }).success,
    ).toBe(false);
  });

  it("requires confirmation checkbox before submitting verification", () => {
    expect(
      verificationSubmissionSchema.safeParse({
        method: "documents",
        rc_number: "RC 1458823",
        cac_certificate: {
          name: "CAC.pdf",
          size_bytes: 5000,
          uploaded_at: "2026-12-29T10:00:00.000Z",
        },
        auth_letter: null,
        confirmed_authority: false,
      }).success,
    ).toBe(false);
  });

  it("computes Admin verification risk signals accurately", () => {
    const base: ParsedCompanyProfile = {
      id: "c1",
      name: "Kestrel Capital Limited",
      location: "Victoria Island, Lagos",
      website: "https://kestrel.example",
      about: "Kestrel Capital is a Lagos-based investment firm.",
      verified: false,
      created_at: "2026-12-20T00:00:00Z",
      updated_at: "2026-12-20T00:00:00Z",
      meta: {
        rc_number: "RC 1458823",
        industry: "Investment and asset management",
        company_size: "51–200 employees",
        state: "Lagos",
        city: "Victoria Island",
        benefits: [],
        offices: "Lagos",
        verification_method: "documents",
        verification_status: "pending",
        cac_certificate: {
          name: "CAC.pdf",
          size_bytes: 12000,
          uploaded_at: "2026-12-20T00:00:00Z",
        },
        auth_letter: null,
        work_email_verified: false,
        submitted_at: "2026-12-20T00:00:00Z",
        decided_at: null,
        admin_note: null,
      },
    };

    const looksGood = computeVerificationSignals(base, "funmi@kestrel.example");
    expect(looksGood.risk).toBe("looks_good");
    expect(looksGood.domainMatchesEmail).toBe(true);

    const needsLook = computeVerificationSignals(
      { ...base, meta: { ...base.meta, rc_number: "", cac_certificate: null } },
      "funmi@gmail.com",
    );
    expect(needsLook.risk).toBe("needs_look");
    expect(needsLook.domainMatchesEmail).toBe(false);
  });
});
