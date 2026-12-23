import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FileUp,
  LoaderCircle,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  DOCX_MIME,
  emptyProfile,
  PDF_MIME,
  profileSchema,
  type ExtractedProfile,
  type ProfileDraft,
  validateCvMeta,
  validateCvSignature,
} from "@/lib/phase-two";
import { extractCv, getProfile, getSkills, saveProfile, uploadCv } from "@/lib/profile.functions";

type LoaderData = {
  profile: Awaited<ReturnType<typeof getProfile>>;
  skills: Awaited<ReturnType<typeof getSkills>>;
};
type SkillOption = LoaderData["skills"][number];
type EducationRecord = ProfileDraft["education"][number];
type ExperienceRecord = ProfileDraft["experience"][number];
type CertificationRecord = ProfileDraft["certifications"][number];
type ProjectRecord = ProfileDraft["projects"][number];

function toDraft(profile: LoaderData["profile"]["profile"]): ProfileDraft {
  return {
    ...emptyProfile(),
    ...profile,
    education: profile.education.map((record) => ({ ...record })),
    experience: profile.experience.map((record) => ({ ...record })),
    certifications: profile.certifications.map((record) => ({ ...record })),
    projects: profile.projects.map((record) => ({ ...record })),
    skills: [...profile.skills],
  };
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase();
}

function mapExtractedSkills(extracted: ExtractedProfile, skills: SkillOption[]) {
  const aliases = new Map<string, string>();
  for (const skill of skills) {
    aliases.set(normalize(skill.name), skill.name);
    for (const synonym of skill.synonyms) {
      aliases.set(normalize(synonym), skill.name);
    }
  }

  const selected = new Set<string>();
  const unmatched: string[] = [];
  for (const value of extracted.skills) {
    const skill = aliases.get(normalize(value));
    if (skill) selected.add(skill);
    else if (!unmatched.some((item) => normalize(item) === normalize(value))) {
      unmatched.push(value);
    }
  }

  return { skills: [...selected], unmatched };
}

