import { useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { UploadCloud, ShieldCheck, FileText, CheckCircle2, Plus, X } from "lucide-react";
import { uploadCv, extractCv, saveProfile, updateSeekerVisibility } from "@/lib/profile.functions";
import { profileOptions, skillsOptions } from "@/lib/phase-two.queries";
import {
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

export function ProfileEditor() {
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
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();

  const upload = useServerFn(uploadCv);
  const extract = useServerFn(extractCv);
  const save = useServerFn(saveProfile);
  const setVisibilityFn = useServerFn(updateSeekerVisibility);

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
        setCvError("");
        setFormError("");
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
        setNote(`CV extracted. ${detail}`);
        toast.success("CV extracted", { description: detail });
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

  return (
    <>
      <div className="p2-heading">
        <div>
          <p className="eyebrow">YOUR PROFESSIONAL STORY</p>
          <h1>Your profile</h1>
          <p>Bring your experience together. You stay in control of every detail.</p>
        </div>
        <span className="recruit-badge">
          <ShieldCheck size={15} />
          Private CV storage
        </span>
      </div>
      <div className="p2-profile-layout">
        <div>
          <section className="p2-panel">
            <div className="e02-card-head">
              <h2>Profile visibility</h2>
              <span
                className={`me-essentials-pill ${
                  visibility === "public"
                    ? "me-essentials-ok"
                    : visibility === "hidden"
                      ? "me-essentials-warn"
                      : "a04-pill-info"
                }`}
              >
                {visibility === "public"
                  ? "Visible to employers"
                  : visibility === "hidden"
                    ? "Hidden"
                    : "Only on apply"}
              </span>
            </div>
            <p>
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
                    hint: "No employer can find or view your profile. Existing applications stay open.",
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
            <div className="j10-vis-summary">
              <strong>What employers can see now</strong>
              <p>
                {visibility === "public"
                  ? "Verified employers can see your headline, skills, experience and education in recommended candidates."
                  : visibility === "hidden"
                    ? "Your job search is paused. Nobody can discover your profile in searches."
                    : "Nobody, until you apply. Then that employer sees your profile and CV."}
              </p>
            </div>
          </section>

          <section className="p2-panel">
            <h2>Your CV</h2>
            <div
              className="p2-drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void choose(e.dataTransfer.files[0]);
              }}
            >
              <UploadCloud size={30} />
              <strong>Drag and drop your CV here</strong>
              <p>PDF or DOCX · Up to 5 MB</p>
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                {uploadMutation.isPending ? "Uploading…" : resume ? "Replace CV" : "Choose CV"}
              </button>
              <input
                ref={input}
                aria-label="Upload CV"
                type="file"
                hidden
                accept={`${PDF_MIME},${DOCX_MIME},.pdf,.docx`}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  void choose(file);
                }}
              />
            </div>
            {resume && (
              <div className="p2-cv">
                <FileText size={20} />
                <div>
                  <strong>{resume.file_name}</strong>
                  <small>{resume.reviewed_at ? "Reviewed" : "Not yet reviewed"}</small>
                </div>
              </div>
            )}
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

          <form
            noValidate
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
              <section className="p2-panel">
                <h2>Review &amp; Correct</h2>
                <p>
                  Check all sections before saving. This replaces the current profile sections, but
                  never saves automatically.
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

              <section className="p2-panel">
                <h2>Skills</h2>
                <p>
                  Pick from standard skills for synonym-aware matching, or type any unlisted skill
                  and add it as a custom skill.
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
                <div className="p2-actions">
                  <Field label="Add a skill">
                    <input
                      list="standard-skills"
                      value={skill}
                      placeholder="Search standard skills or type a custom skill"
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
                  <button type="button" className="button button-secondary" onClick={addSkill}>
                    <Plus size={15} />
                    Add skill
                  </button>
                </div>
              </section>

              <ProfileSections draft={draft} onChange={update} />

              <section className="p2-panel">
                <label className="p2-check">
                  <input
                    type="checkbox"
                    checked={reviewed}
                    onChange={(e) => setReviewed(e.target.checked)}
                  />
                  I have reviewed and corrected all my profile details.
                </label>
                <button type="submit" className="button button-primary" disabled={!reviewed}>
                  {saving.isPending ? "Saving…" : "Save reviewed profile"}
                  <CheckCircle2 size={16} />
                </button>
                <Message error={formError || saving.error} />
              </section>
            </fieldset>
          </form>
        </div>

        <aside className="p2-panel p2-help">
          <ShieldCheck size={24} />
          <h2>Your details, your decision</h2>
          <p>
            AI helps you get started. It can make mistakes, so review dates, qualifications and
            experience carefully.
          </p>
          <hr />
          <h3>How it works</h3>
          <ol>
            <li>Upload privately</li>
            <li>Extract or enter manually</li>
            <li>Review and correct</li>
            <li>Confirm and save</li>
          </ol>
          <p>
            Your original CV stays separate from your profile. Replacing a CV does not silently
            change saved details.
          </p>
        </aside>
      </div>
    </>
  );
}
