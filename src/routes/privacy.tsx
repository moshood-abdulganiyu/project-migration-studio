import { ArrowLeft, CheckCircle2, Lock, Scale, ShieldCheck, UserCheck } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Brand } from "@/components/Brand";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy & Fairness — SmartRecruit" },
      {
        name: "description",
        content:
          "How SmartRecruit protects candidate and employer data in alignment with the Nigeria Data Protection Act (NDPA 2023) and ensures fair, explainable matching.",
      },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <main className="landing-page">
      <header className="site-header">
        <Brand />
        <nav className="main-nav" aria-label="Main navigation">
          <Link to="/">Home</Link>
          <a href="#ndpa">NDPA 2023</a>
          <a href="#fairness">Fairness</a>
          <a href="#retention">Data retention</a>
        </nav>
        <div className="header-actions">
          <Link className="button button-quiet" to="/auth">Log in</Link>
          <Link className="button button-primary" to="/auth" search={{ mode: "signup" }}>
            Create account
          </Link>
        </div>
      </header>

      <article className="privacy-shell">
        <div className="privacy-hero">
          <p className="eyebrow">
            <span className="eyebrow-dot" /> TRUST, PRIVACY &amp; FAIRNESS
          </p>
          <h1>Your profile. Your visibility. Your choice.</h1>
          <p className="hero-description">
            SmartRecruit is designed to align with the Nigeria Data Protection Act (NDPA 2023) and keep hiring decisions transparent, explainable, and human-led.
          </p>
          <p>
            <Link className="button button-outline" to="/">
              <ArrowLeft size={16} /> Back to home
            </Link>
          </p>
        </div>

        <section className="privacy-grid" aria-label="Core privacy commitments">
          <div className="a04-card privacy-card" id="ndpa">
            <ShieldCheck size={20} aria-hidden="true" />
            <h2>NDPA 2023 Alignment</h2>
            <p>
              We collect only the information needed to match candidates with relevant vacancies, verify employers, and manage interviews.
            </p>
            <ul>
              <li><CheckCircle2 size={15} /> Explicit consent is required before optional CV extraction runs.</li>
              <li><CheckCircle2 size={15} /> Extracted profile details remain an unsaved draft until you review and confirm them.</li>
              <li><CheckCircle2 size={15} /> Role-based access and row-level security restrict who can read each record.</li>
            </ul>
          </div>

          <div className="a04-card privacy-card" id="fairness">
            <Scale size={20} aria-hidden="true" />
            <h2>Fair &amp; Explainable Matching</h2>
            <p>
              Match scores are calculated deterministically from job-relevant qualifications only — skills, education, experience, certifications, and projects.
            </p>
            <ul>
              <li><CheckCircle2 size={15} /> The matching engine never reads name, gender, age, photo, religion, marital status, state of origin, location, or email.</li>
              <li><CheckCircle2 size={15} /> Missing mandatory requirements are surfaced separately so a high score never hides an unmet essential.</li>
              <li><CheckCircle2 size={15} /> Match estimates are a guide, not a guarantee — people always make the final hiring decision.</li>
            </ul>
          </div>

          <div className="a04-card privacy-card" id="retention">
            <Lock size={20} aria-hidden="true" />
            <h2>Storage &amp; Data Retention</h2>
            <p>
              Uploaded CVs (PDF/DOCX, up to 5 MB) are stored in private storage scoped to the owning job seeker account.
            </p>
            <ul>
              <li><CheckCircle2 size={15} /> Exported admin CSV reports never include passwords, CVs, or private message text.</li>
              <li><CheckCircle2 size={15} /> CV extraction is rate-limited to 5 runs per user per hour to prevent abuse.</li>
              <li><CheckCircle2 size={15} /> Administrative actions on verification, moderation, accounts, and complaints are recorded in the audit log.</li>
            </ul>
          </div>

          <div className="a04-card privacy-card" id="controls">
            <UserCheck size={20} aria-hidden="true" />
            <h2>Your Visibility &amp; Rights</h2>
            <p>
              Job seekers control whether their profile is visible to verified employers, hidden while browsing, or limited to roles they actively apply to.
            </p>
            <ul>
              <li><CheckCircle2 size={15} /> Update or correct your profile information at any time from your workspace.</li>
              <li><CheckCircle2 size={15} /> Request account review or raise concerns through the platform complaints channel.</li>
              <li><CheckCircle2 size={15} /> Only verified employers may publish live vacancies to job seekers.</li>
            </ul>
          </div>
        </section>
      </article>

      <footer className="site-footer">
        <Brand />
        <p>Match estimates are a guide, not a guarantee. Hiring decisions belong to people.</p>
        <Link to="/auth">Sign in</Link>
      </footer>
    </main>
  );
}
