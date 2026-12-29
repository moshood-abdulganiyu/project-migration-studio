import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { BriefcaseBusiness, ShieldCheck, Plus } from "lucide-react";
import { toast } from "sonner";
import { vacancyOptions } from "@/lib/phase-two.queries";
import { saveVacancy } from "@/lib/vacancy.functions";
import { vacancySchema, requirementSchema, type VacancyDraft } from "@/lib/phase-two";
import { Choice, Field, Message } from "./PhaseTwoFields";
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
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const save = useServerFn(saveVacancy);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["vacancies"] });
      await qc.invalidateQueries({ queryKey: ["matches"] });
      setNotice("Vacancy and requirements saved.");
      toast.success("Vacancy saved", {
        description:
          draft.status === "published"
            ? "This role is now live and visible in job matches."
            : draft.status === "closed"
              ? "This role has been closed."
              : "Draft saved with all requirements.",
      });
      await navigate({ to: "/employer/jobs/$id/edit", params: { id: r.id }, replace: true });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Could not save vacancy.";
      setError(msg);
      toast.error("Could not save vacancy", { description: msg });
    },
  });
  const set = <K extends keyof VacancyDraft>(key: K, value: VacancyDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setNotice("");
  };
  return (
    <>
      <div className="p2-heading">
        <div>
          <p className="eyebrow">BUILD YOUR NEXT TEAM</p>
          <h1>{id ? "Edit vacancy" : "Create a vacancy"}</h1>
          <p>Clear expectations make better matches. Start with the role, then its requirements.</p>
        </div>
        <div className="p2-actions">
          {id && (
            <Link
              className="button button-secondary"
              to="/employer/jobs/$id/matches"
              params={{ id }}
            >
              View matches
            </Link>
          )}
          <Link className="button button-secondary" to="/employer/jobs">
            All job postings
          </Link>
        </div>
      </div>
      <div className="p2-notice">
        <ShieldCheck size={18} />
        <span>
          <strong>{data.company.name}</strong> ·{" "}
          {data.company.verified
            ? "Verified company — ready to publish"
            : "Awaiting verification — drafts only."}
        </span>
        {!data.company.verified && (
          <Link className="me-inline-link" to="/employer/company">
            Complete company profile
          </Link>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          const parsed = vacancySchema.safeParse(draft);
          if (!parsed.success) {
            const msg = parsed.error.issues[0]?.message ?? "Check the job details.";
            setError(msg);
            toast.error("Check vacancy details", { description: msg });
            return;
          }
          mutation.mutate({ data: { vacancy: parsed.data, id, version: job?.updated_at ?? null } });
        }}
      >
        <fieldset className="p2-editor" disabled={mutation.isPending}>
          <section className="p2-panel">
            <div className="p2-section-title">
              <h2>
                <BriefcaseBusiness size={20} />
                Role details
              </h2>
              <span>01</span>
            </div>
            <div className="p2-grid">
              {(["title", "department", "location"] as const).map((key) => (
                <Field
                  key={key}
                  label={
                    key === "title" ? "Job title" : key === "department" ? "Department" : "Location"
                  }
                >
                  <input
                    required={key === "title"}
                    maxLength={key === "title" ? 200 : 4000}
                    value={draft[key]}
                    onChange={(e) => set(key, e.target.value)}
                  />
                </Field>
              ))}
              <Choice
                label="Work type"
                value={draft.work_type}
                options={["On-site", "Hybrid", "Remote"]}
                onChange={(v) => {
                  if (v === "On-site" || v === "Hybrid" || v === "Remote") set("work_type", v);
                }}
              />
              <Choice
                label="Employment type"
                value={draft.employment_type}
                options={["Full-time", "Part-time", "Contract", "Internship", "Temporary"]}
                onChange={(v) => {
                  const result = vacancySchema.shape.employment_type.safeParse(v);
                  if (result.success) set("employment_type", result.data);
                }}
              />
              <Field label="Closing date">
                <input
                  type="date"
                  value={draft.closing_date ?? ""}
                  onChange={(e) => set("closing_date", e.target.value || null)}
                />
              </Field>
              <Field label="Minimum salary (NGN, optional)">
                <input
                  type="number"
                  min="0"
                  value={draft.salary_min ?? ""}
                  onChange={(e) =>
                    set("salary_min", e.target.value === "" ? null : Number(e.target.value))
                  }
                />
              </Field>
              <Field label="Maximum salary (NGN, optional)">
                <input
                  type="number"
                  min="0"
                  value={draft.salary_max ?? ""}
                  onChange={(e) =>
                    set("salary_max", e.target.value === "" ? null : Number(e.target.value))
                  }
                />
              </Field>
            </div>
            <Field label="Job description">
              <textarea
                required
                rows={7}
                maxLength={20000}
                value={draft.description}
                onChange={(e) => set("description", e.target.value)}
              />
            </Field>
          </section>
          <div className="p2-requirements">
            {(["essential", "preferred"] as const).map((type) => (
              <section className="p2-panel" key={type}>
                <div className="p2-section-title">
                  <h2>{type === "essential" ? "Essential" : "Preferred"}</h2>
                  <span className="p2-pill">
                    {type === "essential" ? "Must have" : "Nice to have"}
                  </span>
                </div>
                <p>
                  {type === "essential"
                    ? "The requirements a candidate must meet."
                    : "Helpful extras, never a substitute for essential requirements."}
                </p>
                {draft.requirements.map(
                  (r, index) =>
                    r.type === type && (
                      <div className="p2-entry" key={index}>
                        <Choice
                          label={`${type} category ${index + 1}`}
                          value={r.category}
                          options={["skill", "education", "experience", "certification", "other"]}
                          onChange={(v) => {
                            const result = requirementSchema.shape.category.safeParse(v);
                            if (result.success)
                              set(
                                "requirements",
                                draft.requirements.map((item, i) =>
                                  i === index ? { ...item, category: result.data } : item,
                                ),
                              );
                          }}
                        />
                        <Field label={`${type} requirement ${index + 1}`}>
                          <input
                            required
                            maxLength={200}
                            value={r.value}
                            onChange={(e) =>
                              set(
                                "requirements",
                                draft.requirements.map((item, i) =>
                                  i === index ? { ...item, value: e.target.value } : item,
                                ),
                              )
                            }
                          />
                        </Field>
                        <Field label={`${type} minimum years ${index + 1} (optional)`}>
                          <input
                            type="number"
                            min="0"
                            max="80"
                            step="0.5"
                            value={r.min_years ?? ""}
                            onChange={(e) =>
                              set(
                                "requirements",
                                draft.requirements.map((item, i) =>
                                  i === index
                                    ? {
                                        ...item,
                                        min_years:
                                          e.target.value === "" ? null : Number(e.target.value),
                                      }
                                    : item,
                                ),
                              )
                            }
                          />
                        </Field>
                        <button
                          type="button"
                          className="p2-remove"
                          onClick={() =>
                            set(
                              "requirements",
                              draft.requirements.filter((_, i) => i !== index),
                            )
                          }
                        >
                          Remove requirement {index + 1}
                        </button>
                      </div>
                    ),
                )}
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={draft.requirements.length >= 100}
                  onClick={() =>
                    set("requirements", [
                      ...draft.requirements,
                      { type, category: "skill", value: "", min_years: null },
                    ])
                  }
                >
                  <Plus size={16} />
                  Add {type} requirement
                </button>
              </section>
            ))}
          </div>
          <section className="p2-panel">
            <div className="p2-grid">
              <Choice
                label="Vacancy status"
                value={draft.status}
                options={data.company.verified ? ["draft", "published", "closed"] : ["draft"]}
                onChange={(v) => {
                  if (v === "draft" || v === "published" || v === "closed") set("status", v);
                }}
              />
              <div>
                <h3>Save with confidence</h3>
                <p>The vacancy and all requirements are saved together.</p>
              </div>
            </div>
            <button className="button button-primary" type="submit">
              {mutation.isPending
                ? "Saving…"
                : draft.status === "published"
                  ? "Publish vacancy"
                  : draft.status === "closed"
                    ? "Close vacancy"
                    : "Save draft"}
            </button>
            <Message error={error || mutation.error} />
            {notice && <p role="status">{notice}</p>}
          </section>
        </fieldset>
      </form>
    </>
  );
}
export function VacancyList() {
  const { data } = useSuspenseQuery(vacancyOptions(null));
  return (
    <>
      <div className="p2-heading">
        <div>
          <p className="eyebrow">YOUR HIRING WORKSPACE</p>
          <h1>Job postings</h1>
          <p>Manage your drafts, published vacancies and closed roles.</p>
        </div>
        <Link className="button button-primary" to="/employer/jobs/new">
          <Plus size={16} />
          Create vacancy
        </Link>
      </div>
      <div className="p2-notice">
        {data.company.name} · {data.company.verified ? "Verified" : "Unverified — drafts only"}
      </div>
      <section className="p2-panel">
        {data.jobs.length === 0 ? (
          <div className="p2-empty">
            <BriefcaseBusiness size={34} />
            <h2>Your next hire starts here</h2>
            <p>Create your first draft and define the requirements for a great match.</p>
          </div>
        ) : (
          data.jobs.map((job) => (
            <article className="p2-job" key={job.id}>
              <div>
                <h2>{job.title}</h2>
                <p>{job.location || "Location not specified"}</p>
                <span className="p2-pill">{job.status}</span>
              </div>
              <div className="p2-actions">
                <Link
                  className="button button-quiet"
                  to="/employer/jobs/$id/matches"
                  params={{ id: job.id }}
                >
                  View matches
                </Link>
                <Link
                  className="button button-secondary"
                  to="/employer/jobs/$id/edit"
                  params={{ id: job.id }}
                >
                  Edit vacancy
                </Link>
              </div>
            </article>
          ))
        )}
      </section>
      {data.jobs.length === 50 && <p>Showing your 50 most recently updated vacancies.</p>}
    </>
  );
}
