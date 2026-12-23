import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  CirclePlus,
  ClipboardList,
  LoaderCircle,
  MapPin,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { validateCompanyStatus, vacancySchema, type VacancyDraft } from "@/lib/phase-two";
import { getVacancyWorkspace, saveVacancy } from "@/lib/vacancy.functions";

type VacancyWorkspace = Awaited<ReturnType<typeof getVacancyWorkspace>>;
type Requirement = VacancyDraft["requirements"][number];
type JobStatus = VacancyDraft["status"];
type RequirementCategory = Requirement["category"];

const WORK_TYPES = ["On-site", "Hybrid", "Remote"] as const;
const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contract", "Internship", "Temporary"] as const;
const REQUIREMENT_CATEGORIES = [
  "skill",
  "education",
  "experience",
  "certification",
  "other",
] as const satisfies readonly RequirementCategory[];
const categoryLabels: Record<RequirementCategory, string> = {
  skill: "Skill",
  education: "Education",
  experience: "Experience",
  certification: "Certification",
  other: "Other",
};

function chooseOption<T extends readonly string[]>(
  options: T,
  value: string | null,
  fallback: T[number],
): T[number] {
  return options.find((option) => option === value) ?? fallback;
}

function toDraft(workspace: VacancyWorkspace): VacancyDraft {
  const job = workspace.job;
  return {
    title: job?.title ?? "",
    department: job?.department ?? "",
    location: job?.location ?? "",
    work_type: chooseOption(WORK_TYPES, job?.work_type ?? null, "On-site"),
    employment_type: chooseOption(EMPLOYMENT_TYPES, job?.employment_type ?? null, "Full-time"),
    salary_min: job?.salary_min ?? null,
    salary_max: job?.salary_max ?? null,
    description: job?.description ?? "",
    closing_date: job?.closing_date ?? null,
    status: job?.status ?? "draft",
    requirements: workspace.requirements.map((requirement) => ({
      type: requirement.type,
      category: requirement.category,
      value: requirement.value,
      min_years: requirement.min_years,
    })),
  };
}

