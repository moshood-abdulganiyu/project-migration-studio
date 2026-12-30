import { useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { UploadCloud, ShieldCheck, FileText, CheckCircle2, Plus, X } from "lucide-react";
import { getProfile, getSkills, uploadCv, extractCv, saveProfile } from "@/lib/profile.functions";
import { profileOptions, skillsOptions } from "@/lib/phase-two.queries";
import {
  validateCvMeta,
  validateCvSignature,
  PDF_MIME,
  DOCX_MIME,
  type ProfileDraft,
} from "@/lib/phase-two";
import { Field, Message } from "./PhaseTwoFields";
import { ProfileSections } from "./ProfileSections";
export function ProfileEditor() {
  const { data: loaded } = useSuspenseQuery(profileOptions());
  const { data: skills } = useSuspenseQuery(skillsOptions());
  const [draft, setDraft] = useState<ProfileDraft>(loaded.profile);
  const [resume, setResume] = useState(loaded.resume);
  const [reviewed, setReviewed] = useState(false);
  const [consent, setConsent] = useState(false);
  const [note, setNote] = useState("");
  const [localError, setLocalError] = useState("");
  const [skill, setSkill] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const upload = useServerFn(uploadCv),
    extract = useServerFn(extractCv),
    save = useServerFn(saveProfile);
  const uploadMutation = useMutation({
    mutationFn: upload,
    onSuccess: (r) => {
      setResume(r);
      setNote("CV uploaded privately. Choose AI extraction or enter your details manually.");
      setReviewed(false);
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });
  const extraction = useMutation({
    mutationFn: extract,
    onSuccess: (r) => {
      if (r.profile) {
        const canonical = r.profile.skills.map(
          (n) => skills.find((s) => s.name.toLowerCase() === n.toLowerCase() || s.synonyms.some(alias => alias.toLowerCase() === n.toLowerCase()))?.name ?? n,
        );
        setDraft((d) => ({ ...d, ...r.profile!, skills: canonical }));
        setNote("CV extracted. Review every section and correct anything we missed.");
      } else setNote(r.error ?? "Use manual entry.");
      setReviewed(false);
    },
  });
  const saving = useMutation({
    mutationFn: save,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["profile"] });
      setNote("Profile saved. Your reviewed details are ready.");
      setReviewed(false);
    },
  });
  const busy = uploadMutation.isPending || extraction.isPending || saving.isPending;
  async function choose(file: File | undefined) {
    if (!file || busy) return;
    setLocalError("");
    setConsent(false);
    setNote("");
    try {
      validateCvMeta(file);
      validateCvSignature(new Uint8Array(await file.slice(0, 5).arrayBuffer()), file.type);
      const f = new FormData();
      f.set("file", file);
      uploadMutation.mutate({ data: f });
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "Invalid CV.");
    }
  }
  function update(next: ProfileDraft) {
    setDraft(next);
    setReviewed(false);
    setNote("");
  }
  const unknown = draft.skills.filter((n) => !skills.some((s) => s.name === n));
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
                onChange={(e) => void choose(e.target.files?.[0])}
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
                className="button button-primary"
                disabled={!resume || !consent || busy}
                onClick={() =>
                  resume && extraction.mutate({ data: { resumeId: resume.id, consent: true } })
                }
              >
                {extraction.isPending ? "Reading your CV…" : "Extract with AI"}
              </button>
              <button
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
            <Message error={localError || uploadMutation.error || extraction.error} />
          </section>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!reviewed) return;
              saving.mutate({
                data: {
                  profile: draft,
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
                      onChange={(e) => update({ ...draft, headline: e.target.value })}
                    />
                  </Field>
                  <Field label="Location">
                    <input
                      value={draft.location}
                      maxLength={4000}
                      onChange={(e) => update({ ...draft, location: e.target.value })}
                    />
                  </Field>
                </div>
                <Field label="Professional summary">
                  <textarea
                    value={draft.summary}
                    onChange={(e) => update({ ...draft, summary: e.target.value })}
                  />
                </Field>
              </section>
              <section className="p2-panel">
                <h2>Skills</h2>
                <p>Choose standard skills so your profile can be matched consistently.</p>
                <div className="p2-chips">
                  {draft.skills.map((n) => (
                    <span key={n}>
                      {n}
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
                  ))}
                </div>
                <div className="p2-actions">
                  <Field label="Add a skill">
                    <input
                      list="standard-skills"
                      value={skill}
                      onChange={(e) => setSkill(e.target.value)}
                    />
                    <datalist id="standard-skills">
                      {skills.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  </Field>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      if (skills.some((s) => s.name === skill) && !draft.skills.includes(skill)) {
                        update({ ...draft, skills: [...draft.skills, skill] });
                        setSkill("");
                      } else setLocalError("Choose a skill from the standard list.");
                    }}
                  >
                    <Plus size={15} />
                    Add skill
                  </button>
                </div>
                {unknown.length > 0 && (
                  <p className="p2-error">
                    Replace or remove unrecognised skills before saving: {unknown.join(", ")}.
                  </p>
                )}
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
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={!reviewed || unknown.length > 0}
                >
                  {saving.isPending ? "Saving…" : "Save reviewed profile"}
                  <CheckCircle2 size={16} />
                </button>
                <Message error={saving.error} />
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
      {note && (
        <p className="p2-notice" role="status">
          {note}
        </p>
      )}
    </>
  );
}
