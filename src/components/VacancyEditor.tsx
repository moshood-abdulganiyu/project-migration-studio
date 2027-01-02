import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BriefcaseBusiness,
  Check,
  Plus,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { vacancyOptions } from "@/lib/phase-two.queries";
import {
  deleteDraftVacancy,
  extractJobDescriptionFile,
  saveVacancy,
  setVacancyStatus,
} from "@/lib/vacancy.functions";
import { vacancySchema, type VacancyDraft } from "@/lib/phase-two";
import { Field, Message } from "./PhaseTwoFields";

type ReqItem = VacancyDraft["requirements"][number];
type StatusFilter = "all" | "published" | "draft" | "closed";

const EMPLOYMENT_TYPES = [
  "Full-time",
  "Part-time",
  "Contract",
  "Internship",
  "Temporary",
] as const;

const WORK_MODES = ["On-site", "Hybrid", "Remote"] as const;

const STATUS_STYLE: Record<VacancyDraft["status"], { label: string; className: string }> = {
  published: { label: "Published", className: "me-essentials-ok" },
  draft: { label: "Draft", className: "me-band-unscored" },
  closed: { label: "Closed", className: "me-essentials-warn" },
};

/** Lightweight deterministic parser that suggests structured requirements from a pasted JD. */
function extractSuggestedRequirements(description: string, existing: ReqItem[]): ReqItem[] {
  const existingKeys = new Set(existing.map((r) => r.value.trim().toLowerCase()));
  const found: ReqItem[] = [];
  const push = (
    type: ReqItem["type"],
    category: ReqItem["category"],
    value: string,
    min_years: number | null = null,
  ) => {
    const clean = value.trim();
    if (!clean || clean.length < 2) return;
    const key = clean.toLowerCase();
    if (existingKeys.has(key)) return;
    existingKeys.add(key);
    found.push({ type, category, value: clean.slice(0, 200), min_years });
  };

  // Detect degree / certification keywords
  const qualPatterns: Array<[RegExp, ReqItem["category"], string]> = [
    [/\b(b\.?sc|bachelor'?s?|hnd)\b[^.,;\n]{0,50}/i, "education", ""],
    [/\b(m\.?sc|mba|master'?s?)\b[^.,;\n]{0,50}/i, "education", ""],
    [/\b(ican|acca|cfa(\s*level\s*\d)?|pmp|aws|cpa|cipm)\b/gi, "certification", ""],
  ];
  for (const [pattern, category] of qualPatterns) {
    const matches = description.match(pattern);
    if (!matches) continue;
    for (const raw of matches.slice(0, 3)) {
      const preferred = /nice to have|preferred|plus|bonus/i.test(
        description.slice(Math.max(0, description.indexOf(raw) - 60), description.indexOf(raw)),
      );
      push(preferred ? "preferred" : "essential", category, raw.replace(/\s+/g, " "));
    }
  }

  // Detect years of experience phrases (e.g. "2+ years in financial analysis")
  const expMatch = description.match(/(\d+)\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience\s+)?(?:in\s+)?([^.,;\n]{3,60})/i);
  if (expMatch && expMatch[1] && expMatch[2]) {
    const yrs = Math.min(80, Number(expMatch[1]));
    push("essential", "experience", `${yrs}+ years in ${expMatch[2].trim()}`, yrs);
  }

  // Detect common skills mentioned in the description
  const knownSkills = [
    "Excel",
    "Financial Modelling",
    "Financial Modeling",
    "Valuation",
    "SQL",
    "Python",
    "Power BI",
    "Tableau",
    "React",
    "TypeScript",
    "JavaScript",
    "Node.js",
    "PostgreSQL",
    "Accounting",
    "Financial Reporting",
    "Bloomberg Terminal",
    "Project Management",
    "Data Analysis",
    "Communication",
    "Stakeholder Management",
  ];
  for (const skill of knownSkills) {
    const idx = description.toLowerCase().indexOf(skill.toLowerCase());
    if (idx === -1) continue;
    const contextBefore = description.slice(Math.max(0, idx - 80), idx);
    const isPreferred = /nice to have|preferred|plus|bonus/i.test(contextBefore);
    push(isPreferred ? "preferred" : "essential", "skill", skill);
  }

  return found;
}

export function VacancyEditor({ id }: { id: string | null }) {
  const { data } = useSuspenseQuery(vacancyOptions(id));
  const job = data.job;
  const [draft, setDraft] = useState<VacancyDraft>(() => ({
    title: job?.title ?? "",
    department: job?.department ?? "",
    location: job?.location ?? "",
    work_type:
      job?.work_type === "Hybrid" ? "Hybrid" : job?.work_type === "Remote" ? "Remote" : "On-site",
    employment_type:
      job?.employment_type === "Part-time"
        ? "Part-time"
        : job?.employment_type === "Contract"
          ? "Contract"
          : job?.employment_type === "Internship"
            ? "Internship"
            : job?.employment_type === "Temporary"
              ? "Temporary"
              : "Full-time",
    salary_min: job?.salary_min ?? null,
    salary_max: job?.salary_max ?? null,
    description: job?.description ?? "",
    closing_date: job?.closing_date ?? null,
    status: job?.status ?? "draft",
    requirements: data.requirements,
  }));

  const [qualInput, setQualInput] = useState("");
  const [qualCategory, setQualCategory] = useState<"education" | "certification">("education");
  const [skillInput, setSkillInput] = useState("");
  const [expInput, setExpInput] = useState("");
  const [expYears, setExpYears] = useState("");
  const [openings, setOpenings] = useState(1);
  const [showSalaryRange, setShowSalaryRange] = useState(true);
  const [experienceLevel, setExperienceLevel] = useState("Junior");
  const [minYearsOverall, setMinYearsOverall] = useState(() => {
    const first = data.requirements.find(
      (r) => r.category === "experience" && typeof r.min_years === "number",
    );
    return first?.min_years ?? 0;
  });
  const [readNote, setReadNote] = useState("");
  const [flash, setFlash] = useState<"" | "saved" | "published" | "closed">("");
  const [error, setError] = useState("");
  const jdFileInputRef = useRef<HTMLInputElement>(null);

  const save = useServerFn(saveVacancy);
  const uploadJdFn = useServerFn(extractJobDescriptionFile);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const uploadJdMutation = useMutation({
    mutationFn: uploadJdFn,
    onSuccess: (res) => {
      const suggested = extractSuggestedRequirements(res.text, draft.requirements);
      setDraft((d) => ({
        ...d,
        description: res.text,
        requirements: [...d.requirements, ...suggested].slice(0, 100),
      }));
      setFlash("");
      setReadNote(
        suggested.length > 0
          ? `Loaded ${res.fileName} and added ${suggested.length} suggested requirement${suggested.length === 1 ? "" : "s"}. Review section 3.`
          : `Loaded ${res.fileName}. Review the description and add requirements in section 3.`,
      );
      toast.success("Job description loaded", {
        description:
          suggested.length > 0
            ? `Extracted ${suggested.length} suggested requirements from ${res.fileName}.`
            : `Text from ${res.fileName} added to the editor.`,
      });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not read this file.";
      setError(msg);
      toast.error("File upload failed", { description: msg });
    },
  });

  const mutation = useMutation({
    mutationFn: save,
    onSuccess: async (res) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["vacancies"] }),
        qc.invalidateQueries({ queryKey: ["employer"] }),
        qc.invalidateQueries({ queryKey: ["matches"] }),
      ]);
      const nextFlash =
        res.status === "published" ? "published" : res.status === "closed" ? "closed" : "saved";
      setFlash(nextFlash);
      setDraft((d) => ({ ...d, status: res.status }));
      toast.success(
        res.status === "published"
          ? "Vacancy published"
          : res.status === "closed"
            ? "Vacancy closed"
            : "Draft saved",
        {
          description:
            res.status === "published"
              ? "Job seekers can now discover and match with this vacancy."
              : res.status === "closed"
                ? "It no longer appears in search and nobody new can apply."
                : "Only your team can see this draft.",
        },
      );
      if (!id) {
        await navigate({ to: "/employer/jobs/$id/edit", params: { id: res.id }, replace: true });
      }
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not save vacancy.";
      setError(msg);
      toast.error("Could not save vacancy", { description: msg });
    },
  });

  const set = <K extends keyof VacancyDraft>(key: K, value: VacancyDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setFlash("");
  };

  function submitWithStatus(targetStatus: VacancyDraft["status"]) {
    setError("");
    if (!data.company.verified && targetStatus !== "draft") {
      const msg = "Unverified companies can save drafts only. Complete company verification first.";
      setError(msg);
      toast.error("Verification required", { description: msg });
      return;
    }
    const candidate = { ...draft, status: targetStatus };
    const parsed = vacancySchema.safeParse(candidate);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Check the job details before saving.";
      setError(msg);
      toast.error("Check vacancy details", { description: msg });
      return;
    }
    mutation.mutate({
      data: { vacancy: parsed.data, id, version: job?.updated_at ?? null },
    });
  }

  function addRequirement(
    category: ReqItem["category"],
    rawValue: string,
    minYears: number | null = null,
  ) {
    const clean = rawValue.trim();
    if (!clean) return;
    if (draft.requirements.length >= 100) {
      toast.error("You can add up to 100 requirements.");
      return;
    }
    if (draft.requirements.some((r) => r.value.toLowerCase() === clean.toLowerCase())) {
      toast.info(`"${clean}" is already listed.`);
      return;
    }
    set("requirements", [
      ...draft.requirements,
      { type: "essential", category, value: clean, min_years: minYears },
    ]);
  }

  function toggleType(index: number, nextType: ReqItem["type"]) {
    set(
      "requirements",
      draft.requirements.map((item, i) => (i === index ? { ...item, type: nextType } : item)),
    );
  }

  function removeReq(index: number) {
    set(
      "requirements",
      draft.requirements.filter((_, i) => i !== index),
    );
  }

  const indexedReqs = draft.requirements.map((item, index) => ({ item, index }));
  const qualReqs = indexedReqs.filter(
    ({ item }) => item.category === "education" || item.category === "certification",
  );
  const skillReqs = indexedReqs.filter(({ item }) => item.category === "skill");
  const expReqs = indexedReqs.filter(
    ({ item }) => item.category === "experience" || item.category === "other",
  );
  const essCount = draft.requirements.filter((r) => r.type === "essential").length;
  const prefCount = draft.requirements.length - essCount;
  const statusInfo = STATUS_STYLE[draft.status];
  const recommendedCount =
    "recommended_candidates" in data && typeof data.recommended_candidates === "number"
      ? data.recommended_candidates
      : 0;

  return (
    <div className="e02-page">
      <div style={{ display: "grid", gap: 6, marginTop: 20 }}>
        <Link className="phase-back-link" to="/employer/jobs" style={{ marginBottom: 0 }}>
          <ArrowLeft size={14} /> Vacancies
        </Link>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <h1 style={{ margin: 0, fontSize: 28, letterSpacing: "-0.8px" }}>
            {draft.title.trim() || (id ? "Edit vacancy" : "Create a vacancy")}
          </h1>
          <span className={`me-essentials-pill ${statusInfo.className}`}>{statusInfo.label}</span>
        </div>
        <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>
          Paste your job description. Pull out the requirements and mark each one essential or
          preferred.
        </p>
      </div>

      {!data.company.verified && (
        <div className="e02-verify-banner is-pending" role="status">
          <ShieldCheck size={18} />
          <span>
            <strong>{data.company.name}</strong> · Awaiting verification — drafts only.
          </span>
          <Link className="e02-banner-link" to="/employer/company">
            Complete company profile
          </Link>
        </div>
      )}

      {flash === "published" && (
        <div className="e02-verify-banner is-verified" role="status">
          <Check size={16} />
          <span>
            <strong>Published.</strong> Job seekers can now find and match with this vacancy.
          </span>
          {id && (
            <Link
              className="button button-primary"
              style={{ marginLeft: "auto" }}
              to="/employer/jobs/$id/matches"
              params={{ id }}
            >
              See recommended candidates
            </Link>
          )}
        </div>
      )}
      {flash === "saved" && (
        <div className="p2-notice" role="status" style={{ margin: 0 }}>
          Draft saved. Only your team can see it.
        </div>
      )}
      {flash === "closed" && (
        <div className="me-warning-banner" role="status">
          Vacancy closed. It no longer appears in search and nobody new can apply.
        </div>
      )}

      <div className="e04-layout">
        <div style={{ display: "grid", gap: 20, minWidth: 0 }}>
          <section className="p2-panel e02-card">
            <h2>1. Job description</h2>
            <Field label="Job description">
              <textarea
                required
                rows={7}
                maxLength={20000}
                placeholder="Describe the role, key responsibilities, required qualifications, skills, and nice-to-haves..."
                value={draft.description}
                onChange={(e) => set("description", e.target.value)}
              />
            </Field>
            <div className="p2-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={!draft.description.trim()}
                onClick={() => {
                  const suggested = extractSuggestedRequirements(
                    draft.description,
                    draft.requirements,
                  );
                  if (suggested.length === 0) {
                    setReadNote("No additional requirements detected. You can add them in section 3.");
                    return;
                  }
                  set("requirements", [...draft.requirements, ...suggested].slice(0, 100));
                  setReadNote(
                    `Added ${suggested.length} suggested requirement${suggested.length === 1 ? "" : "s"}. Review them in section 3.`,
                  );
                  toast.success(`Pulled ${suggested.length} requirements from description`);
                }}
              >
                <Sparkles size={15} />
                Read the description
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={uploadJdMutation.isPending}
                onClick={() => jdFileInputRef.current?.click()}
              >
                <Upload size={15} />
                {uploadJdMutation.isPending ? "Reading file…" : "Upload a file"}
              </button>
              <input
                ref={jdFileInputRef}
                type="file"
                hidden
                accept=".docx,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                aria-label="Upload job description file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  const formData = new FormData();
                  formData.set("file", file);
                  uploadJdMutation.mutate({ data: formData });
                }}
              />
              {readNote && (
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--teal-dark)" }}>
                  {readNote}
                </span>
              )}
            </div>
          </section>

          <section className="p2-panel e02-card">
            <h2>2. Job details</h2>
            <div className="p2-grid">
              <Field label="Job title">
                <input
                  required
                  maxLength={200}
                  placeholder="e.g. Investment Analyst"
                  value={draft.title}
                  onChange={(e) => set("title", e.target.value)}
                />
              </Field>
              <Field label="Department">
                <input
                  maxLength={4000}
                  placeholder="e.g. Research"
                  value={draft.department}
                  onChange={(e) => set("department", e.target.value)}
                />
              </Field>
            </div>

            <div className="e04-pill-block">
              <strong>Employment type</strong>
              <div className="match-pills" role="group" aria-label="Employment type">
                {EMPLOYMENT_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    className={`match-pill${draft.employment_type === type ? " is-active" : ""}`}
                    aria-pressed={draft.employment_type === type}
                    onClick={() => set("employment_type", type)}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div className="e04-pill-block">
              <strong>Work mode</strong>
              <div className="match-pills" role="group" aria-label="Work mode">
                {WORK_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`match-pill${draft.work_type === mode ? " is-active" : ""}`}
                    aria-pressed={draft.work_type === mode}
                    onClick={() => set("work_type", mode)}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="p2-grid">
              <Field label="Experience level">
                <select
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value)}
                >
                  <option value="Internship">Internship</option>
                  <option value="Graduate Trainee">Graduate Trainee</option>
                  <option value="NYSC">NYSC</option>
                  <option value="Entry-level">Entry-level</option>
                  <option value="Junior">Junior</option>
                  <option value="Mid-level">Mid-level</option>
                  <option value="Senior">Senior</option>
                </select>
              </Field>
              <Field label="Location">
                <input
                  maxLength={4000}
                  placeholder="e.g. Victoria Island, Lagos"
                  value={draft.location}
                  onChange={(e) => set("location", e.target.value)}
                />
              </Field>
            </div>

            <div className="e04-salary-row">
              <Field label="Salary from (₦ a month)">
                <input
                  type="number"
                  min={0}
                  placeholder="e.g. 300000"
                  value={draft.salary_min ?? ""}
                  onChange={(e) =>
                    set("salary_min", e.target.value === "" ? null : Number(e.target.value))
                  }
                />
              </Field>
              <Field label="Salary to (₦ a month)">
                <input
                  type="number"
                  min={0}
                  placeholder="e.g. 500000"
                  value={draft.salary_max ?? ""}
                  onChange={(e) =>
                    set("salary_max", e.target.value === "" ? null : Number(e.target.value))
                  }
                />
              </Field>
              <Field label="Openings">
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={openings}
                  onChange={(e) => setOpenings(Math.max(1, Number(e.target.value) || 1))}
                />
              </Field>
              <Field label="Closing date">
                <input
                  type="date"
                  value={draft.closing_date ?? ""}
                  onChange={(e) => set("closing_date", e.target.value || null)}
                />
              </Field>
            </div>

            <label className="p2-check" style={{ marginTop: 6 }}>
              <input
                type="checkbox"
                checked={showSalaryRange}
                onChange={(e) => setShowSalaryRange(e.target.checked)}
              />
              Show the salary range to candidates
            </label>
          </section>

          <section className="p2-panel e02-card">
            <div className="e02-card-head">
              <h2>3. Requirements</h2>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>
                <strong style={{ color: "var(--ink)" }}>{essCount}</strong> essential ·{" "}
                <strong style={{ color: "var(--ink)" }}>{prefCount}</strong> preferred
              </span>
            </div>

            <p className="e01-info-note" style={{ marginTop: 0 }}>
              <strong>Essential</strong> items carry 2× weight in the match score; candidates
              missing one are flagged. <strong>Preferred</strong> items add to the score without
              ruling anyone out.
            </p>

            <div style={{ maxWidth: 220, marginBottom: 16 }}>
              <Field label="Minimum years of experience">
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={minYearsOverall}
                  onChange={(e) => {
                    const yrs = Math.max(0, Math.min(50, Number(e.target.value) || 0));
                    setMinYearsOverall(yrs);
                  }}
                />
              </Field>
            </div>

            {/* Qualifications */}
            <div className="e04-req-group">
              <div>
                <h3>Qualifications</h3>
                <small>Degrees and certificates</small>
              </div>
              {qualReqs.map(({ item, index }) => (
                <RequirementPillRow
                  key={index}
                  item={item}
                  onToggle={(t) => toggleType(index, t)}
                  onRemove={() => removeReq(index)}
                />
              ))}
              <div className="e04-add-row">
                <select
                  aria-label="Qualification type"
                  value={qualCategory}
                  onChange={(e) =>
                    setQualCategory(e.target.value === "certification" ? "certification" : "education")
                  }
                >
                  <option value="education">Degree</option>
                  <option value="certification">Certification</option>
                </select>
                <input
                  type="text"
                  aria-label="Add to qualifications"
                  placeholder="e.g. BSc Finance or ICAN"
                  value={qualInput}
                  onChange={(e) => setQualInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addRequirement(qualCategory, qualInput);
                      setQualInput("");
                    }
                  }}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => {
                    addRequirement(qualCategory, qualInput);
                    setQualInput("");
                  }}
                >
                  Add
                </button>
              </div>
            </div>

            {/* Skills */}
            <div className="e04-req-group">
              <div>
                <h3>Skills</h3>
                <small>Tools and abilities</small>
              </div>
              {skillReqs.map(({ item, index }) => (
                <RequirementPillRow
                  key={index}
                  item={item}
                  onToggle={(t) => toggleType(index, t)}
                  onRemove={() => removeReq(index)}
                />
              ))}
              <div className="e04-add-row">
                <input
                  type="text"
                  aria-label="Add to skills"
                  placeholder="e.g. Power BI, Excel, React"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addRequirement("skill", skillInput);
                      setSkillInput("");
                    }
                  }}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => {
                    addRequirement("skill", skillInput);
                    setSkillInput("");
                  }}
                >
                  Add
                </button>
              </div>
            </div>

            {/* Experience & Other */}
            <div className="e04-req-group">
              <div>
                <h3>Experience</h3>
                <small>Kinds of work the person has done (optional minimum years)</small>
              </div>
              {expReqs.map(({ item, index }) => (
                <RequirementPillRow
                  key={index}
                  item={item}
                  onToggle={(t) => toggleType(index, t)}
                  onRemove={() => removeReq(index)}
                />
              ))}
              <div className="e04-add-row">
                <input
                  type="text"
                  aria-label="Add to experience"
                  placeholder="e.g. Financial analysis or managing a team"
                  value={expInput}
                  onChange={(e) => setExpInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const yrs = expYears ? Number(expYears) : null;
                      addRequirement("experience", expInput, Number.isFinite(yrs) ? yrs : null);
                      setExpInput("");
                      setExpYears("");
                    }
                  }}
                />
                <input
                  type="number"
                  min={0}
                  max={80}
                  step="0.5"
                  aria-label="Minimum years"
                  placeholder="Min yrs"
                  style={{ maxWidth: 96 }}
                  value={expYears}
                  onChange={(e) => setExpYears(e.target.value)}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => {
                    const yrs = expYears ? Number(expYears) : null;
                    addRequirement("experience", expInput, Number.isFinite(yrs) ? yrs : null);
                    setExpInput("");
                    setExpYears("");
                  }}
                >
                  Add
                </button>
              </div>
            </div>
          </section>
        </div>

        <aside className="p2-panel p2-help e04-aside" aria-label="Publish">
          <h2 style={{ marginTop: 0 }}>Ready to go?</h2>
          <dl className="e04-summary-dl">
            <dt>Status</dt>
            <dd>{statusInfo.label}</dd>
            <dt>Level</dt>
            <dd>{experienceLevel}</dd>
            <dt>Openings</dt>
            <dd>{openings}</dd>
            <dt>Min. experience</dt>
            <dd>{minYearsOverall > 0 ? `${minYearsOverall} yrs` : "Any"}</dd>
            <dt>Requirements</dt>
            <dd>
              {essCount} essential, {prefCount} preferred
            </dd>
            <dt>Salary shown</dt>
            <dd>{showSalaryRange ? "Yes" : "Hidden"}</dd>
            <dt>Closes</dt>
            <dd>
              {draft.closing_date
                ? new Date(draft.closing_date).toLocaleDateString("en-NG")
                : "Not set"}
            </dd>
            <dt>Eligible pool</dt>
            <dd>{recommendedCount} candidates</dd>
          </dl>

          <Message error={error || mutation.error} />

          <div style={{ display: "grid", gap: 9 }}>
            {draft.status === "published" ? (
              <>
                {id && (
                  <Link
                    className="button button-primary"
                    to="/employer/jobs/$id/matches"
                    params={{ id }}
                  >
                    See recommended candidates
                  </Link>
                )}
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={mutation.isPending}
                  onClick={() => submitWithStatus("published")}
                >
                  {mutation.isPending ? "Saving…" : "Save changes"}
                </button>
                <button
                  type="button"
                  className="button e03-close-btn"
                  disabled={mutation.isPending}
                  onClick={() => submitWithStatus("closed")}
                >
                  Close vacancy
                </button>
              </>
            ) : (
              <>
                {data.company.verified && (
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={mutation.isPending}
                    onClick={() => submitWithStatus("published")}
                  >
                    {mutation.isPending ? "Publishing…" : "Publish vacancy"}
                  </button>
                )}
                <button
                  type="button"
                  className={`button ${data.company.verified ? "button-secondary" : "button-primary"}`}
                  disabled={mutation.isPending}
                  onClick={() => submitWithStatus("draft")}
                >
                  {mutation.isPending ? "Saving…" : "Save draft"}
                </button>
              </>
            )}
          </div>

          <p style={{ marginBottom: 0, marginTop: 12 }}>
            Changes to requirements re-rank your recommended candidates straight away.
          </p>
        </aside>
      </div>
    </div>
  );
}

