import { useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  CheckCircle2,
  LogOut,
  Plus,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  uploadCv,
  extractCv,
  saveProfile,
  updateSeekerVisibility,
  updateSeekerContactPrefs,
} from "@/lib/profile.functions";
import { profileOptions, skillsOptions } from "@/lib/phase-two.queries";
import {
  DOC_MIME,
  DOCX_MIME,
  PDF_MIME,
  formatZodIssue,
  normalizeAndDedupeSkills,
  profileSchema,
  resolveCanonicalSkill,
  validateCvMeta,
  validateCvSignature,
  type ProfileDraft,
} from "@/lib/phase-two";
import { Field, Message } from "./PhaseTwoFields";
import { ProfileSections } from "./ProfileSections";

export function ProfileEditor({ accountEmail }: { accountEmail?: string } = {}) {
  const { data: loaded } = useSuspenseQuery(profileOptions());
  const { data: skills } = useSuspenseQuery(skillsOptions());
  const [draft, setDraft] = useState<ProfileDraft>(loaded.profile);
  const [resume, setResume] = useState(loaded.resume);
  const [visibility, setVisibility] = useState<"public" | "employers_on_apply" | "hidden">(
    "visibility" in loaded && loaded.visibility ? loaded.visibility : "employers_on_apply",
  );
  const [reviewed, setReviewed] = useState(false);
  const [consent, setConsent] = useState(false);
  const [note, setNote] = useState("");
  const [cvError, setCvError] = useState("");
  const [formError, setFormError] = useState("");
  const [skill, setSkill] = useState("");
  const loadedContact =
    "contact" in loaded && loaded.contact && typeof loaded.contact === "object"
      ? (loaded.contact as { phone?: string; salary_expectation?: string })
      : {};
  const [phone, setPhone] = useState(loadedContact.phone ?? "");
  const [salaryExpectation, setSalaryExpectation] = useState(
    loadedContact.salary_expectation ?? "",
  );
  const [cvFullName, setCvFullName] = useState("");
  const [editingSections, setEditingSections] = useState(
    () => loaded.profile.experience.length === 0 && loaded.profile.education.length === 0,
  );
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();

  const upload = useServerFn(uploadCv);
  const extract = useServerFn(extractCv);
  const save = useServerFn(saveProfile);
  const setVisibilityFn = useServerFn(updateSeekerVisibility);
  const setContactFn = useServerFn(updateSeekerContactPrefs);

  const contactMutation = useMutation({
    mutationFn: setContactFn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Contact details saved");
    },
    onError: (err) => {
      toast.error("Could not save contact details", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const visibilityMutation = useMutation({
    mutationFn: setVisibilityFn,
    onSuccess: async (res) => {
      setVisibility(res.visibility);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["profile"] }),
        qc.invalidateQueries({ queryKey: ["seeker", "overview"] }),
      ]);
      const label =
        res.visibility === "public"
          ? "Visible to employers"
          : res.visibility === "hidden"
            ? "Profile hidden"
            : "Only employers you apply to";
      toast.success("Visibility updated", { description: label });
    },
    onError: (err) => {
      toast.error("Could not update visibility", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: upload,
    onSuccess: (r) => {
      setResume(r);
      setCvError("");
      const msg = "CV uploaded privately. Choose AI extraction or enter your details manually.";
      setNote(msg);
      toast.success("CV uploaded", { description: r.file_name });
      setReviewed(false);
      void qc.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not upload your CV.";
      setCvError(msg);
      toast.error("CV upload failed", { description: msg });
    },
  });

  const extraction = useMutation({
    mutationFn: extract,
    onSuccess: (r) => {
      if (r.profile) {
        const extracted = r.profile;
        const canonicalSkills = normalizeAndDedupeSkills(extracted.skills, skills);
        setDraft((prev) => ({
          ...prev,
          headline: extracted.headline ?? prev.headline,
          summary: extracted.summary ?? prev.summary,
          location: extracted.location ?? prev.location,
          education: extracted.education,
          experience: extracted.experience,
          certifications: extracted.certifications,
          projects: extracted.projects,
          skills: canonicalSkills,
        }));
        if ("contact" in r && r.contact && typeof r.contact === "object") {
          const c = r.contact as { full_name?: string | null; phone?: string | null };
          if (typeof c.phone === "string" && !phone.trim()) {
            setPhone(c.phone);
          }
          if (typeof c.full_name === "string" && c.full_name.trim()) {
            setCvFullName(c.full_name.trim());
          }
        }
        setCvError("");
        setFormError("");
        setEditingSections(true);
        const parts: string[] = [];
        if (extracted.headline) parts.push("headline");
        if (extracted.summary) parts.push("summary");
        if (extracted.experience.length) parts.push(`${extracted.experience.length} roles`);
        if (extracted.education.length) parts.push(`${extracted.education.length} education`);
        if (canonicalSkills.length) parts.push(`${canonicalSkills.length} skills`);
        const detail =
          parts.length > 0
            ? `Captured ${parts.join(", ")}. Review every section before saving.`
            : "Review every section and add anything that could not be detected.";
        const prefix = r.source === "local" ? "Draft extracted from CV text." : "CV extracted with AI.";
        setNote(r.notice ? `${prefix} ${r.notice}` : `${prefix} ${detail}`);
        toast.success(r.source === "local" ? "Draft extracted from CV" : "CV extracted", {
          description: r.notice ?? detail,
        });
      } else {
        const msg = r.error ?? "We could not read this CV. Enter your details manually.";
        setNote(msg);
        toast.warning("Extraction incomplete", { description: msg });
      }
      setReviewed(false);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not extract details from your CV.";
      setCvError(msg);
      toast.error("CV extraction failed", { description: msg });
    },
  });

  const saving = useMutation({
    mutationFn: save,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["profile"] });
      await qc.invalidateQueries({ queryKey: ["matches", "seeker"] });
      setFormError("");
      const msg = "Profile saved. Your reviewed details are ready for matching.";
      setNote(msg);
      toast.success("Profile saved", {
        description: "Your reviewed details and skills are now active for job matching.",
      });
      setReviewed(false);
      if (draft.experience.length > 0 || draft.education.length > 0) {
        setEditingSections(false);
      }
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not save your profile.";
      setFormError(msg);
      toast.error("Could not save profile", { description: msg });
    },
  });

  const busy = uploadMutation.isPending || extraction.isPending || saving.isPending;

  async function choose(file: File | undefined) {
    if (!file || busy) return;
    setCvError("");
    setConsent(false);
    setNote("");
    try {
      validateCvMeta(file);
      validateCvSignature(new Uint8Array(await file.slice(0, 5).arrayBuffer()), file.type);
      const f = new FormData();
      f.set("file", file);
      uploadMutation.mutate({ data: f });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Invalid CV file.";
      setCvError(msg);
      toast.error("Invalid CV file", { description: msg });
    }
  }

  function update(next: ProfileDraft) {
    setDraft(next);
    setReviewed(false);
    setNote("");
  }

  function addSkill() {
    const trimmed = skill.trim().replace(/\s+/g, " ");
    if (!trimmed) {
      const msg = "Type a skill name to add it.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    const canonical = resolveCanonicalSkill(trimmed, skills);
    const skillToAdd = canonical ?? trimmed;
    if (draft.skills.some((existing) => existing.toLowerCase() === skillToAdd.toLowerCase())) {
      const msg = `${skillToAdd} is already on your profile.`;
      setFormError(msg);
      toast.info(msg);
      return;
    }
    if (draft.skills.length >= 100) {
      const msg = "You can list up to 100 skills.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    setFormError("");
    update({ ...draft, skills: [...draft.skills, skillToAdd] });
    setSkill("");
    toast.success(
      canonical ? `Added standard skill: ${skillToAdd}` : `Added custom skill: ${skillToAdd}`,
      {
        description: canonical
          ? "Matched to the standard taxonomy for synonym-aware scoring."
          : "Saved on your profile and included in matching.",
      },
    );
  }

  function isStandardSkill(skillName: string) {
    return resolveCanonicalSkill(skillName, skills) !== null;
  }

  const totalYears = Math.round(
    draft.experience.reduce((sum, row) => sum + (Number.isFinite(row.years) ? row.years : 0), 0),
  );
  const strengthChecks = [
    Boolean(draft.headline.trim()),
    Boolean(draft.summary.trim()),
    Boolean(draft.location.trim()),
    draft.skills.length > 0,
    draft.experience.length > 0,
    draft.education.length > 0,
    Boolean(resume),
  ];
  const strengthPct = Math.round(
    (strengthChecks.filter(Boolean).length / strengthChecks.length) * 100,
  );
  const nextTip = !resume
    ? "Upload your CV to reach stronger matches."
    : !draft.headline.trim()
      ? "Add a headline to reach 100%."
      : draft.skills.length === 0
        ? "Add skills from your CV or search below."
        : draft.experience.length === 0
          ? "Add at least one work experience entry."
          : draft.education.length === 0
            ? "Add your education background."
            : !draft.summary.trim()
              ? "Add a short professional summary."
              : "Your profile is ready for matching.";

  const visibilityLabel =
    visibility === "public"
      ? "Visible to employers"
      : visibility === "hidden"
        ? "Profile hidden"
        : "Visible only to employers you apply to";

  const accountName =
    "full_name" in loaded && typeof loaded.full_name === "string"
      ? loaded.full_name.trim()
      : "";
  const emailPrefix = accountEmail ? (accountEmail.split("@")[0] ?? "").trim() : "";
  const displayName = cvFullName || accountName || emailPrefix || "Your profile";
  const nameWords = displayName.split(/\s+/).filter(Boolean);
  const avatarInitials =
    nameWords.length >= 2
      ? `${nameWords[0]?.[0] ?? ""}${nameWords[nameWords.length - 1]?.[0] ?? ""}`.toUpperCase()
      : displayName.slice(0, 2).toUpperCase();

  return (
    <div className="j10-page">
      {/* J10 Hero Card */}
      <section className="j10-hero" aria-label="Profile summary">
        <div className="j10-hero-main">
          <div className="j10-avatar" aria-hidden="true">
            {avatarInitials}
          </div>
          <div className="j10-hero-copy">
            <h1>{displayName}</h1>
            <p className="j10-hero-sub">
              {draft.headline.trim() || "Add your professional headline"}
              {totalYears > 0 ? ` · ${totalYears} ${totalYears === 1 ? "year" : "years"}' experience` : ""}
            </p>
            <p className="j10-hero-meta">
              {[draft.location.trim() || "Location not set", accountEmail].filter(Boolean).join(" · ")}
            </p>
            <span
              className={`j10-vis-badge${
                visibility === "public"
                  ? " is-public"
                  : visibility === "hidden"
                    ? " is-hidden"
                    : ""
              }`}
            >
              {visibilityLabel}
            </span>
          </div>
        </div>
        <div className="j10-strength-box">
          <div className="j10-strength-head">
            <strong>Profile strength</strong>
            <span>{strengthPct}%</span>
          </div>
          <div className="j10-strength-bar" role="progressbar" aria-valuenow={strengthPct} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${strengthPct}%` }} />
          </div>
          <small>{nextTip}</small>
        </div>
      </section>

      <div className="j10-layout">
        <div className="j10-main-col">
          {/* Your CV Card */}
          <section className="j10-card">
            <div className="j10-card-head">
              <h2>Your CV</h2>
              <span className="recruit-badge">
                <ShieldCheck size={14} />
                Private storage
              </span>
            </div>

            {resume ? (
              <div className="j10-cv-row">
                <div className="j10-cv-badge" aria-hidden="true">
                  {resume.file_name.toLowerCase().endsWith(".docx")
                    ? "DOCX"
                    : resume.file_name.toLowerCase().endsWith(".doc")
                      ? "DOC"
                      : "PDF"}
                </div>
                <div className="j10-cv-meta">
                  <strong>{resume.file_name}</strong>
                  <small>
                    {resume.reviewed_at ? "Reviewed · used for your matches" : "Uploaded · not yet reviewed"}
                  </small>
                </div>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  {uploadMutation.isPending ? "Uploading…" : "Replace CV"}
                </button>
              </div>
            ) : (
              <div
                className="p2-drop"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void choose(e.dataTransfer.files[0]);
                }}
              >
                <UploadCloud size={28} />
                <strong>Drag and drop your CV here</strong>
                <p>PDF, DOCX or DOC · Up to 5 MB</p>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  {uploadMutation.isPending ? "Uploading…" : "Choose CV"}
                </button>
              </div>
            )}

            <input
              ref={input}
              aria-label="Upload CV"
              type="file"
              hidden
              accept={`${PDF_MIME},${DOCX_MIME},${DOC_MIME},.pdf,.docx,.doc`}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                void choose(file);
              }}
            />

            <label className="p2-check">
              <input
                type="checkbox"
                checked={consent}
                disabled={busy}
                onChange={(e) => setConsent(e.target.checked)}
              />
              I agree to send this CV to the AI service to extract my professional details.
            </label>
            <div className="p2-actions">
              <button
                type="button"
                className="button button-primary"
                disabled={!resume || !consent || busy}
                onClick={() =>
                  resume && extraction.mutate({ data: { resumeId: resume.id, consent: true } })
                }
              >
                {extraction.isPending ? "Reading your CV…" : "Extract with AI"}
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => {
                  setNote("Manual entry selected. Complete and review the sections below.");
                  setReviewed(false);
                }}
              >
                Enter manually
              </button>
            </div>
            <Message error={cvError || uploadMutation.error || extraction.error} />
            {note && (
              <p className="p2-notice" role="status">
                {note}
              </p>
            )}
          </section>

          {/* Profile Visibility Card */}
          <section className="j10-card">
            <div className="j10-card-head">
              <h2>Profile visibility</h2>
            </div>
            <p className="j10-card-sub">
              Choose who can see your profile. Employers you apply to always see the details and CV
              you send them.
            </p>
            <div className="j10-vis-group" role="radiogroup" aria-label="Profile visibility">
              {(
                [
                  {
                    value: "public",
                    label: "Visible to employers",
                    hint: "Verified employers searching for candidates can discover your profile in matches.",
                  },
                  {
                    value: "employers_on_apply",
                    label: "Only employers I apply to",
                    hint: "Your profile stays out of searches. An employer sees it only after you apply.",
                  },
                  {
                    value: "hidden",
                    label: "Hidden",
                    hint: "No employer can find or view your profile, and your job search is paused.",
                  },
                ] as const
              ).map((opt) => {
                const selected = visibility === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={visibilityMutation.isPending}
                    className={`j10-vis-option${selected ? " is-selected" : ""}`}
                    onClick={() => visibilityMutation.mutate({ data: { visibility: opt.value } })}
                  >
                    <span className="j10-radio-dot" aria-hidden="true" />
                    <span>
                      <strong>{opt.label}</strong>
                      <small>{opt.hint}</small>
                    </span>
                  </button>
                );
              })}
            </div>
            {visibility === "hidden" && (
              <div className="j10-hidden-alert" role="status">
                Your job search is paused. You won&apos;t get new matches or invitations. Applications
                you already sent stay open.
              </div>
            )}
            <div className="j10-vis-summary">
              <strong>What employers can see now</strong>
              <p>
                {visibility === "public"
                  ? "Verified employers can see your headline, skills, experience and education in recommended candidates."
                  : visibility === "hidden"
                    ? "Nothing. Only employers you already applied to can still see the CV you sent them."
                    : "Nobody, until you apply. Then that employer sees your profile and CV."}
              </p>
            </div>
          </section>

          <form
            noValidate
            className="j10-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!reviewed) {
                toast.warning("Confirm your review first", {
                  description: "Tick the review checkbox before saving your profile.",
                });
                return;
              }
              const sanitizedDraft: ProfileDraft = {
                ...draft,
                experience: draft.experience.map((row) => ({
                  ...row,
                  end_date: row.is_current ? null : row.end_date,
                })),
              };
              const parsed = profileSchema.safeParse(sanitizedDraft);
              if (!parsed.success) {
                const msg = formatZodIssue(parsed.error);
                setFormError(msg);
                toast.error("Check your profile details", { description: msg });
                return;
              }
              setFormError("");
              saving.mutate({
                data: {
                  profile: parsed.data,
                  reviewed: true,
                  resumeId: resume?.id ?? null,
                  version: loaded.version,
                },
              });
            }}
          >
            <fieldset className="p2-editor" disabled={busy}>
              {/* Skills Card */}
              <section className="j10-card">
                <h2>Skills</h2>
                <p className="j10-card-sub">
                  Pick from standard skills for synonym-aware matching, or add any custom skill we
                  missed.
                </p>
                <div className="p2-chips">
                  {draft.skills.map((n) => {
                    const standard = isStandardSkill(n);
                    return (
                      <span
                        key={n}
                        className={standard ? "p2-chip-standard" : "p2-chip-custom"}
                      >
                        {n}
                        {!standard && <small className="p2-chip-tag">Custom</small>}
                        <button
                          type="button"
                          aria-label={`Remove ${n}`}
                          onClick={() =>
                            update({ ...draft, skills: draft.skills.filter((s) => s !== n) })
                          }
                        >
                          <X size={14} />
                        </button>
                      </span>
                    );
                  })}
                </div>
                <div className="j10-skill-add">
                  <Field label="Add a skill">
                    <input
                      list="standard-skills"
                      value={skill}
                      placeholder="Add a skill, e.g. Bloomberg Terminal"
                      onChange={(e) => setSkill(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addSkill();
                        }
                      }}
                    />
                    <datalist id="standard-skills">
                      {skills.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  </Field>
                  <button type="button" className="button j10-dark-btn" onClick={addSkill}>
                    <Plus size={15} />
                    Add skill
                  </button>
                </div>
                {(() => {
                  const existingLower = new Set(draft.skills.map((s) => s.toLowerCase()));
                  const suggestions = skills
                    .filter((s) => !existingLower.has(s.name.toLowerCase()))
                    .slice(0, 4);
                  if (suggestions.length === 0) return null;
                  return (
                    <div className="j10-suggest-row">
                      <small>Asked for in your matches:</small>
                      <div className="j10-suggest-pills">
                        {suggestions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className="j10-suggest-pill"
                            onClick={() => {
                              update({ ...draft, skills: [...draft.skills, s.name] });
                              toast.success(`Added ${s.name}`);
                            }}
                          >
                            + {s.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </section>

              {/* Headline / Location / Summary Card */}
              <section className="j10-card">
                <h2>Review &amp; Correct</h2>
                <p className="j10-card-sub">
                  Check all sections before saving. Extracted details never overwrite saved records
                  automatically.
                </p>
                <div className="p2-grid">
                  <Field label="Professional headline">
                    <input
                      value={draft.headline}
                      maxLength={4000}
                      placeholder="e.g. Senior Financial Analyst"
                      onChange={(e) => update({ ...draft, headline: e.target.value })}
                    />
                  </Field>
                  <Field label="Location">
                    <input
                      value={draft.location}
                      maxLength={4000}
                      placeholder="e.g. Lagos, Nigeria"
                      onChange={(e) => update({ ...draft, location: e.target.value })}
                    />
                  </Field>
                </div>
                <Field label="Professional summary">
                  <textarea
                    value={draft.summary}
                    placeholder="Summarise your experience, strengths and career focus."
                    onChange={(e) => update({ ...draft, summary: e.target.value })}
                  />
                </Field>
              </section>

              {editingSections ? (
                <ProfileSections draft={draft} onChange={update} />
              ) : (
                <>
                  {/* Compact J10 Work Experience Summary */}
                  <section className="j10-card">
                    <div className="j10-card-head">
                      <h2>Work experience</h2>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => setEditingSections(true)}
                      >
                        Edit
                      </button>
                    </div>
                    {draft.experience.length === 0 ? (
                      <p className="j10-card-sub" style={{ margin: 0 }}>
                        No work experience added yet.
                      </p>
                    ) : (
                      <div className="j10-summary-list">
                        {draft.experience.map((role, idx) => (
                          <div className="j10-exp-row" key={`${role.title}-${idx}`}>
                            <span className="j10-exp-monogram" aria-hidden="true">
                              {(role.company || role.title).slice(0, 2).toUpperCase()}
                            </span>
                            <div className="j10-exp-copy">
                              <strong>{role.title}</strong>
                              <span>
                                {[role.company, role.start_date ? `${role.start_date.slice(0, 7)} – ${role.is_current ? "Present" : (role.end_date ?? "").slice(0, 7) || "—"}` : null]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                              {role.description && (
                                <small>{role.description.split("\n")[0]}</small>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Compact J10 Education Summary */}
                  <section className="j10-card">
                    <div className="j10-card-head">
                      <h2>Education</h2>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => setEditingSections(true)}
                      >
                        Edit
                      </button>
                    </div>
                    {draft.education.length === 0 ? (
                      <p className="j10-card-sub" style={{ margin: 0 }}>
                        No education entries added yet.
                      </p>
                    ) : (
                      <div className="j10-summary-list">
                        {draft.education.map((edu, idx) => (
                          <div className="j10-edu-row" key={`${edu.institution}-${idx}`}>
                            <strong>
                              {[edu.degree, edu.field].filter(Boolean).join(", ") || edu.institution}
                            </strong>
                            <small>
                              {[edu.institution, edu.start_year && edu.end_year ? `${edu.start_year} – ${edu.end_year}` : edu.end_year ?? edu.start_year]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {(draft.certifications.length > 0 || draft.projects.length > 0) && (
                    <section className="j10-card">
                      <div className="j10-card-head">
                        <h2>Certifications &amp; projects</h2>
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => setEditingSections(true)}
                        >
                          Edit
                        </button>
                      </div>
                      <div className="j10-summary-list">
                        {draft.certifications.map((c, idx) => (
                          <div className="j10-edu-row" key={`cert-${idx}`}>
                            <strong>{c.name}</strong>
                            <small>{[c.issuer, c.year].filter(Boolean).join(" · ") || "Certification"}</small>
                          </div>
                        ))}
                        {draft.projects.map((p, idx) => (
                          <div className="j10-edu-row" key={`proj-${idx}`}>
                            <strong>{p.name}</strong>
                            {p.description && <small>{p.description}</small>}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}

              <section className="j10-card">
                <label className="p2-check">
                  <input
                    type="checkbox"
                    checked={reviewed}
                    onChange={(e) => setReviewed(e.target.checked)}
                  />
                  I have reviewed and corrected all my profile details.
                </label>
                <div style={{ marginTop: 14 }}>
                  <button type="submit" className="button button-primary" disabled={!reviewed}>
                    {saving.isPending ? "Saving…" : "Save reviewed profile"}
                    <CheckCircle2 size={16} />
                  </button>
                </div>
                <Message error={formError || saving.error} />
              </section>
            </fieldset>
          </form>
        </div>

        {/* J10 Right Sidebar */}
        <aside className="j10-side-col">
          <section className="j10-card">
            <h2 className="j10-side-title">My job search</h2>
            <dl className="j10-side-dl">
              <div>
                <dt>Headline</dt>
                <dd>{draft.headline.trim() || "Not set yet"}</dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>{draft.location.trim() || "Not set yet"}</dd>
              </div>
              <div>
                <dt>Experience</dt>
                <dd>
                  {totalYears > 0
                    ? `${totalYears} ${totalYears === 1 ? "year" : "years"}`
                    : `${draft.experience.length} ${draft.experience.length === 1 ? "role" : "roles"}`}
                </dd>
              </div>
              <div>
                <dt>Skills</dt>
                <dd>{draft.skills.length} added</dd>
              </div>
            </dl>
            <Link to="/seeker/matches" className="button j10-dark-btn j10-full-btn">
              Find matches <ArrowRight size={15} />
            </Link>
          </section>

          <section className="j10-card">
            <h2 className="j10-side-title">Contact details</h2>
            <div className="j10-contact-form">
              {accountEmail && (
                <div className="j10-email-row">
                  <span>Email</span>
                  <strong>{accountEmail}</strong>
                </div>
              )}
              <label className="j02-field">
                <span>Phone number</span>
                <input
                  type="tel"
                  value={phone}
                  maxLength={40}
                  placeholder="+234 800 000 0000"
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
              <label className="j02-field">
                <span>Salary expectation</span>
                <input
                  type="text"
                  value={salaryExpectation}
                  maxLength={80}
                  placeholder="e.g. ₦450k – ₦650k / month"
                  onChange={(e) => setSalaryExpectation(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="button button-secondary j10-full-btn"
                style={{ marginTop: 4 }}
                disabled={contactMutation.isPending}
                onClick={() =>
                  contactMutation.mutate({
                    data: { phone, salary_expectation: salaryExpectation },
                  })
                }
              >
                {contactMutation.isPending ? "Saving…" : "Save contact details"}
              </button>
            </div>
          </section>

          <section className="j10-card">
            <div className="j10-card-head">
              <h2 className="j10-side-title">Your details, your decision</h2>
              <ShieldCheck size={18} style={{ color: "var(--teal-dark)" }} aria-hidden="true" />
            </div>
            <p className="j10-card-sub" style={{ marginBottom: 10 }}>
              AI helps you get started, but can make mistakes. Review dates, skills and
              qualifications before saving.
            </p>
            <ol className="j10-steps">
              <li>Upload CV privately</li>
              <li>Extract or enter manually</li>
              <li>Review and correct</li>
              <li>Confirm and save</li>
            </ol>
          </section>

          <div className="j10-logout-card">
            <button
              type="button"
              className="button button-secondary j10-logout-btn"
              disabled={busy}
              onClick={async () => {
                await qc.cancelQueries();
                qc.clear();
                await supabase.auth.signOut();
                window.location.assign("/auth");
              }}
            >
              <LogOut size={16} aria-hidden="true" />
              Log out
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
