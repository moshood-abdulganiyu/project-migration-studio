import { useState } from "react";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, BriefcaseBusiness, CheckCircle2, LayoutDashboard, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { Brand } from "./Brand";
import { supabase } from "@/integrations/supabase/client";
import { dashboardPaths, type AccountRole } from "@/lib/dashboard-access";

const authenticatedRoute = getRouteApi("/_authenticated");
const content = {
  job_seeker: { label: "Job seeker", title: "Your next chapter starts here.", description: "A dedicated space for your profile, opportunities and applications.", icon: UserRound, cards: [
    ["Your professional profile", "Tell your story with skills, experience and qualifications.", "Profile setup"],
    ["Discover opportunities", "Find roles and understand why they fit your experience.", "Job discovery"],
    ["Track your applications", "Keep your applications and interview updates in one place.", "Applications"],
  ] },
  employer: { label: "Employer", title: "Build a team that moves you forward.", description: "Your company, hiring opportunities and candidates in one dedicated space.", icon: BriefcaseBusiness, cards: [
    ["Your company profile", "Introduce your organisation and prepare for company verification.", "Company setup"],
    ["Create job opportunities", "Define the essential and preferred requirements for your next hire.", "Job posting"],
    ["Review your candidates", "Compare applicants and manage your hiring decisions.", "Applicant review"],
  ] },
  admin: { label: "Administrator", title: "Keep better recruitment on track.", description: "A dedicated oversight space for trusted, human-led recruitment.", icon: ShieldCheck, cards: [
    ["Company verification", "Review organisations before they publish hiring opportunities.", "Verification"],
    ["Skills taxonomy", "Maintain standard skills and synonyms for clearer matching.", "Taxonomy management"],
    ["Platform oversight", "Review accounts, reports and the platform audit trail.", "Moderation"],
  ] },
} as const;

export function DashboardShell({ role }: { role: AccountRole }) {
  const { account } = authenticatedRoute.useRouteContext();
  const view = content[role];
  const Icon = view.icon;
  return <div className="recruit-dashboard">
    <aside className="recruit-sidebar"><Brand inverse />
      <div className="recruit-role"><Icon size={18} />{view.label} workspace</div>
      <nav aria-label="Workspace navigation"><Link to={dashboardPaths[role]} className="recruit-nav-active"><LayoutDashboard size={18} />Dashboard</Link></nav>
      <div className="recruit-sidebar-bottom"><p>Thoughtful matches.<br />Human decisions.</p><DashboardSignOut /></div>
    </aside>
    <main className="recruit-main">
      <header className="recruit-topbar"><span>Overview</span><span className="recruit-account"><Icon size={17} />{account.email || view.label}</span></header>
      <section className="recruit-welcome"><p className="eyebrow">YOUR SMARTRECRUIT WORKSPACE</p><h1>{view.title}</h1><p>{view.description}</p><span className="recruit-badge"><CheckCircle2 size={15} />{view.label} access verified</span></section>
      <section className="recruit-phase"><div><span className="recruit-phase-number">01</span><div><h2>Foundation ready</h2><p>Your dashboard is ready. Recruitment tools will be added in the next phases.</p></div></div><span className="recruit-phase-tag">Phase 1</span></section>
      <section aria-labelledby="workspace-next-title"><div className="recruit-section-heading"><h2 id="workspace-next-title">What comes next</h2><span>Built step by step</span></div>
        <div className="recruit-cards">{view.cards.map(([title, description, phase], index) => <article className="recruit-card" key={title}><span className="recruit-card-number">0{index + 1}</span><h3>{title}</h3><p>{description}</p><div><span>{phase} · Coming next</span><ArrowRight size={17} /></div></article>)}</div>
      </section>
      <footer className="recruit-footnote"><ShieldCheck size={17} />Your workspace is restricted to your account role.</footer>
    </main>
  </div>;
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