function RequirementPillRow({
  item,
  onToggle,
  onRemove,
}: {
  item: ReqItem;
  onToggle: (type: ReqItem["type"]) => void;
  onRemove: () => void;
}) {
  return (
    <div className="e04-req-row">
      <div style={{ flex: "1 1 200px", minWidth: 0 }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: "var(--ink)" }}>{item.value}</span>
        {item.min_years !== null && (
          <small style={{ marginLeft: 8, color: "var(--muted)", fontSize: 11 }}>
            ({item.min_years}+ yrs)
          </small>
        )}
      </div>
      <div className="e04-seg" role="group" aria-label={`Importance of ${item.value}`}>
        <button
          type="button"
          className={item.type === "essential" ? "is-on" : ""}
          aria-pressed={item.type === "essential"}
          onClick={() => onToggle("essential")}
        >
          Essential
        </button>
        <button
          type="button"
          className={item.type === "preferred" ? "is-on" : ""}
          aria-pressed={item.type === "preferred"}
          onClick={() => onToggle("preferred")}
        >
          Preferred
        </button>
      </div>
      <button
        type="button"
        className="e04-remove-icon"
        aria-label={`Remove ${item.value}`}
        onClick={onRemove}
      >
        <X size={15} />
      </button>
    </div>
  );
}

