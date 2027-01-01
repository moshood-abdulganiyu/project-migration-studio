import { useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, Check, CheckCircle2, Info, Lock, UploadCloud } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { profileOptions } from "@/lib/phase-two.queries";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/seeker/find-matches")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "job_seeker");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(profileOptions()).then(() => undefined),
  head: () =>
    dashboardHead(
      "Find your job matches",
      "Tell us what you're looking for, review your CV, and start matching.",
    ),
  component: Screen,
});

const EXPERIENCE_LEVELS = [
  { id: "Internship", title: "Internship", desc: "For undergraduates (industrial training / SIWES)" },
  { id: "Graduate Trainee", title: "Graduate Trainee", desc: "Training programmes for new graduates" },
  { id: "NYSC", title: "NYSC", desc: "Placement for corps members" },
  { id: "Entry-level", title: "Entry-level", desc: "Less than 1 year of experience" },
  { id: "Junior", title: "Junior", desc: "1–3 years of experience" },
  { id: "Senior", title: "Senior", desc: "5+ years, leads work or people" },
] as const;

const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contract", "Remote", "Hybrid"] as const;

const NIGERIA_STATES = [
  "Lagos",
  "FCT (Abuja)",
  "Rivers",
  "Oyo",
  "Kano",
  "Enugu",
  "Kaduna",
  "Ogun",
  "Edo",
  "Delta",
  "Akwa Ibom",
  "Anambra",
  "Imo",
  "Kwara",
  "Ondo",
  "Plateau",
  "Cross River",
  "Abia",
  "Osun",
  "Remote",
] as const;

const PROFESSIONS: Record<string, readonly string[]> = {
  "Technology & Software": [
    "Software Engineer",
    "Frontend Engineer",
    "Backend Engineer",
    "Data Analyst",
    "Product Manager",
  ],
  "Finance & Accounting": [
    "Financial Analyst",
    "Investment Analyst",
    "Accountant",
    "Credit Analyst",
    "Risk Analyst",
  ],
  "Banking": ["Relationship Manager", "Credit Officer", "Operations Officer"],
  "Sales & Marketing": ["Sales Executive", "Digital Marketer", "Business Development"],
  "Operations & HR": ["HR Officer", "Operations Manager", "Project Manager"],
  "Healthcare": ["Registered Nurse", "Medical Officer", "Pharmacist"],
};

function Screen() {
  return (
    <DashboardShell role="job_seeker" activeItem="Find matches">
      <FindMatchesWizard />
    </DashboardShell>
  );
}