export function VacancyListPage({ workspace }: { workspace: VacancyWorkspace }) {
  const jobCount = workspace.jobs.length;
  const publishedCount = workspace.jobs.filter((job) => job.status === "published").length;
  const draftCount = workspace.jobs.filter((job) => job.status === "draft").length;

  return (
    <div className="phase-content">
      <header className="phase-page-header">
        <div>
          <p className="eyebrow">EMPLOYER WORKSPACE</p>
          <h1>Your vacancies.</h1>
          <p>Write clear, inclusive job descriptions and set transparent requirements.</p>
        </div>
        <Link className="button button-primary" to="/employer/jobs/new">
          <CirclePlus size={17} /> Create a vacancy
        </Link>
      </header>

      {!workspace.company.verified && (
        <section className="phase-verification-notice" role="status">
          <ShieldAlert size={20} />
          <div>
            <strong>{workspace.company.name} is awaiting verification</strong>
            <p>
              You can prepare and save drafts. Publishing becomes available after an administrator
              verifies your company.
            </p>
          </div>
          <span className="phase-status phase-status-pending">Verification pending</span>
        </section>
      )}

      <section className="vacancy-summary" aria-label="Vacancy summary">
        <SummaryCard icon={<ClipboardList size={18} />} label="All vacancies" value={jobCount} />
        <SummaryCard
          icon={<BriefcaseBusiness size={18} />}
          label="Published"
          value={publishedCount}
        />
        <SummaryCard icon={<ClipboardList size={18} />} label="Drafts" value={draftCount} />
      </section>

      <section className="phase-card vacancy-list-card" aria-labelledby="vacancy-list-title">
        <div className="phase-card-heading vacancy-list-heading">
          <span className="phase-icon">
            <BriefcaseBusiness size={19} />
          </span>
          <div>
            <h2 id="vacancy-list-title">Job postings</h2>
            <p>Only your company’s vacancies are shown here.</p>
          </div>
          <Link className="phase-text-link" to="/employer/jobs/new">
            New vacancy <ArrowRight size={15} />
          </Link>
        </div>

        {workspace.jobs.length === 0 ? (
          <div className="phase-empty-state">
            <span className="phase-empty-icon">
              <BriefcaseBusiness size={22} />
            </span>
            <h3>Your next great hire starts with a clear role.</h3>
            <p>
              Create a draft, add essential and preferred requirements, then publish when ready.
            </p>
            <Link className="button button-primary" to="/employer/jobs/new">
              <Plus size={16} /> Create your first vacancy
            </Link>
          </div>
        ) : (
          <div className="vacancy-list">
            {workspace.jobs.map((job) => (
              <article className="vacancy-list-item" key={job.id}>
                <span className="vacancy-list-icon">
                  <BriefcaseBusiness size={18} />
                </span>
                <div className="vacancy-list-copy">
                  <h3>{job.title}</h3>
                  <p>
                    <MapPin size={14} />
                    {job.location || "Location not specified"}
                  </p>
                </div>
                <span className={`phase-status phase-status-${job.status}`}>{job.status}</span>
                <span className="vacancy-updated">Updated {formatDate(job.updated_at)}</span>
                <Link
                  className="button button-outline phase-edit-link"
                  to="/employer/jobs/$id/edit"
                  params={{ id: job.id }}
                >
                  Edit <ArrowRight size={15} />
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function VacancyEditorPage({
  initialWorkspace,
  jobId,
}: {
  initialWorkspace: VacancyWorkspace;
  jobId: string | null;
}) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => toDraft(initialWorkspace));
  const [version, setVersion] = useState<string | null>(initialWorkspace.job?.updated_at ?? null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const isVerified = initialWorkspace.company.verified;

  useEffect(() => {
    setDraft(toDraft(initialWorkspace));
    setVersion(initialWorkspace.job?.updated_at ?? null);
  }, [initialWorkspace]);

  function updateDraft<Key extends keyof VacancyDraft>(key: Key, value: VacancyDraft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrorMessage("");
    setSuccessMessage("");
  }

  function updateRequirement(index: number, patch: Partial<Requirement>) {
    setDraft((current) => ({
      ...current,
      requirements: current.requirements.map((requirement, row) =>
        row === index ? { ...requirement, ...patch } : requirement,
      ),
    }));
    setErrorMessage("");
    setSuccessMessage("");
  }

  function addRequirement(type: Requirement["type"]) {
    setDraft((current) => ({
      ...current,
      requirements: [
        ...current.requirements,
        { type, category: "skill", value: "", min_years: null },
      ],
    }));
    setErrorMessage("");
  }

  async function handleSave(status: JobStatus) {
    setErrorMessage("");
    setSuccessMessage("");

    try {
      validateCompanyStatus(isVerified, status);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "This company cannot publish yet.");
      return;
    }

    const validation = vacancySchema.safeParse({ ...draft, status });
    if (!validation.success) {
      setErrorMessage(validation.error.issues[0]?.message ?? "Check the vacancy details.");
      return;
    }

    setIsSaving(true);
    let vacancySaved = false;
    try {
      const saved = await saveVacancy({
        data: { vacancy: validation.data, id: jobId, version },
      });
      vacancySaved = true;
      setSuccessMessage(
        status === "published"
          ? "Your vacancy has been published."
          : status === "closed"
            ? "Your vacancy has been closed."
            : "Your draft has been saved.",
      );

      if (!jobId) {
        await navigate({ to: "/employer/jobs", replace: true });
        return;
      }

      const refreshed = await getVacancyWorkspace({
        data: { id: saved.id },
      });
      setDraft(toDraft(refreshed));
      setVersion(refreshed.job?.updated_at ?? null);
    } catch (error) {
      if (vacancySaved) setSuccessMessage("");
      setErrorMessage(
        vacancySaved
          ? "Your vacancy was saved, but its latest version could not be loaded. Return to the vacancy list and reopen it."
          : error instanceof Error
            ? error.message
            : "Could not save this vacancy.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="phase-content">
      <header className="phase-page-header">
        <div>
          <Link className="phase-back-link" to="/employer/jobs">
            <ArrowLeft size={15} /> Back to vacancies
          </Link>
          <p className="eyebrow">{jobId ? "EDIT VACANCY" : "NEW VACANCY"}</p>
          <h1>{jobId ? "Refine the role." : "Create a vacancy."}</h1>
          <p>Clear expectations help candidates decide whether the role is right for them.</p>
        </div>
        <span className={`phase-status phase-status-${draft.status}`}>{draft.status}</span>
      </header>

      {!isVerified && (
        <section className="phase-verification-notice" role="status">
          <ShieldAlert size={20} />
          <div>
            <strong>Company verification is pending</strong>
            <p>You may save drafts. Publishing is enabled once your company is verified.</p>
          </div>
          <span className="phase-status phase-status-pending">Drafts only</span>
        </section>
      )}

      <section className="phase-card vacancy-editor-card">
        <div className="phase-card-heading">
          <span className="phase-icon">
            <BriefcaseBusiness size={19} />
          </span>
          <div>
            <h2>Role details</h2>
            <p>Share the role essentials candidates need to make an informed decision.</p>
          </div>
        </div>

        <div className="phase-form-grid">
          <VacancyField
            id="vacancy-title"
            label="Job title"
            value={draft.title}
            required
            placeholder="e.g. Senior Product Designer"
            onChange={(value) => updateDraft("title", value)}
          />
          <VacancyField
            id="vacancy-department"
            label="Department"
            value={draft.department}
            placeholder="e.g. Product & Design"
            onChange={(value) => updateDraft("department", value)}
          />
          <VacancyField
            id="vacancy-location"
            label="Location"
            value={draft.location}
            placeholder="e.g. Lagos, Nigeria"
            onChange={(value) => updateDraft("location", value)}
          />
          <VacancySelect
            id="vacancy-work-type"
            label="Work arrangement"
            value={draft.work_type}
            options={WORK_TYPES}
            onChange={(value) => updateDraft("work_type", value)}
          />
          <VacancySelect
            id="vacancy-employment-type"
            label="Employment type"
            value={draft.employment_type}
            options={EMPLOYMENT_TYPES}
            onChange={(value) => updateDraft("employment_type", value)}
          />
          <VacancyField
            id="vacancy-closing-date"
            label="Application closing date"
            type="date"
            value={draft.closing_date ?? ""}
            onChange={(value) => updateDraft("closing_date", value || null)}
          />

          <div className="phase-form-subheading phase-form-wide">
            <strong>
              Salary range <span>Optional</span>
            </strong>
            <p>Share a transparent range in Nigerian naira, if available.</p>
          </div>
          <VacancyField
            id="vacancy-salary-min"
            label="Minimum salary (NGN)"
            type="number"
            min={0}
            step={1000}
            value={draft.salary_min?.toString() ?? ""}
            onChange={(value) => updateDraft("salary_min", optionalNumber(value))}
          />
          <VacancyField
            id="vacancy-salary-max"
            label="Maximum salary (NGN)"
            type="number"
            min={0}
            step={1000}
            value={draft.salary_max?.toString() ?? ""}
            onChange={(value) => updateDraft("salary_max", optionalNumber(value))}
          />
          <VacancyTextarea
            id="vacancy-description"
            className="phase-form-wide"
            label="Role description"
            required
            value={draft.description}
            placeholder="Describe the role, its responsibilities and the experience candidates can expect."
            onChange={(value) => updateDraft("description", value)}
          />
        </div>
      </section>

      <section className="phase-card requirements-card" aria-labelledby="requirements-title">
        <div className="phase-card-heading">
          <span className="phase-icon">
            <CheckCircle2 size={19} />
          </span>
          <div>
            <h2 id="requirements-title">What candidates need</h2>
            <p>Keep essential qualifications distinct from preferred experience.</p>
          </div>
        </div>
        <div className="requirement-groups">
          <RequirementGroup
            title="Essential"
            subtitle="Must have"
            type="essential"
            requirements={draft.requirements}
            onAdd={addRequirement}
            onUpdate={updateRequirement}
            onRemove={(index) =>
              updateDraft(
                "requirements",
                draft.requirements.filter((_, row) => row !== index),
              )
            }
          />
          <RequirementGroup
            title="Preferred"
            subtitle="Nice to have"
            type="preferred"
            requirements={draft.requirements}
            onAdd={addRequirement}
            onUpdate={updateRequirement}
            onRemove={(index) =>
              updateDraft(
                "requirements",
                draft.requirements.filter((_, row) => row !== index),
              )
            }
          />
        </div>
      </section>

      <div className="phase-editor-actions">
        {errorMessage && (
          <p className="phase-message error" role="alert">
            <AlertCircle size={16} />
            {errorMessage}
          </p>
        )}
        {successMessage && (
          <p className="phase-message success" role="status">
            <CheckCircle2 size={16} />
            {successMessage}
          </p>
        )}
        <div>
          {jobId && isVerified && draft.status !== "closed" && (
            <button
              type="button"
              className="button button-outline phase-close-button"
              disabled={isSaving}
              onClick={() => void handleSave("closed")}
            >
              Close vacancy
            </button>
          )}
          <button
            type="button"
            className="button button-outline"
            disabled={isSaving}
            onClick={() => void handleSave("draft")}
          >
            {isSaving ? <LoaderCircle className="phase-spinner" size={16} /> : null}
            Save draft
          </button>
          {isVerified && draft.status !== "closed" && (
            <button
              type="button"
              className="button button-primary"
              disabled={isSaving}
              onClick={() => void handleSave("published")}
            >
              {isSaving ? (
                <LoaderCircle className="phase-spinner" size={16} />
              ) : (
                <CheckCircle2 size={16} />
              )}
              {draft.status === "published" ? "Save & publish" : "Publish vacancy"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function RequirementGroup({
  title,
  subtitle,
  type,
  requirements,
  onAdd,
  onUpdate,
  onRemove,
}: {
  title: string;
  subtitle: string;
  type: Requirement["type"];
  requirements: Requirement[];
  onAdd: (type: Requirement["type"]) => void;
  onUpdate: (index: number, patch: Partial<Requirement>) => void;
  onRemove: (index: number) => void;
}) {
  const records = requirements
    .map((requirement, index) => ({ requirement, index }))
    .filter(({ requirement }) => requirement.type === type);

  return (
    <section
      className={`requirement-group requirement-group-${type}`}
      aria-label={`${title} requirements`}
    >
      <div className="requirement-group-heading">
        <div>
          <h3>{title}</h3>
          <span>{subtitle}</span>
        </div>
        <button
          type="button"
          className="button button-outline phase-add-button"
          onClick={() => onAdd(type)}
        >
          <Plus size={15} /> Add
        </button>
      </div>
      {records.length === 0 ? (
        <p className="phase-empty-hint">Add a {type} requirement to make expectations clear.</p>
      ) : (
        <div className="requirement-list">
          {records.map(({ requirement, index }) => (
            <div className="requirement-row" key={`${type}-${index}`}>
              <VacancySelect
                id={`requirement-category-${index}`}
                label="Type"
                value={requirement.category}
                options={REQUIREMENT_CATEGORIES}
                optionLabels={categoryLabels}
                onChange={(value) => {
                  if (REQUIREMENT_CATEGORIES.some((category) => category === value)) {
                    onUpdate(index, {
                      category: value,
                      min_years: value === "experience" ? requirement.min_years : null,
                    });
                  }
                }}
              />
              <VacancyField
                id={`requirement-value-${index}`}
                label="Requirement"
                value={requirement.value}
                placeholder={
                  requirement.category === "skill"
                    ? "e.g. Financial modelling"
                    : "Describe the requirement"
                }
                onChange={(value) => onUpdate(index, { value })}
              />
              {requirement.category === "experience" && (
                <VacancyField
                  id={`requirement-years-${index}`}
                  label="Minimum years"
                  type="number"
                  min={0}
                  step={0.5}
                  value={requirement.min_years?.toString() ?? ""}
                  onChange={(value) => onUpdate(index, { min_years: optionalNumber(value) })}
                />
              )}
              <button
                type="button"
                className="phase-remove-button"
                onClick={() => onRemove(index)}
                aria-label={`Remove ${type} requirement`}
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function SummaryCard({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return (
    <article className="vacancy-summary-card">
      <span>{icon}</span>
      <div>
        <strong>{value}</strong>
        <small>{label}</small>
      </div>
    </article>
  );
}

function VacancyField({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  min,
  step,
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "number" | "date";
  min?: number;
  step?: number;
  required?: boolean;
}) {
  return (
    <label className="phase-field" htmlFor={id}>
      <span>
        {label}
        {required && <b aria-hidden="true"> *</b>}
      </span>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        min={min}
        step={step}
        required={required}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );
}

function VacancySelect<T extends readonly string[]>({
  id,
  label,
  value,
  options,
  optionLabels,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: T;
  optionLabels?: Partial<Record<T[number], string>>;
  onChange: (value: T[number]) => void;
}) {
  return (
    <label className="phase-field" htmlFor={id}>
      <span>{label}</span>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          const option = options.find((item) => item === event.currentTarget.value);
          if (option) onChange(option);
        }}
      >
        {options.map((option) => (
          <option value={option} key={option}>
            {optionLabels?.[option] ?? option}
          </option>
        ))}
      </select>
    </label>
  );
}

function VacancyTextarea({
  id,
  label,
  value,
  onChange,
  placeholder,
  className = "",
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  required?: boolean;
}) {
  return (
    <label className={`phase-field ${className}`} htmlFor={id}>
      <span>
        {label}
        {required && <b aria-hidden="true"> *</b>}
      </span>
      <textarea
        id={id}
        value={value}
        placeholder={placeholder}
        rows={6}
        required={required}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );
}

function optionalNumber(value: string) {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" }).format(new Date(value));
}