export function VacancyList() {
  const { data } = useSuspenseQuery(vacancyOptions(null));
  const [tab, setTab] = useState<StatusFilter>("all");
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);
  const statusFn = useServerFn(setVacancyStatus);
  const deleteFn = useServerFn(deleteDraftVacancy);
  const qc = useQueryClient();

  const statusMutation = useMutation({
    mutationFn: statusFn,
    onSuccess: async (res) => {
      setConfirmCloseId(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["vacancies"] }),
        qc.invalidateQueries({ queryKey: ["employer"] }),
        qc.invalidateQueries({ queryKey: ["matches"] }),
      ]);
      toast.success(
        res.status === "published"
          ? "Vacancy published"
          : res.status === "closed"
            ? "Vacancy closed"
            : "Vacancy updated",
      );
    },
    onError: (err) => {
      toast.error("Status update failed", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteFn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["vacancies"] }),
        qc.invalidateQueries({ queryKey: ["employer"] }),
      ]);
      toast.success("Draft deleted");
    },
    onError: (err) => {
      toast.error("Could not delete draft", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const counts = useMemo(
    () => ({
      all: data.jobs.length,
      published: data.jobs.filter((j) => j.status === "published").length,
      draft: data.jobs.filter((j) => j.status === "draft").length,
      closed: data.jobs.filter((j) => j.status === "closed").length,
    }),
    [data.jobs],
  );

  const visible = useMemo(
    () => (tab === "all" ? data.jobs : data.jobs.filter((j) => j.status === tab)),
    [data.jobs, tab],
  );

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Vacancies</h1>
          <p>Create, edit, publish and close your job openings.</p>
        </div>
        <Link className="button button-primary" to="/employer/jobs/new">
          <Plus size={16} />
          Create a vacancy
        </Link>
      </div>

      {!data.company.verified && (
        <div className="e02-verify-banner is-pending" role="status">
          <ShieldCheck size={17} />
          <span>
            <strong>{data.company.name}</strong> is unverified — you can save drafts now and
            publish once verified.
          </span>
          <Link className="e02-banner-link" to="/employer/company">
            Complete verification
          </Link>
        </div>
      )}

      <div className="match-pills" role="group" aria-label="Show vacancies">
        {(
          [
            ["all", `All (${counts.all})`],
            ["published", `Published (${counts.published})`],
            ["draft", `Drafts (${counts.draft})`],
            ["closed", `Closed (${counts.closed})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`match-pill${tab === key ? " is-active" : ""}`}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <BriefcaseBusiness size={34} />
            <h2>{data.jobs.length === 0 ? "Your next hire starts here" : "No vacancies here"}</h2>
            <p>
              {data.jobs.length === 0
                ? "Create your first draft and define the requirements for a great match."
                : "Try another filter tab or create a new vacancy."}
            </p>
          </div>
        </section>
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          {visible.map((job) => {
            const st = STATUS_STYLE[job.status];
            const confirming = confirmCloseId === job.id;
            return (
              <article className="e03-card" key={job.id}>
                <div className="e03-card-top">
                  <div className="e03-card-copy">
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      <h2>{job.title}</h2>
                      <span className={`me-essentials-pill ${st.className}`}>{st.label}</span>
                    </div>
                    <p>
                      {[job.location || "Flexible", job.employment_type, job.work_type]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <small>
                      Updated {new Date(job.updated_at).toLocaleDateString("en-NG")}
                      {job.closing_date
                        ? ` · Closes ${new Date(job.closing_date).toLocaleDateString("en-NG")}`
                        : ""}
                    </small>
                  </div>

                  <div className="e03-metrics">
                    <div>
                      <strong>{job.status === "draft" ? "—" : job.applicants_count}</strong>
                      <span>Applicants</span>
                    </div>
                    <div>
                      <strong>{job.status === "published" ? job.recommended_count : "—"}</strong>
                      <span>Recommended</span>
                    </div>
                  </div>
                </div>

                {confirming && (
                  <div className="e03-confirm" role="alert">
                    <span>
                      Close <strong>{job.title}</strong>? Candidates won&apos;t be able to apply.
                      Applicants already in your pipeline stay there.
                    </span>
                    <button
                      type="button"
                      className="button a04-reject-btn"
                      disabled={statusMutation.isPending}
                      onClick={() =>
                        statusMutation.mutate({ data: { id: job.id, status: "closed" } })
                      }
                    >
                      Yes, close it
                    </button>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => setConfirmCloseId(null)}
                    >
                      Keep it open
                    </button>
                  </div>
                )}

                <div className="e03-actions">
                  {job.status === "published" && (
                    <>
                      <Link
                        className="button button-secondary"
                        to="/employer/jobs/$id/matches"
                        params={{ id: job.id }}
                      >
                        See recommended candidates
                      </Link>
                      <Link
                        className="button button-quiet"
                        style={{ borderColor: "var(--line)" }}
                        to="/employer/jobs/$id/edit"
                        params={{ id: job.id }}
                      >
                        Edit
                      </Link>
                      <button
                        type="button"
                        className="button e03-close-btn"
                        onClick={() => setConfirmCloseId(job.id)}
                      >
                        Close vacancy
                      </button>
                    </>
                  )}

                  {job.status === "draft" && (
                    <>
                      <Link
                        className="button button-secondary"
                        to="/employer/jobs/$id/edit"
                        params={{ id: job.id }}
                      >
                        Continue editing
                      </Link>
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={!data.company.verified || statusMutation.isPending}
                        title={
                          data.company.verified
                            ? "Publish this vacancy"
                            : "Verify your company before publishing"
                        }
                        onClick={() =>
                          statusMutation.mutate({ data: { id: job.id, status: "published" } })
                        }
                      >
                        Publish
                      </button>
                      <button
                        type="button"
                        className="button button-quiet"
                        style={{ borderColor: "var(--line)" }}
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate({ data: { id: job.id } })}
                      >
                        Delete draft
                      </button>
                    </>
                  )}

                  {job.status === "closed" && (
                    <>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={!data.company.verified || statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({ data: { id: job.id, status: "published" } })
                        }
                      >
                        Reopen
                      </button>
                      <Link
                        className="button button-quiet"
                        style={{ borderColor: "var(--line)" }}
                        to="/employer/jobs/$id/edit"
                        params={{ id: job.id }}
                      >
                        Edit
                      </Link>
                      <Link
                        className="button button-quiet"
                        style={{ borderColor: "var(--line)" }}
                        to="/employer/jobs/$id/matches"
                        params={{ id: job.id }}
                      >
                        See past matches
                      </Link>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
