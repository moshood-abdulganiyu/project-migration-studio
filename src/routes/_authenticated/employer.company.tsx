import { useRef, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  MailCheck,
  Plus,
  ShieldCheck,
  UploadCloud,
  X,
  XCircle,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { Choice, Field, Message } from "@/components/PhaseTwoFields";
import { companyProfileOptions } from "@/lib/company.queries";
import { saveCompanyProfile, submitCompanyVerification } from "@/lib/company.functions";
import {
  COMPANY_SIZES,
  INDUSTRIES,
  NIGERIAN_STATES,
  companyEditorSchema,
  verificationSubmissionSchema,
  type CompanyEditorDraft,
  type UploadedDocMeta,
  type VerificationMethod,
} from "@/lib/company-profile";
import { formatZodIssue } from "@/lib/phase-two";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/employer/company")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "employer");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(companyProfileOptions()).then(() => undefined),
  head: () =>
    dashboardHead(
      "Company profile",
      "Set up your company profile and complete SmartRecruit employer verification.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load company profile</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

type ViewMode = "profile" | "verification_step2" | "verification_step3" | "verification_pending";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Screen() {
  return (
    <DashboardShell role="employer" activeItem="Company profile">
      <CompanyProfileWorkspace />
    </DashboardShell>
  );
}

function CompanyProfileWorkspace() {
  const { data } = useSuspenseQuery(companyProfileOptions());
  const company = data.company;

  const [mode, setMode] = useState<ViewMode>("profile");
  const [draft, setDraft] = useState<CompanyEditorDraft>(() => ({
    name: company.name,
    rc_number: company.meta.rc_number,
    industry: company.meta.industry || INDUSTRIES[0],
    company_size: company.meta.company_size || COMPANY_SIZES[1],
    state: company.meta.state || NIGERIAN_STATES[0],
    city: company.meta.city || company.location,
    website: company.website,
    about: company.about,
    benefits: company.meta.benefits,
    offices: company.meta.offices || company.location,
  }));
  const [benefitInput, setBenefitInput] = useState("");
  const [error, setError] = useState("");

  // Verification flow state (E01)
  const [method, setMethod] = useState<VerificationMethod>(company.meta.verification_method);
  const [cacDoc, setCacDoc] = useState<UploadedDocMeta | null>(company.meta.cac_certificate);
  const [authDoc, setAuthDoc] = useState<UploadedDocMeta | null>(company.meta.auth_letter);
  const [workEmailCode, setWorkEmailCode] = useState("");
  const [confirmedAuthority, setConfirmedAuthority] = useState(false);

  const cacInputRef = useRef<HTMLInputElement>(null);
  const authInputRef = useRef<HTMLInputElement>(null);

  const saveFn = useServerFn(saveCompanyProfile);
  const verifyFn = useServerFn(submitCompanyVerification);
  const qc = useQueryClient();

  const saveMutation = useMutation({
    mutationFn: saveFn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["company-profile"] });
      await qc.invalidateQueries({ queryKey: ["vacancies"] });
      setError("");
      toast.success("Company profile saved", {
        description: "Your organisation details have been updated.",
      });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not save company profile.";
      setError(msg);
      toast.error("Save failed", { description: msg });
    },
  });

  const verifyMutation = useMutation({
    mutationFn: verifyFn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["company-profile"] });
      await qc.invalidateQueries({ queryKey: ["admin", "verification"] });
      setError("");
      toast.success("Submitted for verification", {
        description: "Our trust team will review your company details.",
      });
      setMode("verification_pending");
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not submit verification.";
      setError(msg);
      toast.error("Verification submission failed", { description: msg });
    },
  });

  function persistCompanyProfile(nextMode?: ViewMode) {
    const parsed = companyEditorSchema.safeParse(draft);
    if (!parsed.success) {
      const msg = formatZodIssue(parsed.error);
      setError(msg);
      toast.error("Check company details", { description: msg });
      return;
    }
    setError("");
    saveMutation.mutate(
      { data: { company: parsed.data, version: company.updated_at } },
      {
        onSuccess: () => {
          if (nextMode) setMode(nextMode);
        },
      },
    );
  }

  function handleDocSelect(file: File | undefined, target: "cac" | "auth") {
    if (!file) return;
    const allowed = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    const ext = file.name.toLowerCase().split(".").pop();
    const extOk = ext === "pdf" || ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "docx";
    if (!allowed.includes(file.type) && !extOk) {
      toast.error("Unsupported file", {
        description: "Upload a PDF, JPG, PNG, or DOCX document up to 10 MB.",
      });
      return;
    }
    if (file.size === 0 || file.size > 10 * 1024 * 1024) {
      toast.error("Invalid file size", { description: "Choose a non-empty file up to 10 MB." });
      return;
    }

    const inferredMime =
      file.type ||
      (ext === "pdf"
        ? "application/pdf"
        : ext === "png"
          ? "image/png"
          : ext === "jpg" || ext === "jpeg"
            ? "image/jpeg"
            : undefined);

    const baseMeta: UploadedDocMeta = {
      name: file.name.slice(0, 200),
      size_bytes: file.size,
      uploaded_at: new Date().toISOString(),
      mime_type: inferredMime,
    };

    const applyMeta = (meta: UploadedDocMeta) => {
      if (target === "cac") {
        setCacDoc(meta);
        toast.success("CAC certificate attached", { description: meta.name });
      } else {
        setAuthDoc(meta);
        toast.success("Letter of authorisation attached", { description: meta.name });
      }
    };

    // Embed an inline preview for images/PDFs (<= 2 MB) so Admin can open & inspect directly.
    const canInlinePreview =
      file.size <= 2 * 1024 * 1024 &&
      Boolean(inferredMime && (inferredMime.startsWith("image/") || inferredMime === "application/pdf"));

    if (canInlinePreview && typeof FileReader !== "undefined") {
      const reader = new FileReader();
      reader.onload = () => {
        let result = typeof reader.result === "string" ? reader.result : undefined;
        if (result && inferredMime && result.startsWith("data:application/octet-stream;")) {
          result = result.replace("data:application/octet-stream;", `data:${inferredMime};`);
        }
        applyMeta({
          ...baseMeta,
          data_url: result && result.length <= 3_000_000 ? result : undefined,
        });
      };
      reader.onerror = () => applyMeta(baseMeta);
      reader.readAsDataURL(file);
    } else {
      applyMeta(baseMeta);
    }
  }

  function addBenefit() {
    const clean = benefitInput.trim().replace(/\s+/g, " ");
    if (!clean) return;
    if (draft.benefits.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      toast.info("That benefit is already listed.");
      return;
    }
    if (draft.benefits.length >= 20) {
      toast.error("You can list up to 20 benefits.");
      return;
    }
    setDraft({ ...draft, benefits: [...draft.benefits, clean] });
    setBenefitInput("");
  }

  const monogram = (draft.name || "CO")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  const verificationStatus = company.verified ? "approved" : company.meta.verification_status;

  if (mode !== "profile") {
    const stepNumber = mode === "verification_step2" ? 2 : 3;
    return (
      <div className="match-page">
        <button
          type="button"
          className="phase-back-link"
          style={{ border: 0, background: "none", cursor: "pointer", width: "fit-content" }}
          onClick={() => setMode("profile")}
        >
          <ArrowLeft size={14} /> Back to company profile
        </button>

        <div className="p2-heading">
          <div>
            <p className="eyebrow">EMPLOYER VERIFICATION</p>
            <h1>Register your company</h1>
            <p>
              Set up your company profile and get verified. Verified employers can publish
              vacancies and contact candidates.
            </p>
          </div>
        </div>

        <ol className="e01-stepper" aria-label="Verification steps">
          <li className="is-done">
            <span className="e01-step-dot">
              <Check size={13} />
            </span>
            <span>Your account</span>
          </li>
          <li className={stepNumber > 2 ? "is-done" : "is-active"}>
            <span className="e01-step-dot">
              {stepNumber > 2 ? <Check size={13} /> : "2"}
            </span>
            <span>Company profile</span>
          </li>
          <li className={mode === "verification_pending" ? "is-done" : stepNumber === 3 ? "is-active" : ""}>
            <span className="e01-step-dot">
              {mode === "verification_pending" ? <Check size={13} /> : "3"}
            </span>
            <span>Verification</span>
          </li>
        </ol>

        <div className="p2-profile-layout">
          <div>
            {mode === "verification_step2" && (
              <section className="p2-panel">
                <h2>2. Company profile</h2>
                <div className="e10-header-strip">
                  <span className="company-monogram">{monogram}</span>
                  <div>
                    <strong>{draft.name || "Your organisation"}</strong>
                    <small>Complete these details before verification</small>
                  </div>
                </div>
                <div className="p2-grid">
                  <Field label="Company name">
                    <input
                      required
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                  </Field>
                  <Field label="CAC registration number (RC)">
                    <input
                      placeholder="e.g. RC 1458823"
                      value={draft.rc_number}
                      onChange={(e) => setDraft({ ...draft, rc_number: e.target.value })}
                    />
                  </Field>
                  <Choice
                    label="Industry"
                    value={draft.industry}
                    options={INDUSTRIES}
                    onChange={(v) => setDraft({ ...draft, industry: v })}
                  />
                  <Choice
                    label="Company size"
                    value={draft.company_size}
                    options={COMPANY_SIZES}
                    onChange={(v) => setDraft({ ...draft, company_size: v })}
                  />
                  <Choice
                    label="Head office state"
                    value={draft.state}
                    options={NIGERIAN_STATES}
                    onChange={(v) => setDraft({ ...draft, state: v })}
                  />
                  <Field label="City">
                    <input
                      placeholder="e.g. Victoria Island"
                      value={draft.city}
                      onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                    />
                  </Field>
                </div>
                <Field label="Website">
                  <input
                    type="url"
                    placeholder="https://yourcompany.example"
                    value={draft.website}
                    onChange={(e) => setDraft({ ...draft, website: e.target.value })}
                  />
                </Field>
                <Field label="About the company">
                  <textarea
                    rows={4}
                    value={draft.about}
                    onChange={(e) => setDraft({ ...draft, about: e.target.value })}
                  />
                </Field>
                <Message error={error || saveMutation.error} />
                <div className="p2-actions" style={{ justifyContent: "space-between", marginTop: 14 }}>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setMode("profile")}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={saveMutation.isPending}
                    onClick={() => persistCompanyProfile("verification_step3")}
                  >
                    {saveMutation.isPending ? "Saving…" : "Continue to verification"}
                  </button>
                </div>
              </section>
            )}

            {mode === "verification_step3" && (
              <section className="p2-panel">
                <h2>3. Verify your company</h2>
                <p>
                  We check every employer before their vacancies go live, so job seekers only see
                  real jobs. Choose how you&apos;d like to be verified.
                </p>

                <div className="e01-method-grid">
                  <button
                    type="button"
                    className={`e01-method-card${method === "documents" ? " is-selected" : ""}`}
                    onClick={() => setMethod("documents")}
                  >
                    <strong>Upload company documents</strong>
                    <span>Your CAC certificate. We check it against the CAC register.</span>
                  </button>
                  <button
                    type="button"
                    className={`e01-method-card${method === "work_email" ? " is-selected" : ""}`}
                    onClick={() => setMethod("work_email")}
                  >
                    <strong>Confirm your work email</strong>
                    <span>Quickest if your email matches your company website.</span>
                  </button>
                </div>

                {method === "documents" ? (
                  <div className="e01-doc-box">
                    <div className="p2-drop">
                      <UploadCloud size={28} />
                      <strong>Drop your CAC certificate here</strong>
                      <p>PDF, JPG or PNG · Up to 10 MB</p>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => cacInputRef.current?.click()}
                      >
                        Choose file
                      </button>
                      <input
                        ref={cacInputRef}
                        type="file"
                        hidden
                        accept=".pdf,.jpg,.jpeg,.png,.docx"
                        onChange={(e) => {
                          handleDocSelect(e.target.files?.[0], "cac");
                          e.target.value = "";
                        }}
                      />
                    </div>
                    {cacDoc && (
                      <div className="p2-cv">
                        <CheckCircle2 size={18} style={{ color: "var(--teal-dark)" }} />
                        <div style={{ flex: 1 }}>
                          <strong>{cacDoc.name}</strong>
                          <small>{formatBytes(cacDoc.size_bytes)}</small>
                        </div>
                      </div>
                    )}

                    <div style={{ marginTop: 16 }}>
                      <strong style={{ fontSize: 12, display: "block" }}>
                        Letter of authorisation (optional)
                      </strong>
                      <p style={{ margin: "4px 0 10px" }}>
                        A signed letter on company letterhead saying you can recruit for the
                        company. Speeds up review.
                      </p>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => authInputRef.current?.click()}
                      >
                        {authDoc ? `Replace: ${authDoc.name}` : "Upload letter"}
                      </button>
                      <input
                        ref={authInputRef}
                        type="file"
                        hidden
                        accept=".pdf,.jpg,.jpeg,.png,.docx"
                        onChange={(e) => {
                          handleDocSelect(e.target.files?.[0], "auth");
                          e.target.value = "";
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="e01-doc-box">
                    <p style={{ marginTop: 0 }}>
                      Confirm code for <strong>{data.owner.email || "your work email"}</strong>. It
                      should match your company website domain ({draft.website || "not set"}).
                    </p>
                    <Field label="Verification code">
                      <input
                        placeholder="6-digit code"
                        maxLength={12}
                        value={workEmailCode}
                        onChange={(e) => setWorkEmailCode(e.target.value)}
                      />
                    </Field>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() =>
                        toast.info("Verification code requested", {
                          description:
                            "Use the 6-digit confirmation code sent to your company work email.",
                        })
                      }
                    >
                      <MailCheck size={15} /> Send a new code
                    </button>
                  </div>
                )}

                <label className="p2-check">
                  <input
                    type="checkbox"
                    checked={confirmedAuthority}
                    onChange={(e) => setConfirmedAuthority(e.target.checked)}
                  />
                  I confirm the details are true and I&apos;m allowed to hire for{" "}
                  <strong>{draft.name || "this company"}</strong>.
                </label>

                <Message error={error || verifyMutation.error} />

                <div className="p2-actions" style={{ justifyContent: "space-between" }}>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setMode("verification_step2")}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={verifyMutation.isPending}
                    onClick={() => {
                      const parsed = verificationSubmissionSchema.safeParse({
                        method,
                        rc_number: draft.rc_number,
                        cac_certificate: cacDoc,
                        auth_letter: authDoc,
                        work_email_code: workEmailCode,
                        confirmed_authority: confirmedAuthority,
                      });
                      if (!parsed.success) {
                        const msg = parsed.error.issues[0]?.message ?? "Check your verification details.";
                        setError(msg);
                        toast.error("Cannot submit verification", { description: msg });
                        return;
                      }
                      verifyMutation.mutate({
                        data: { submission: parsed.data, version: company.updated_at },
                      });
                    }}
                  >
                    {verifyMutation.isPending ? "Submitting…" : "Submit for verification"}
                  </button>
                </div>
              </section>
            )}

            {mode === "verification_pending" && (
              <section className="p2-panel">
                <div className="e01-pending-icon">
                  <CheckCircle2 size={26} />
                </div>
                <h2 style={{ fontSize: 21, marginBottom: 6 }}>
                  Thanks. We&apos;re checking {company.name}
                </h2>
                <p>This usually takes one working day. We&apos;ll email you as soon as it&apos;s done.</p>

                <ol className="e01-timeline">
                  <li className="is-done">
                    <span className="e01-step-dot">
                      <Check size={13} />
                    </span>
                    <div>
                      <strong>Details submitted</strong>
                      <small>
                        {company.meta.submitted_at
                          ? new Date(company.meta.submitted_at).toLocaleString("en-NG")
                          : "Just now"}
                      </small>
                    </div>
                  </li>
                  <li className="is-active">
                    <span className="e01-step-dot">2</span>
                    <div style={{ flex: 1 }}>
                      <strong>Under review</strong>
                      <small>We match your RC number with the CAC register and check your document</small>
                    </div>
                    <span className="me-essentials-pill me-essentials-warn">In progress</span>
                  </li>
                  <li>
                    <span className="e01-step-dot">3</span>
                    <div>
                      <strong>Verified</strong>
                      <small>A verified badge appears on your company profile and vacancies</small>
                    </div>
                  </li>
                </ol>

                <div className="e01-info-note">
                  While you wait, you can set up your company profile and draft vacancies. You can
                  publish them once you&apos;re verified.
                </div>

                <div className="p2-actions" style={{ marginTop: 18 }}>
                  <Link className="button button-primary" to="/employer/dashboard">
                    Go to your dashboard
                  </Link>
                  <Link className="button button-secondary" to="/employer/jobs/new">
                    Draft a vacancy
                  </Link>
                </div>
              </section>
            )}
          </div>

          <aside className="p2-panel p2-help">
            <ShieldCheck size={24} />
            <h2>Why we verify employers</h2>
            <ul className="e01-why-list">
              <li>Job seekers only see vacancies from real companies.</li>
              <li>Verified employers get a badge on every vacancy, which brings more applicants.</li>
              <li>Only verified employers can view candidate CVs and send messages.</li>
            </ul>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="match-page">
      <div className="p2-heading">
        <div>
          <p className="eyebrow">EMPLOYER IDENTITY</p>
          <h1>Company profile</h1>
          <p>This is what job seekers see on your vacancies.</p>
        </div>
        <span
          className={`me-essentials-pill ${
            company.verified ? "me-essentials-ok" : "me-essentials-warn"
          }`}
        >
          {company.verified ? (
            <>
              <CheckCircle2 size={14} /> Verified employer
            </>
          ) : (
            <>
              <Clock size={14} />{" "}
              {verificationStatus === "pending"
                ? "Under review"
                : verificationStatus === "info_requested"
                  ? "More info requested"
                  : verificationStatus === "rejected"
                    ? "Verification rejected"
                    : "Pending verification"}
            </>
          )}
        </span>
      </div>

      {company.meta.admin_note && !company.verified && (
        <div className="me-warning-banner" role="alert">
          {verificationStatus === "rejected" ? (
            <XCircle size={18} />
          ) : (
            <AlertTriangle size={18} />
          )}
          <div>
            <strong>
              {verificationStatus === "rejected"
                ? "Verification rejected by administrator"
                : "Administrator requested more information"}
            </strong>
            <p>{company.meta.admin_note}</p>
          </div>
        </div>
      )}

      <div className="p2-profile-layout">
        <div>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              persistCompanyProfile();
            }}
          >
            <fieldset className="p2-editor" disabled={saveMutation.isPending}>
              <section className="p2-panel">
                <div className="e10-header-strip">
                  <span className="company-monogram">{monogram}</span>
                  <div>
                    <strong style={{ fontSize: 16 }}>{draft.name || "Company profile"}</strong>
                    <span
                      className={`me-essentials-pill ${
                        company.verified ? "me-essentials-ok" : "me-essentials-warn"
                      }`}
                    >
                      {company.verified ? "Verified employer" : "Unverified"}
                    </span>
                  </div>
                </div>

                <div className="p2-grid">
                  <Field label="Company name">
                    <input
                      required
                      value={draft.name}
                      maxLength={200}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                  </Field>
                  <Field label="RC number">
                    <input
                      placeholder="e.g. RC 1458823"
                      value={draft.rc_number}
                      maxLength={40}
                      onChange={(e) => setDraft({ ...draft, rc_number: e.target.value })}
                    />
                  </Field>
                </div>

                <div className="e10-three-col">
                  <Choice
                    label="Industry"
                    value={draft.industry}
                    options={INDUSTRIES}
                    onChange={(v) => setDraft({ ...draft, industry: v })}
                  />
                  <Choice
                    label="Company size"
                    value={draft.company_size}
                    options={COMPANY_SIZES}
                    onChange={(v) => setDraft({ ...draft, company_size: v })}
                  />
                  <Field label="Website">
                    <input
                      type="url"
                      placeholder="https://kestrel.example"
                      value={draft.website}
                      onChange={(e) => setDraft({ ...draft, website: e.target.value })}
                    />
                  </Field>
                </div>

                <div className="p2-grid">
                  <Choice
                    label="Head office state"
                    value={draft.state}
                    options={NIGERIAN_STATES}
                    onChange={(v) => setDraft({ ...draft, state: v })}
                  />
                  <Field label="City">
                    <input
                      placeholder="e.g. Victoria Island"
                      value={draft.city}
                      onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                    />
                  </Field>
                </div>

                <Field label="About">
                  <textarea
                    rows={4}
                    maxLength={4000}
                    value={draft.about}
                    placeholder="Describe your company, mission, and what makes it a great place to work."
                    onChange={(e) => setDraft({ ...draft, about: e.target.value })}
                  />
                </Field>

                <div style={{ marginBottom: 14 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, display: "block", marginBottom: 8 }}>
                    Benefits
                  </span>
                  <div className="p2-chips" style={{ marginTop: 0 }}>
                    {draft.benefits.map((b) => (
                      <span key={b}>
                        {b}
                        <button
                          type="button"
                          aria-label={`Remove ${b}`}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              benefits: draft.benefits.filter((item) => item !== b),
                            })
                          }
                        >
                          <X size={13} />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="p2-actions">
                    <input
                      style={{
                        flex: 1,
                        minHeight: 40,
                        padding: "0 11px",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                      }}
                      placeholder="Add a benefit (e.g. Health insurance (HMO), Hybrid working)"
                      value={benefitInput}
                      onChange={(e) => setBenefitInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addBenefit();
                        }
                      }}
                    />
                    <button type="button" className="button button-secondary" onClick={addBenefit}>
                      <Plus size={14} /> Add benefit
                    </button>
                  </div>
                </div>

                <Field label="Offices">
                  <input
                    placeholder="e.g. Victoria Island, Lagos (head office) · Wuse, Abuja"
                    value={draft.offices}
                    onChange={(e) => setDraft({ ...draft, offices: e.target.value })}
                  />
                </Field>

                <Message error={error || saveMutation.error} />

                <div className="p2-actions" style={{ justifyContent: "flex-end" }}>
                  <button type="submit" className="button button-primary">
                    {saveMutation.isPending ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </section>
            </fieldset>
          </form>

          <section className="p2-panel">
            <h2>
              <Building2 size={18} /> Team
            </h2>
            <div className="e10-team-row">
              <span className="recruit-avatar" aria-hidden="true">
                {(data.owner.full_name || "A").slice(0, 2).toUpperCase()}
              </span>
              <div style={{ flex: 1 }}>
                <strong style={{ display: "block", fontSize: 13 }}>
                  {data.owner.full_name} (you)
                </strong>
                <small style={{ color: "var(--muted)", fontSize: 12 }}>{data.owner.email}</small>
              </div>
              <span className="p2-pill">Admin</span>
            </div>
          </section>
        </div>

        <aside className="p2-panel p2-help">
          <h2 style={{ marginTop: 0 }}>Verification</h2>
          <div
            className={`e10-verify-banner ${company.verified ? "is-verified" : "is-pending"}`}
          >
            {company.verified ? <CheckCircle2 size={16} /> : <Clock size={16} />}
            <span>
              {company.verified
                ? `Verified${company.meta.decided_at ? ` on ${new Date(company.meta.decided_at).toLocaleDateString("en-NG")}` : ""}`
                : verificationStatus === "pending"
                  ? "Submitted — under review"
                  : verificationStatus === "info_requested"
                    ? "Action needed — update details"
                    : verificationStatus === "rejected"
                      ? "Rejected — review note"
                      : "Not yet submitted"}
            </span>
          </div>

          <ul className="e10-verify-list">
            <li>
              <span>CAC certificate</span>
              <span className={`e10-pill ${company.meta.cac_certificate ? "is-ok" : ""}`}>
                {company.verified
                  ? "Approved"
                  : company.meta.cac_certificate
                    ? "Uploaded"
                    : "Pending"}
              </span>
            </li>
            <li>
              <span>RC number on CAC register</span>
              <span className={`e10-pill ${draft.rc_number ? "is-ok" : ""}`}>
                {company.verified ? "Matches" : draft.rc_number ? "Submitted" : "Missing"}
              </span>
            </li>
            <li>
              <span>Letter of authorisation</span>
              <span className={`e10-pill ${company.meta.auth_letter ? "is-ok" : ""}`}>
                {company.verified && company.meta.auth_letter
                  ? "Approved"
                  : company.meta.auth_letter
                    ? "Uploaded"
                    : "Optional"}
              </span>
            </li>
          </ul>

          <p>
            If your company name or RC number changes, we&apos;ll ask you to verify again. Your
            vacancies stay live in the meantime.
          </p>

          <button
            type="button"
            className="me-inline-link"
            style={{ border: 0, background: "none", padding: 0, cursor: "pointer", fontSize: 12 }}
            onClick={() => setMode("verification_step2")}
          >
            <FileText size={13} /> Open registration &amp; verification flow
          </button>
        </aside>
      </div>
    </div>
  );
}
