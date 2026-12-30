import { computeExperienceYears, type ProfileDraft } from "@/lib/phase-two";
import { Field } from "./PhaseTwoFields";

type Section = "education" | "experience" | "certifications" | "projects";

const definitions = {
  education: {
    label: "Education",
    empty: { institution: "", degree: null, field: null, start_year: null, end_year: null },
  },
  experience: {
    label: "Work experience",
    empty: {
      title: "",
      company: null,
      start_date: null,
      end_date: null,
      is_current: false,
      description: null,
      years: 0,
    },
  },
  certifications: { label: "Certifications", empty: { name: "", issuer: null, year: null } },
  projects: { label: "Projects", empty: { name: "", description: null } },
} as const;

export function ProfileSections({
  draft,
  onChange,
}: {
  draft: ProfileDraft;
  onChange: (p: ProfileDraft) => void;
}) {
  function updateExperience(
    index: number,
    patch: Partial<ProfileDraft["experience"][number]>,
    recomputeYears = false,
  ) {
    onChange({
      ...draft,
      experience: draft.experience.map((row, i) => {
        if (i !== index) return row;
        const next = { ...row, ...patch };
        if (next.is_current) {
          next.end_date = null;
        }
        if (recomputeYears && next.start_date) {
          next.years = computeExperienceYears(next.start_date, next.end_date, next.is_current);
        }
        return next;
      }),
    });
  }

  return (
    <>
      <section className="p2-panel">
        <div className="p2-section-title">
          <h2>Education</h2>
          <button
            type="button"
            className="button button-secondary"
            disabled={draft.education.length >= 40}
            onClick={() =>
              onChange({
                ...draft,
                education: [...draft.education, { ...definitions.education.empty }],
              })
            }
          >
            Add education
          </button>
        </div>
        {draft.education.length === 0 && (
          <p>No entries yet. Add the details that apply to you.</p>
        )}
        {draft.education.map((row, index) => {
          const invalidYears =
            row.start_year !== null && row.end_year !== null && row.end_year < row.start_year;
          const update = (patch: Partial<typeof row>) =>
            onChange({
              ...draft,
              education: draft.education.map((item, i) =>
                i === index ? { ...item, ...patch } : item,
              ),
            });
          return (
            <div className="p2-entry" key={index}>
              <div className="p2-grid">
                <Field label={`Institution ${index + 1}`}>
                  <input
                    required
                    value={row.institution}
                    onChange={(e) => update({ institution: e.target.value })}
                  />
                </Field>
                <Field label={`Degree ${index + 1}`}>
                  <input
                    value={row.degree ?? ""}
                    placeholder="e.g. BSc, HND, MSc"
                    onChange={(e) => update({ degree: e.target.value || null })}
                  />
                </Field>
                <Field label={`Field of study ${index + 1}`}>
                  <input
                    value={row.field ?? ""}
                    placeholder="e.g. Computer Science"
                    onChange={(e) => update({ field: e.target.value || null })}
                  />
                </Field>
                <div className="p2-grid">
                  <Field label={`Start year ${index + 1}`}>
                    <input
                      type="number"
                      min={1900}
                      max={2200}
                      value={row.start_year ?? ""}
                      onChange={(e) =>
                        update({ start_year: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    />
                  </Field>
                  <Field label={`End year ${index + 1}`}>
                    <input
                      type="number"
                      min={1900}
                      max={2200}
                      value={row.end_year ?? ""}
                      aria-invalid={invalidYears || undefined}
                      onChange={(e) =>
                        update({ end_year: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    />
                  </Field>
                </div>
              </div>
              {invalidYears && (
                <p className="p2-error" role="alert">
                  End year must be on or after start year.
                </p>
              )}
              <button
                type="button"
                className="p2-remove"
                onClick={() =>
                  onChange({
                    ...draft,
                    education: draft.education.filter((_, i) => i !== index),
                  })
                }
              >
                Remove education {index + 1}
              </button>
            </div>
          );
        })}
      </section>

      <section className="p2-panel">
        <div className="p2-section-title">
          <h2>Work experience</h2>
          <button
            type="button"
            className="button button-secondary"
            disabled={draft.experience.length >= 40}
            onClick={() =>
              onChange({
                ...draft,
                experience: [...draft.experience, { ...definitions.experience.empty }],
              })
            }
          >
            Add work experience
          </button>
        </div>
        {draft.experience.length === 0 && (
          <p>No entries yet. Add the roles that apply to you.</p>
        )}
        {draft.experience.map((row, index) => {
          const invalidDates =
            !row.is_current &&
            Boolean(row.start_date) &&
            Boolean(row.end_date) &&
            (row.end_date as string) < (row.start_date as string);

          return (
            <div className="p2-entry" key={index}>
              <div className="p2-grid">
                <Field label={`Job title ${index + 1}`}>
                  <input
                    required
                    value={row.title}
                    onChange={(e) => updateExperience(index, { title: e.target.value })}
                  />
                </Field>
                <Field label={`Company ${index + 1}`}>
                  <input
                    value={row.company ?? ""}
                    onChange={(e) => updateExperience(index, { company: e.target.value || null })}
                  />
                </Field>
                <Field label={`Start date ${index + 1}`}>
                  <input
                    type="date"
                    value={row.start_date ?? ""}
                    onChange={(e) =>
                      updateExperience(index, { start_date: e.target.value || null }, true)
                    }
                  />
                </Field>
                <Field label={`End date ${index + 1}`}>
                  <input
                    type="date"
                    disabled={row.is_current}
                    value={row.is_current ? "" : row.end_date ?? ""}
                    aria-invalid={invalidDates || undefined}
                    onChange={(e) =>
                      updateExperience(index, { end_date: e.target.value || null }, true)
                    }
                  />
                </Field>
              </div>
              <label className="p2-check p2-current-check">
                <input
                  type="checkbox"
                  checked={row.is_current}
                  onChange={(e) =>
                    updateExperience(
                      index,
                      { is_current: e.target.checked, end_date: e.target.checked ? null : row.end_date },
                      true,
                    )
                  }
                />
                I currently work here (end date not required)
              </label>
              {invalidDates && (
                <p className="p2-error" role="alert">
                  End date must be on or after start date, or select &ldquo;I currently work
                  here&rdquo;.
                </p>
              )}
              <div className="p2-grid">
                <Field label={`Years of experience ${index + 1}`}>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    step="0.1"
                    value={row.years}
                    onChange={(e) =>
                      updateExperience(index, {
                        years: e.target.value === "" ? 0 : Number(e.target.value),
                      })
                    }
                  />
                </Field>
                <Field label={`Description ${index + 1}`}>
                  <textarea
                    value={row.description ?? ""}
                    maxLength={4000}
                    onChange={(e) =>
                      updateExperience(index, { description: e.target.value || null })
                    }
                  />
                </Field>
              </div>
              <button
                type="button"
                className="p2-remove"
                onClick={() =>
                  onChange({
                    ...draft,
                    experience: draft.experience.filter((_, i) => i !== index),
                  })
                }
              >
                Remove work experience {index + 1}
              </button>
            </div>
          );
        })}
      </section>

      {(["certifications", "projects"] as Extract<Section, "certifications" | "projects">[]).map(
        (section) => {
          const def = definitions[section];
          return (
            <section className="p2-panel" key={section}>
              <div className="p2-section-title">
                <h2>{def.label}</h2>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={draft[section].length >= 40}
                  onClick={() =>
                    onChange({
                      ...draft,
                      [section]: [...draft[section], { ...def.empty }],
                    })
                  }
                >
                  Add {def.label.toLowerCase()}
                </button>
              </div>
              {draft[section].length === 0 && (
                <p>No entries yet. Add the details that apply to you.</p>
              )}
              {section === "certifications"
                ? draft.certifications.map((row, index) => {
                    const update = (patch: Partial<typeof row>) =>
                      onChange({
                        ...draft,
                        certifications: draft.certifications.map((item, i) =>
                          i === index ? { ...item, ...patch } : item,
                        ),
                      });
                    return (
                      <div className="p2-entry" key={index}>
                        <div className="p2-grid">
                          <Field label={`Name ${index + 1}`}>
                            <input
                              required
                              value={row.name}
                              onChange={(e) => update({ name: e.target.value })}
                            />
                          </Field>
                          <Field label={`Issuer ${index + 1}`}>
                            <input
                              value={row.issuer ?? ""}
                              onChange={(e) => update({ issuer: e.target.value || null })}
                            />
                          </Field>
                          <Field label={`Year ${index + 1}`}>
                            <input
                              type="number"
                              min={1900}
                              max={2200}
                              value={row.year ?? ""}
                              onChange={(e) =>
                                update({
                                  year: e.target.value === "" ? null : Number(e.target.value),
                                })
                              }
                            />
                          </Field>
                        </div>
                        <button
                          type="button"
                          className="p2-remove"
                          onClick={() =>
                            onChange({
                              ...draft,
                              certifications: draft.certifications.filter((_, i) => i !== index),
                            })
                          }
                        >
                          Remove certifications {index + 1}
                        </button>
                      </div>
                    );
                  })
                : draft.projects.map((row, index) => {
                    const update = (patch: Partial<typeof row>) =>
                      onChange({
                        ...draft,
                        projects: draft.projects.map((item, i) =>
                          i === index ? { ...item, ...patch } : item,
                        ),
                      });
                    return (
                      <div className="p2-entry" key={index}>
                        <div className="p2-grid">
                          <Field label={`Name ${index + 1}`}>
                            <input
                              required
                              value={row.name}
                              onChange={(e) => update({ name: e.target.value })}
                            />
                          </Field>
                          <Field label={`Description ${index + 1}`}>
                            <textarea
                              value={row.description ?? ""}
                              maxLength={4000}
                              onChange={(e) => update({ description: e.target.value || null })}
                            />
                          </Field>
                        </div>
                        <button
                          type="button"
                          className="p2-remove"
                          onClick={() =>
                            onChange({
                              ...draft,
                              projects: draft.projects.filter((_, i) => i !== index),
                            })
                          }
                        >
                          Remove projects {index + 1}
                        </button>
                      </div>
                    );
                  })}
            </section>
          );
        },
      )}
    </>
  );
}
