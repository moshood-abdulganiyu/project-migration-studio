import type { ReactNode } from "react";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";

import { Brand } from "@/components/Brand";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SmartRecruit — Find work and people that fit" },
      { name: "description", content: "Clearer matches for job seekers, better shortlists for employers, and human decisions at every step." },
      { property: "og:title", content: "SmartRecruit — Find work and people that fit" },
      { property: "og:description", content: "Explainable job matches, privacy-first profiles and thoughtful hiring decisions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  return (
    <main className="landing-page">
      <header className="site-header">
        <Brand />
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#for-you">For you</a>
        </nav>
        <div className="header-actions">
          <Link className="button button-quiet" to="/auth">Log in</Link>
          <Link className="button button-primary" to="/auth" search={{ mode: "signup" }}>Create account <ArrowRight size={16} /></Link>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> A more thoughtful way to hire</p>
          <h1>Find work that fits.<br /><span>People who fit.</span></h1>
          <p className="hero-description">
            Clearer matches for job seekers. Better shortlists for employers. The final choice always stays human.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary button-large" to="/auth" search={{ mode: "signup" }}>Get started <ArrowRight size={17} /></Link>
            <a className="button button-outline button-large" href="#how-it-works">See how it works</a>
          </div>
          <p className="trust-line"><ShieldCheck size={17} /> Your profile. Your visibility. Your choice.</p>
        </div>
        <MatchCard />
      </section>

      <section className="principles" aria-label="Platform principles">
        <span>Built for better conversations</span><i />
        <strong>Explainable matches</strong><i />
        <strong>Privacy-first profiles</strong><i />
        <strong>People make the decisions</strong>
      </section>

      <section className="how-section" id="how-it-works">
        <div className="section-intro">
          <p className="eyebrow"><span className="eyebrow-dot" /> Simple by design</p>
          <h2>Less guessing.<br /><span>More good fits.</span></h2>
          <p>We turn your experience and job requirements into clear comparisons, without making the decision for you.</p>
        </div>
        <div className="steps">
          <Step number="01" title="Build your profile" text="Add your skills, experience and what matters in your next role. Review every detail." />
          <Step number="02" title="See the fit" text="Compare your profile with real job requirements. See where you align and where there may be a gap." />
          <Step number="03" title="Choose your next step" text="Save, apply, shortlist or schedule a conversation. People stay in charge at every step." />
        </div>
      </section>

      <section className="audiences" id="for-you">
        <AudienceCard
          title="For job seekers"
          heading={<>Your next opportunity,<br />with more clarity.</>}
          text="Find relevant roles, understand why they fit, and choose what employers can see."
          linkText="Build your profile"
          role="job_seeker"
        />
        <AudienceCard
          title="For employers"
          heading={<>Better candidates.<br />Thoughtful decisions.</>}
          text="Describe what a role needs, review understandable matches, and build a stronger shortlist."
          linkText="Find your next hire"
          role="employer"
        />
      </section>

      <footer className="site-footer">
        <Brand />
        <p>Match estimates are a guide, not a guarantee. Hiring decisions belong to people.</p>
        <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
          <Link to="/privacy">Privacy &amp; fairness</Link>
          <Link to="/auth">Sign in <ArrowRight size={14} /></Link>
        </div>
      </footer>
    </main>
  );
}

function MatchCard() {
  return (
    <div className="hero-visual" aria-label="Example of an explainable job match">
      <div className="visual-glow" />
      <article className="match-card">
        <div className="match-top"><span className="company-monogram">KC</span><span className="match-quality"><span /> Good match</span></div>
        <p className="match-label">INVESTMENT ANALYST</p>
        <h2>Kestrel Capital</h2>
        <p className="match-location">Victoria Island, Lagos <span>·</span> Hybrid</p>
        <div className="match-score">
          <div className="score-circle"><strong>84</strong><span>%</span></div>
          <div><strong>Match estimate</strong><small>4 of 5 skills align</small></div>
        </div>
        <div className="match-skills"><span><Check size={13} /> Excel</span><span><Check size={13} /> Valuation</span><span className="match-gap">Bloomberg Terminal</span></div>
        <div className="match-card-foot"><ShieldCheck size={14} /> A guide, not a guarantee</div>
      </article>
      <div className="floating-note"><span><Check size={14} /></span><div><strong>Built around your choices</strong><small>Visibility stays in your hands</small></div></div>
    </div>
  );
}

function Step({ number, title, text }: { number: string; title: string; text: string }) {
  return <article className="step-card"><div className="step-number">{number}<span> / 03</span></div><div className="step-rule" /><h3>{title}</h3><p>{text}</p></article>;
}

function AudienceCard({ title, heading, text, linkText, role }: { title: string; heading: ReactNode; text: string; linkText: string; role: "job_seeker" | "employer" }) {
  return <article className={`audience-card ${role}`}>
    <p className="eyebrow">{title}</p><h3>{heading}</h3><p>{text}</p>
    <Link to="/auth" search={{ mode: "signup", role }}>{linkText} <ArrowRight size={16} /></Link>
  </article>;
}
