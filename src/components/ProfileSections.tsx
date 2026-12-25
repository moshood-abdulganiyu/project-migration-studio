import type { ProfileDraft } from "@/lib/phase-two";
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
      description: null,
      years: 0,
    },
  },
  certifications: { label: "Certifications", empty: { name: "", issuer: null, year: null } },
  projects: { label: "Projects", empty: { name: "", description: null } },
} as const;
const labels: Record<string, string> = {
  institution: "Institution",
  degree: "Degree",
  field: "Field of study",
  start_year: "Start year",
  end_year: "End year",
  title: "Job title",
  company: "Company",
  start_date: "Start date",
  end_date: "End date",
  description: "Description",
  years: "Years of experience",
  name: "Name",
  issuer: "Issuer",
  year: "Year",
};
export function ProfileSections({
  draft,
  onChange,
}: {
  draft: ProfileDraft;
  onChange: (p: ProfileDraft) => void;
}) {
  return (
    <>
      {(Object.keys(definitions) as Section[]).map((section) => {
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
                  onChange({ ...draft, [section]: [...draft[section], { ...def.empty }] })
                }
              >
                Add {def.label.toLowerCase()}
              </button>
            </div>
            {draft[section].length === 0 && (
              <p>No entries yet. Add the details that apply to you.</p>
            )}
            {draft[section].map((row, index) => (
              <div className="p2-entry" key={index}>
                <div className="p2-grid">
                  {Object.entries(row).map(([key, value]) => {
                    const numeric = ["start_year", "end_year", "year", "years"].includes(key);
                    const isDate = key.endsWith("_date");
                    const label = `${labels[key] ?? key} ${index + 1}`;
                    const change = (raw: string) => {
                      const next =
                        raw === "" ? (key === "years" ? 0 : null) : numeric ? Number(raw) : raw;
                      onChange({
                        ...draft,
                        [section]: draft[section].map((r, i) =>
                          i === index ? { ...r, [key]: next } : r,
                        ),
                      });
                    };
                    return (
                      <Field label={label} key={key}>
                        {key === "description" ? (
                          <textarea
                            value={value ?? ""}
                            maxLength={4000}
                            onChange={(e) => change(e.target.value)}
                          />
                        ) : (
                          <input
                            type={numeric ? "number" : isDate ? "date" : "text"}
                            min={numeric ? 0 : undefined}
                            step={key === "years" ? "0.1" : undefined}
                            required={["institution", "title", "name"].includes(key)}
                            value={value ?? ""}
                            onChange={(e) => change(e.target.value)}
                          />
                        )}
                      </Field>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="p2-remove"
                  onClick={() =>
                    onChange({ ...draft, [section]: draft[section].filter((_, i) => i !== index) })
                  }
                >
                  Remove {def.label.toLowerCase()} {index + 1}
                </button>
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}