function FindMatchesWizard() {
  const { data: loaded } = useSuspenseQuery(profileOptions());
  const navigate = useNavigate();

  const initialState = useMemo(() => {
    const loc = loaded.profile.location || "";
    return NIGERIA_STATES.find((s) => loc.toLowerCase().includes(s.toLowerCase().replace(" (abuja)", ""))) ?? "";
  }, [loaded.profile.location]);

  const [levels, setLevels] = useState<string[]>(() => {
    const yrs = loaded.profile.experience.reduce((s, r) => s + (r.years || 0), 0);
    if (yrs >= 5) return ["Senior"];
    if (yrs >= 1) return ["Junior"];
    return [];
  });
  const [empTypes, setEmpTypes] = useState<string[]>([]);
  const [country, setCountry] = useState("Nigeria");
  const [selectedState, setSelectedState] = useState(initialState);
  const [city, setCity] = useState("");
  const [professions, setProfessions] = useState<string[]>(() => {
    const h = loaded.profile.headline.toLowerCase();
    if (/financ|account|audit/.test(h)) return ["Finance & Accounting"];
    if (/engineer|developer|software|data|product/.test(h)) return ["Technology & Software"];
    if (/bank|credit/.test(h)) return ["Banking"];
    if (/sales|market/.test(h)) return ["Sales & Marketing"];
    if (/nurse|doctor|health|pharm/.test(h)) return ["Healthcare"];
    if (/hr|human resource|operations/.test(h)) return ["Operations & HR"];
    return [];
  });
  const [titles, setTitles] = useState<string[]>([]);
  const [customTitle, setCustomTitle] = useState("");

  const hasResume = Boolean(loaded.resume) || loaded.profile.skills.length > 0;

  function toggleItem(list: string[], value: string, setter: (next: string[]) => void) {
    setter(list.includes(value) ? list.filter((i) => i !== value) : [...list, value]);
  }

  const availableTitles = useMemo(() => {
    const pool = new Set<string>();
    for (const p of professions) {
      for (const t of PROFESSIONS[p] ?? []) pool.add(t);
    }
    for (const t of titles) pool.add(t);
    return [...pool];
  }, [professions, titles]);

  const missing: string[] = [];
  if (levels.length === 0) missing.push("experience level");
  if (empTypes.length === 0) missing.push("employment type");
  if (!selectedState) missing.push("location");
  if (!hasResume) missing.push("resume");
  if (professions.length === 0) missing.push("profession");

  const ready = missing.length === 0;

  function handleStartMatching() {
    void navigate({
      to: "/seeker/matches",
      search: {
        state: selectedState || undefined,
        types: empTypes.length > 0 ? empTypes.join(",") : undefined,
        level: levels.length > 0 ? levels.join(",") : undefined,
        q: titles.length > 0 ? titles[0] : undefined,
      },
    });
  }

  function addCustomTitle() {
    const clean = customTitle.trim();
    if (!clean) return;
    if (!titles.includes(clean)) setTitles([...titles, clean]);
    setCustomTitle("");
  }

  return (
    <div className="j02-page">
      <div className="j02-header">
        <h1>Find your job matches</h1>
        <p>Tell us what you&apos;re looking for, review your resume, then start matching.</p>
      </div>

      <div className="j02-layout">
        <div className="j02-steps">
          {/* Step 1 */}
          <section className="j02-card">
            <div className="j02-step-head">
              <span className="j02-step-num">1</span>
              <div>
                <h2>Experience level</h2>
                <p>What stage of your career are you at? Select all that apply.</p>
              </div>
            </div>
            <div className="j02-level-grid">
              {EXPERIENCE_LEVELS.map((lvl) => {
                const active = levels.includes(lvl.id);
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    aria-pressed={active}
                    className={`j02-level-card${active ? " is-selected" : ""}`}
                    onClick={() => toggleItem(levels, lvl.id, setLevels)}
                  >
                    <span className="j02-check-box" aria-hidden="true">
                      {active && <Check size={12} strokeWidth={3} />}
                    </span>
                    <div>
                      <strong>{lvl.title}</strong>
                      <small>{lvl.desc}</small>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2 */}
          <section className="j02-card">
            <div className="j02-step-head">
              <span className="j02-step-num">2</span>
              <div>
                <h2>Employment type</h2>
                <p>How do you want to work? Select all that apply.</p>
              </div>
            </div>
            <div className="j02-pill-row">
              {EMPLOYMENT_TYPES.map((type) => {
                const active = empTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={active}
                    className={`j02-type-pill${active ? " is-selected" : ""}`}
                    onClick={() => toggleItem(empTypes, type, setEmpTypes)}
                  >
                    {active && <Check size={13} strokeWidth={2.5} />}
                    {type}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 3 */}
          <section className="j02-card">
            <div className="j02-step-head">
              <span className="j02-step-num">3</span>
              <div>
                <h2>Location</h2>
                <p>Where do you live? We use your state to show nearby jobs first.</p>
              </div>
            </div>
            <div className="j02-loc-grid">
              <label className="j02-field">
                <span>Country</span>
                <select value={country} onChange={(e) => setCountry(e.target.value)}>
                  <option value="Nigeria">Nigeria</option>
                </select>
              </label>
              <label className="j02-field">
                <span>State</span>
                <select value={selectedState} onChange={(e) => setSelectedState(e.target.value)}>
                  <option value="">Select a state</option>
                  {NIGERIA_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="j02-field">
                <span>City</span>
                <input
                  value={city}
                  placeholder="Start typing a city"
                  onChange={(e) => setCity(e.target.value)}
                />
              </label>
            </div>
            <div className="j02-info-bar">
              <Info size={16} aria-hidden="true" />
              <span>
                {selectedState
                  ? `We'll show jobs in ${selectedState} first. Jobs in other states will still be available below in case you're open to relocating.`
                  : "We'll show jobs in your state first. Jobs in other states will still be available to you, listed separately, in case you're open to relocating."}
              </span>
            </div>
          </section>

          {/* Step 4 */}
          <section className="j02-card">
            <div className="j02-step-head">
              <span className="j02-step-num">4</span>
              <div>
                <h2>Upload your resume</h2>
                <p>We read it to work out which professions, skills and job titles fit you.</p>
              </div>
            </div>
            {loaded.resume ? (
              <div className="j10-cv-row" style={{ marginBottom: 0 }}>
                <div className="j10-cv-badge" aria-hidden="true">
                  {loaded.resume.file_name.toLowerCase().endsWith(".docx")
                    ? "DOCX"
                    : loaded.resume.file_name.toLowerCase().endsWith(".doc")
                      ? "DOC"
                      : "PDF"}
                </div>
                <div className="j10-cv-meta">
                  <strong>{loaded.resume.file_name}</strong>
                  <small>
                    {loaded.profile.skills.length} skills on profile · ready for matching
                  </small>
                </div>
                <Link className="button button-secondary" to="/seeker/profile">
                  Replace
                </Link>
              </div>
            ) : (
              <div className="j02-upload-box">
                <span className="j02-upload-icon" aria-hidden="true">
                  <UploadCloud size={20} />
                </span>
                <div>
                  <strong>Upload your CV in Profile to match faster</strong>
                  <small>PDF, DOCX or DOC, up to 5 MB</small>
                </div>
                <Link className="button button-secondary" to="/seeker/profile">
                  Choose a file
                </Link>
              </div>
            )}
          </section>

          {/* Step 5 */}
          <section className="j02-card">
            <div className="j02-step-head">
              <span className="j02-step-num">5</span>
              <div>
                <h2>Profession and job title</h2>
                <p>Tick the professions and job titles you want to be matched with.</p>
              </div>
            </div>

            {!hasResume ? (
              <div className="j02-locked-box">
                <Lock size={15} aria-hidden="true" />
                <span>
                  Upload your resume in step 4 (or add skills in Profile) to unlock tailored job title suggestions.
                </span>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 16 }}>
                <div className="j02-pill-row">
                  {Object.keys(PROFESSIONS).map((prof) => {
                    const active = professions.includes(prof);
                    return (
                      <button
                        key={prof}
                        type="button"
                        aria-pressed={active}
                        className={`j02-type-pill${active ? " is-selected" : ""}`}
                        onClick={() => toggleItem(professions, prof, setProfessions)}
                      >
                        {active && <Check size={13} strokeWidth={2.5} />}
                        {prof}
                      </button>
                    );
                  })}
                </div>

                {availableTitles.length > 0 && (
                  <div style={{ display: "grid", gap: 8 }}>
                    <small style={{ color: "var(--muted)", fontWeight: 600 }}>
                      Job titles ({titles.length} selected)
                    </small>
                    <div className="j02-pill-row">
                      {availableTitles.map((title) => {
                        const active = titles.includes(title);
                        return (
                          <button
                            key={title}
                            type="button"
                            aria-pressed={active}
                            className={`j02-type-pill${active ? " is-selected" : ""}`}
                            onClick={() => toggleItem(titles, title, setTitles)}
                          >
                            {active && <Check size={13} strokeWidth={2.5} />}
                            {title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="j02-add-title">
                  <input
                    value={customTitle}
                    placeholder="Add another job title"
                    onChange={(e) => setCustomTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomTitle();
                      }
                    }}
                  />
                  <button type="button" className="button button-secondary" onClick={addCustomTitle}>
                    + Add title
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Bottom Bar */}
          <div className="j02-footer-bar">
            <div>
              <strong>{ready ? "Ready to find your matches" : "Almost there"}</strong>
              <small>
                {ready
                  ? "We'll rank jobs by how well they fit your profile and choices."
                  : `Still needed: ${missing.join(", ")}.`}
              </small>
            </div>
            <button
              type="button"
              className="button button-primary"
              onClick={handleStartMatching}
            >
              Start matching <ArrowRight size={16} />
            </button>
          </div>
        </div>

        {/* Sticky Sidebar Checklist */}
        <aside className="j02-sidebar">
          <section className="j02-card">
            <h2 style={{ margin: "0 0 14px", fontSize: 16, fontWeight: 800 }}>Your search</h2>
            <ul className="j02-checklist">
              {[
                { label: "Experience level", value: levels.length ? levels.join(", ") : null },
                { label: "Employment type", value: empTypes.length ? empTypes.join(", ") : null },
                { label: "Location", value: selectedState || null },
                {
                  label: "Resume",
                  value: loaded.resume
                    ? loaded.resume.file_name
                    : hasResume
                      ? "Profile skills ready"
                      : null,
                },
                { label: "Profession", value: professions.length ? professions.join(", ") : null },
                { label: "Job title", value: titles.length ? titles.join(", ") : null },
              ].map((row) => (
                <li key={row.label} className={row.value ? "is-done" : ""}>
                  {row.value ? (
                    <CheckCircle2 size={16} aria-hidden="true" />
                  ) : (
                    <span className="j02-dot-empty" aria-hidden="true" />
                  )}
                  <div>
                    <strong>{row.label}</strong>
                    <small>{row.value || "Not set yet"}</small>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
