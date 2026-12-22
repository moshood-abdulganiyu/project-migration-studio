import { useState } from "react";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Bookmark,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  ClipboardList,
  FileText,
  LayoutDashboard,
  ListChecks,
  LogOut,
  ScrollText,
  Search,
  ShieldCheck,
  UserRound,
  UsersRound,
} from "lucide-react";
import { Brand } from "./Brand";
import { supabase } from "@/integrations/supabase/client";
import { dashboardPaths, type AccountRole } from "@/lib/dashboard-access";

const authenticatedRoute = getRouteApi("/_authenticated");
const content = {
  job_seeker: {
    label: "Job seeker",
    title: "Your next chapter starts here.",
    description: "A dedicated space for your profile, opportunities and applications.",
    icon: UserRound,
    nav: [
      { label: "Find matches", icon: Search },
      { label: "Jobs for you", icon: BriefcaseBusiness },
      { label: "Applications", icon: FileText },
      { label: "Saved jobs", icon: Bookmark },
      { label: "Profile", icon: UserRound },
    ],
    cards: [
      ["Your professional profile", "Tell your story with skills, experience and qualifications.", "Profile setup"],
      ["Discover opportunities", "Find roles and understand why they fit your experience.", "Job discovery"],
      ["Track your applications", "Keep your applications and interview updates in one place.", "Applications"],
    ],
  },
  employer: {
    label: "Employer",
    title: "Build a team that moves you forward.",
    description: "Your company, hiring opportunities and candidates in one dedicated space.",
    icon: BriefcaseBusiness,
    nav: [
      { label: "Company profile", icon: Building2 },
      { label: "Job postings", icon: ClipboardList },
      { label: "Candidates", icon: UsersRound },
    ],
    cards: [
      ["Your company profile", "Introduce your organisation and prepare for company verification.", "Company setup"],
      ["Create job opportunities", "Define the essential and preferred requirements for your next hire.", "Job posting"],
      ["Review your candidates", "Compare applicants and manage your hiring decisions.", "Applicant review"],
    ],
  },
  admin: {
    label: "Administrator",
    title: "Keep better recruitment on track.",
    description: "A dedicated oversight space for trusted, human-led recruitment.",
    icon: ShieldCheck,
    nav: [
      { label: "Company verification", icon: Building2 },
      { label: "Skills taxonomy", icon: ListChecks },
      { label: "Platform oversight", icon: ScrollText },
    ],
    cards: [
      ["Company verification", "Review organisations before they publish hiring opportunities.", "Verification"],
      ["Skills taxonomy", "Maintain standard skills and synonyms for clearer matching.", "Taxonomy management"],
      ["Platform oversight", "Review accounts, reports and the platform audit trail.", "Moderation"],
    ],
  },
} as const;

export function DashboardShell({ role }: { role: AccountRole }) {
  const { account } = authenticatedRoute.useRouteContext();
  const view = content[role];
  const Icon = view.icon;
  const initials = (account.email || view.label).slice(0, 2).toUpperCase();

  return (
    <div className="recruit-dashboard">
      <header className="recruit-topbar">
        <Brand />
        <div className="recruit-account">
          <span className="recruit-avatar" aria-hidden="true">{initials}</span>
          <span className="recruit-account-copy">
            <strong>{view.label}</strong>
            <small>{account.email}</small>
          </span>
        </div>
      </header>

      <aside className="recruit-sidebar">
        <div className="recruit-role"><Icon size={18} />{view.label} workspace</div>
        <nav aria-label="Workspace navigation">
          <Link to={dashboardPaths[role]} className="recruit-nav-active" aria-current="page">
            <LayoutDashboard size={18} /><span>Overview</span>
          </Link>
          {view.nav.map((item) => {
            const NavIcon = item.icon;
            return (
              <span className="recruit-nav-upcoming" aria-disabled="true" key={item.label}>
                <NavIcon size={18} /><span>{item.label}</span><small>Soon</small>
              </span>
            );
          })}
        </nav>
        <div className="recruit-sidebar-bottom">
          <p>Thoughtful matches.<br />Human decisions.</p>
          <DashboardSignOut />
        </div>
      </aside>

      <main className="recruit-main">
        <section className="recruit-welcome">
          <div>
            <p className="eyebrow">YOUR SMARTRECRUIT WORKSPACE</p>
            <h1>{view.title}</h1>
            <p>{view.description}</p>
          </div>
          <span className="recruit-badge"><CheckCircle2 size={15} />{view.label} access verified</span>
        </section>

        <section className="recruit-phase">
          <div>
            <span className="recruit-phase-number">01</span>
            <div><h2>Foundation ready</h2><p>Your dashboard is ready. Recruitment tools will be added in the next phases.</p></div>
          </div>
          <span className="recruit-phase-tag">Phase 1</span>
        </section>

        <section aria-labelledby="workspace-next-title">
          <div className="recruit-section-heading"><h2 id="workspace-next-title">What comes next</h2><span>Built step by step</span></div>
          <div className="recruit-cards">
            {view.cards.map(([title, description, phase], index) => (
              <article className="recruit-card" key={title}>
                <span className="recruit-card-number">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{description}</p>
                <div><span>{phase} · Coming next</span><ArrowRight size={17} /></div>
              </article>
            ))}
          </div>
        </section>
        <footer className="recruit-footnote"><ShieldCheck size={17} />Your workspace is restricted to your account role.</footer>
      </main>
    </div>
  );
}

export function DashboardSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    setBusy(true); setError("");
    await queryClient.cancelQueries();
    queryClient.clear();
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) { setError("Could not sign out. Please try again."); setBusy(false); return; }
    await navigate({ to: "/auth", replace: true });
  }
  return <div><button className="button button-secondary" disabled={busy} onClick={() => void signOut()}><LogOut size={16} />{busy ? "Signing out…" : "Sign out"}</button>{error && <p role="alert">{error}</p>}</div>;
}