function optionalNumber(value: string) {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function SeekerProfilePage({ initialData }: { initialData: LoaderData }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const hasDraftEdits = useRef(false);
  const [draft, setDraft] = useState(() => toDraft(initialData.profile.profile));
  const [version, setVersion] = useState(initialData.profile.version);
  const [resumeId, setResumeId] = useState<string | null>(initialData.profile.resume?.id ?? null);
  const [resumeName, setResumeName] = useState(initialData.profile.resume?.file_name ?? "");
  const [unmatchedSkills, setUnmatchedSkills] = useState<string[]>([]);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [aiConsent, setAiConsent] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [extractMessage, setExtractMessage] = useState("");
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    if (hasDraftEdits.current) return;

    setDraft(toDraft(initialData.profile.profile));
    setVersion(initialData.profile.version);
    setResumeId(initialData.profile.resume?.id ?? null);
    setResumeName(initialData.profile.resume?.file_name ?? "");
    setReviewConfirmed(false);
  }, [initialData]);

  function updateDraft(update: (current: ProfileDraft) => ProfileDraft) {
    hasDraftEdits.current = true;
    setDraft(update);
    setReviewConfirmed(false);
    setSaveMessage("");
  }

  async function handleUpload(file: File | undefined) {
    if (!file) return;
    setUploadError("");
    setExtractMessage("");
    setAiConsent(false);

    try {
      validateCvMeta(file);
      validateCvSignature(new Uint8Array(await file.arrayBuffer()), file.type);

      setIsUploading(true);
      const formData = new FormData();
      formData.append("file", file);
      const resume = await uploadCv({ data: formData });
      setResumeId(resume.id);
      setResumeName(resume.file_name);
      setExtractMessage(
        "Your CV is stored privately. Choose whether to use AI extraction or enter your details yourself.",
      );
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not upload this CV.");
    } finally {
      setIsUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function handleExtract() {
    if (!resumeId || !aiConsent) return;
    setIsExtracting(true);
    setExtractMessage("");
    setUploadError("");

    try {
      const result = await extractCv({
        data: { resumeId, consent: true },
      });
      if (!result.profile) {
        setExtractMessage(
          result.error ?? "We could not extract details. Enter your profile information below.",
        );
        return;
      }

      const mapped = mapExtractedSkills(result.profile, initialData.skills);
      updateDraft((current) => ({
        ...current,
        ...result.profile,
        skills: mapped.skills,
      }));
      setUnmatchedSkills(mapped.unmatched);
      setExtractMessage(
        "Your CV details are ready. Please review and correct every section before saving.",
      );
    } catch (error) {
      setExtractMessage(
        error instanceof Error
          ? error.message
          : "CV extraction failed. Enter your details manually instead.",
      );
    } finally {
      setIsExtracting(false);
    }
  }

  async function handleSave() {
    setSaveMessage("");
    if (!reviewConfirmed) {
      setSaveMessage("Review the details and confirm before saving.");
      return;
    }

    const validation = profileSchema.safeParse(draft);
    if (!validation.success) {
      setSaveMessage(validation.error.issues[0]?.message ?? "Check your profile details.");
      return;
    }

    setIsSaving(true);
    try {
      await saveProfile({
        data: {
          profile: validation.data,
          reviewed: true,
          resumeId,
          version,
        },
      });
      setSaveMessage("Your reviewed profile has been saved.");
      setReviewConfirmed(false);
      const refreshed = await getProfile();
      setVersion(refreshed.version);
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : "Could not save your profile.");
    } finally {
      setIsSaving(false);
    }
  }

  function updateEducation(index: number, patch: Partial<EducationRecord>) {
    updateDraft((current) => ({
      ...current,
      education: current.education.map((record, row) =>
        row === index ? { ...record, ...patch } : record,
      ),
    }));
  }

  function updateExperience(index: number, patch: Partial<ExperienceRecord>) {
    updateDraft((current) => ({
      ...current,
      experience: current.experience.map((record, row) =>
        row === index ? { ...record, ...patch } : record,
      ),
    }));
  }

  function updateCertification(index: number, patch: Partial<CertificationRecord>) {
    updateDraft((current) => ({
      ...current,
      certifications: current.certifications.map((record, row) =>
        row === index ? { ...record, ...patch } : record,
      ),
    }));
  }

  function updateProject(index: number, patch: Partial<ProjectRecord>) {
    updateDraft((current) => ({
      ...current,
      projects: current.projects.map((record, row) =>
        row === index ? { ...record, ...patch } : record,
      ),
    }));
  }

  return (
    <div className="phase-content">
      <header className="phase-page-header">
        <div>
          <p className="eyebrow">YOUR PROFESSIONAL PROFILE</p>
          <h1>Tell your story.</h1>
          <p>
            Add your experience and skills. You stay in control of every detail shared with
            employers.
          </p>
        </div>
        <span className="phase-private-badge">
          <ShieldCheck size={16} /> Private to your account
        </span>
      </header>

      <section className="phase-card cv-card" aria-labelledby="cv-upload-title">
        <div className="phase-card-heading">
          <span className="phase-icon">
            <FileUp size={19} />
          </span>
          <div>
            <h2 id="cv-upload-title">Start with your CV</h2>
            <p>PDF or DOCX, up to 5 MB. Your file stays in private storage.</p>
          </div>
        </div>

        <div
          className={`cv-dropzone${isDragging ? " is-dragging" : ""}`}
          onDragEnter={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            const nextTarget = event.relatedTarget;
            if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
              setIsDragging(false);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            void handleUpload(event.dataTransfer.files[0]);
          }}
        >
          <span className="cv-dropzone-icon">
            <FileText size={22} />
          </span>
          <div>
            <strong>Drop your CV here, or choose a file</strong>
            <span>Accepted formats: PDF and DOCX · 5 MB maximum</span>
          </div>
          <button
            type="button"
            className="button button-outline phase-upload-button"
            onClick={() => fileInput.current?.click()}
            disabled={isUploading}
          >
            {isUploading ? (
              <LoaderCircle className="phase-spinner" size={16} />
            ) : (
              <FileUp size={16} />
            )}
            {isUploading ? "Uploading…" : "Choose CV"}
          </button>
          <input
            ref={fileInput}
            className="visually-hidden"
            type="file"
            accept={`${PDF_MIME},${DOCX_MIME}`}
            onChange={(event) => void handleUpload(event.currentTarget.files?.[0])}
            aria-label="Choose a PDF or DOCX CV"
          />
        </div>

        {resumeName && (
          <div className="cv-current-file">
            <FileText size={17} />
            <span>
              <strong>{resumeName}</strong>
              <small>Stored securely in your private CV folder</small>
            </span>
            <CheckCircle2 size={17} aria-label="CV uploaded" />
          </div>
        )}

        {resumeId && (
          <div className="cv-consent">
            <label>
              <input
                type="checkbox"
                checked={aiConsent}
                onChange={(event) => setAiConsent(event.currentTarget.checked)}
              />
              <span>
                I agree to have this CV processed by AI to suggest profile details. I will review
                and correct the results before saving.
              </span>
            </label>
            <button
              type="button"
              className="button button-primary"
              onClick={() => void handleExtract()}
              disabled={!aiConsent || isExtracting}
            >
              {isExtracting ? (
                <LoaderCircle className="phase-spinner" size={16} />
              ) : (
                <Sparkles size={16} />
              )}
              {isExtracting ? "Reading your CV…" : "Extract details"}
            </button>
          </div>
        )}

        {uploadError && (
          <p className="phase-message error" role="alert">
            <AlertCircle size={16} />
            {uploadError}
          </p>
        )}
        {extractMessage && (
          <p className="phase-message info" role="status">
            {extractMessage}
          </p>
        )}
      </section>

      <section className="phase-card profile-editor" aria-labelledby="profile-details-title">
        <div className="phase-card-heading profile-editor-heading">
          <span className="phase-icon">
            <CheckCircle2 size={19} />
          </span>
          <div>
            <h2 id="profile-details-title">Review &amp; correct your profile</h2>
            <p>Complete this form yourself or correct the suggestions from your CV.</p>
          </div>
        </div>

        <div className="phase-form-grid">
          <ProfileField
            id="profile-headline"
            label="Professional headline"
            value={draft.headline}
            placeholder="e.g. Product designer focused on inclusive experiences"
            onChange={(headline) => updateDraft((current) => ({ ...current, headline }))}
          />
          <ProfileField
            id="profile-location"
            label="Location"
            value={draft.location}
            placeholder="e.g. Lagos, Nigeria"
            onChange={(location) => updateDraft((current) => ({ ...current, location }))}
          />
          <ProfileTextarea
            id="profile-summary"
            className="phase-form-wide"
            label="Professional summary"
            value={draft.summary}
            placeholder="A short introduction to your experience, strengths and goals."
            onChange={(summary) => updateDraft((current) => ({ ...current, summary }))}
          />
        </div>

        <section className="profile-section" aria-labelledby="profile-skills-title">
          <SectionHeading
            title="Skills"
            description="Choose standardised skills so employers can find your experience."
            titleId="profile-skills-title"
          />
          {unmatchedSkills.length > 0 && (
            <div className="phase-message warning">
              <AlertCircle size={16} />
              <span>
                We could not match these CV terms to the skills list:
                <strong> {unmatchedSkills.join(", ")}</strong>. Add the closest standard skill
                below, or dismiss these suggestions.
              </span>
              <button
                type="button"
                className="phase-message-action"
                onClick={() => setUnmatchedSkills([])}
              >
                Dismiss
              </button>
            </div>
          )}
          <div className="skill-picker">
            <label className="phase-field" htmlFor="profile-skill-picker">
              <span>Add a skill</span>
              <select
                id="profile-skill-picker"
                defaultValue=""
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (value) {
                    updateDraft((current) => ({
                      ...current,
                      skills: current.skills.includes(value)
                        ? current.skills
                        : [...current.skills, value],
                    }));
                  }
                  event.currentTarget.value = "";
                }}
              >
                <option value="">Select a standard skill</option>
                {initialData.skills.map((skill) => (
                  <option
                    value={skill.name}
                    key={skill.id}
                    disabled={draft.skills.includes(skill.name)}
                  >
                    {skill.name}
                  </option>
                ))}
              </select>
            </label>
            {draft.skills.length > 0 ? (
              <ul className="phase-skill-list" aria-label="Selected skills">
                {draft.skills.map((skill) => (
                  <li key={skill}>
                    {skill}
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((current) => ({
                          ...current,
                          skills: current.skills.filter((value) => value !== skill),
                        }))
                      }
                      aria-label={`Remove ${skill}`}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="phase-empty-hint">No skills added yet.</p>
            )}
          </div>
        </section>

        <section className="profile-section" aria-labelledby="profile-education-title">
          <SectionHeading
            title="Education"
            description="Add your academic and professional training."
            onAdd={() =>
              updateDraft((current) => ({
                ...current,
                education: [
                  ...current.education,
                  {
                    institution: "",
                    degree: null,
                    field: null,
                    start_year: null,
                    end_year: null,
                  },
                ],
              }))
            }
            titleId="profile-education-title"
          />
          {draft.education.map((record, index) => (
            <div className="phase-record" key={`education-${index}`}>
              <ProfileField
                id={`education-institution-${index}`}
                label="Institution"
                value={record.institution}
                onChange={(institution) => updateEducation(index, { institution })}
              />
              <ProfileField
                id={`education-degree-${index}`}
                label="Degree or qualification"
                value={record.degree ?? ""}
                onChange={(value) => updateEducation(index, { degree: value || null })}
              />
              <ProfileField
                id={`education-field-${index}`}
                label="Field of study"
                value={record.field ?? ""}
                onChange={(value) => updateEducation(index, { field: value || null })}
              />
              <ProfileField
                id={`education-start-${index}`}
                label="Start year"
                type="number"
                min={1900}
                max={2200}
                value={record.start_year?.toString() ?? ""}
                onChange={(value) => updateEducation(index, { start_year: optionalNumber(value) })}
              />
              <ProfileField
                id={`education-end-${index}`}
                label="End year"
                type="number"
                min={1900}
                max={2200}
                value={record.end_year?.toString() ?? ""}
                onChange={(value) => updateEducation(index, { end_year: optionalNumber(value) })}
              />
              <RemoveButton
                label="Remove education"
                onClick={() =>
                  updateDraft((current) => ({
                    ...current,
                    education: current.education.filter((_, row) => row !== index),
                  }))
                }
              />
            </div>
          ))}
          {draft.education.length === 0 && (
            <p className="phase-empty-hint">No education added yet.</p>
          )}
        </section>

        <section className="profile-section" aria-labelledby="profile-experience-title">
          <SectionHeading
            title="Experience"
            description="Describe your roles and what you accomplished."
            onAdd={() =>
              updateDraft((current) => ({
                ...current,
                experience: [
                  ...current.experience,
                  {
                    title: "",
                    company: null,
                    start_date: null,
                    end_date: null,
                    description: null,
                    years: 0,
                  },
                ],
              }))
            }
            titleId="profile-experience-title"
          />
          {draft.experience.map((record, index) => (
            <div className="phase-record" key={`experience-${index}`}>
              <ProfileField
                id={`experience-title-${index}`}
                label="Role title"
                value={record.title}
                onChange={(title) => updateExperience(index, { title })}
              />
              <ProfileField
                id={`experience-company-${index}`}
                label="Company"
                value={record.company ?? ""}
                onChange={(value) => updateExperience(index, { company: value || null })}
              />
              <ProfileField
                id={`experience-start-${index}`}
                label="Start date"
                type="date"
                value={record.start_date ?? ""}
                onChange={(value) => updateExperience(index, { start_date: value || null })}
              />
              <ProfileField
                id={`experience-end-${index}`}
                label="End date"
                type="date"
                value={record.end_date ?? ""}
                onChange={(value) => updateExperience(index, { end_date: value || null })}
              />
              <ProfileField
                id={`experience-years-${index}`}
                label="Years in role"
                type="number"
                min={0}
                max={80}
                step={0.5}
                value={record.years.toString()}
                onChange={(value) => updateExperience(index, { years: optionalNumber(value) ?? 0 })}
              />
              <ProfileTextarea
                id={`experience-description-${index}`}
                className="phase-form-wide"
                label="Description"
                value={record.description ?? ""}
                onChange={(value) => updateExperience(index, { description: value || null })}
              />
              <RemoveButton
                label="Remove experience"
                onClick={() =>
                  updateDraft((current) => ({
                    ...current,
                    experience: current.experience.filter((_, row) => row !== index),
                  }))
                }
              />
            </div>
          ))}
          {draft.experience.length === 0 && (
            <p className="phase-empty-hint">No experience added yet.</p>
          )}
        </section>

        <section className="profile-section" aria-labelledby="profile-certifications-title">
          <SectionHeading
            title="Certifications"
            description="Include relevant licences and certifications."
            onAdd={() =>
              updateDraft((current) => ({
                ...current,
                certifications: [...current.certifications, { name: "", issuer: null, year: null }],
              }))
            }
            titleId="profile-certifications-title"
          />
          {draft.certifications.map((record, index) => (
            <div className="phase-record phase-record-compact" key={`certification-${index}`}>
              <ProfileField
                id={`certification-name-${index}`}
                label="Certification"
                value={record.name}
                onChange={(name) => updateCertification(index, { name })}
              />
              <ProfileField
                id={`certification-issuer-${index}`}
                label="Issuing organisation"
                value={record.issuer ?? ""}
                onChange={(value) => updateCertification(index, { issuer: value || null })}
              />
              <ProfileField
                id={`certification-year-${index}`}
                label="Year"
                type="number"
                min={1900}
                max={2200}
                value={record.year?.toString() ?? ""}
                onChange={(value) => updateCertification(index, { year: optionalNumber(value) })}
              />
              <RemoveButton
                label="Remove certification"
                onClick={() =>
                  updateDraft((current) => ({
                    ...current,
                    certifications: current.certifications.filter((_, row) => row !== index),
                  }))
                }
              />
            </div>
          ))}
          {draft.certifications.length === 0 && (
            <p className="phase-empty-hint">No certifications added yet.</p>
          )}
        </section>

        <section className="profile-section" aria-labelledby="profile-projects-title">
          <SectionHeading
            title="Projects"
            description="Show a few projects that demonstrate your work."
            onAdd={() =>
              updateDraft((current) => ({
                ...current,
                projects: [...current.projects, { name: "", description: null }],
              }))
            }
            titleId="profile-projects-title"
          />
          {draft.projects.map((record, index) => (
            <div className="phase-record phase-record-compact" key={`project-${index}`}>
              <ProfileField
                id={`project-name-${index}`}
                label="Project name"
                value={record.name}
                onChange={(name) => updateProject(index, { name })}
              />
              <ProfileTextarea
                id={`project-description-${index}`}
                className="phase-form-wide"
                label="Project description"
                value={record.description ?? ""}
                onChange={(value) => updateProject(index, { description: value || null })}
              />
              <RemoveButton
                label="Remove project"
                onClick={() =>
                  updateDraft((current) => ({
                    ...current,
                    projects: current.projects.filter((_, row) => row !== index),
                  }))
                }
              />
            </div>
          ))}
          {draft.projects.length === 0 && (
            <p className="phase-empty-hint">No projects added yet.</p>
          )}
        </section>

        <div className="phase-review-bar">
          <label className="phase-review-confirmation">
            <input
              type="checkbox"
              checked={reviewConfirmed}
              onChange={(event) => setReviewConfirmed(event.currentTarget.checked)}
            />
            <span>
              I have reviewed and corrected these details. They are accurate to the best of my
              knowledge.
            </span>
          </label>
          {saveMessage && (
            <p
              className={`phase-message ${saveMessage.includes("saved") ? "success" : "error"}`}
              role={saveMessage.includes("saved") ? "status" : "alert"}
            >
              {saveMessage.includes("saved") ? (
                <CheckCircle2 size={16} />
              ) : (
                <AlertCircle size={16} />
              )}
              {saveMessage}
            </p>
          )}
          <button
            type="button"
            className="button button-secondary phase-save-button"
            onClick={() => void handleSave()}
            disabled={!reviewConfirmed || isSaving}
          >
            {isSaving ? (
              <LoaderCircle className="phase-spinner" size={17} />
            ) : (
              <CheckCircle2 size={17} />
            )}
            {isSaving ? "Saving profile…" : "Save reviewed profile"}
          </button>
        </div>
      </section>
    </div>
  );
}

function SectionHeading({
  title,
  description,
  onAdd,
  titleId,
}: {
  title: string;
  description: string;
  onAdd?: () => void;
  titleId?: string;
}) {
  return (
    <div className="profile-section-heading">
      <div>
        <h3 id={titleId}>{title}</h3>
        <p>{description}</p>
      </div>
      {onAdd && (
        <button type="button" className="button button-outline phase-add-button" onClick={onAdd}>
          <Plus size={15} /> Add
        </button>
      )}
    </div>
  );
}

function ProfileField({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  min,
  max,
  step,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "number" | "date";
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="phase-field" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );
}

function ProfileTextarea({
  id,
  label,
  value,
  onChange,
  placeholder,
  className = "",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <label className={`phase-field ${className}`} htmlFor={id}>
      <span>{label}</span>
      <textarea
        id={id}
        value={value}
        placeholder={placeholder}
        rows={4}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="phase-remove-button" onClick={onClick} aria-label={label}>
      <Trash2 size={17} />
    </button>
  );
}
