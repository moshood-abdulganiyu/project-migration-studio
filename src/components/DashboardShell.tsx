import { useState, type ReactNode } from "react";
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
    phaseDescription:
      "Review your profile, manage a private CV and confirm every detail before saving.",
    icon: UserRound,
    nav: [
      { label: "Find matches", icon: Search, to: "/seeker/matches" },
      { label: "Jobs for you", icon: BriefcaseBusiness },
      { label: "Applications", icon: FileText },
      { label: "Saved jobs", icon: Bookmark },
      { label: "Profile", icon: UserRound, to: "/seeker/profile" },
    ],
    cards: [
      {
        title: "Your professional profile",
        description: "Add your experience, qualifications and skills, or start with your CV.",
        phase: "Profile setup",
        to: "/seeker/profile",
      },
      {
        title: "Discover opportunities",
        description: "Find roles and understand why they fit your experience.",
        phase: "Job discovery",
        to: "/seeker/matches",
      },
      {
        title: "Track your applications",
        description: "Keep your applications and interview updates in one place.",
        phase: "Applications",
      },
    ],
  },
  employer: {
    label: "Employer",
    title: "Build a team that moves you forward.",
    description: "Your company, hiring opportunities and candidates in one dedicated space.",
    phaseDescription:
      "Create vacancies with clear requirements. Verified companies can publish roles.",
    icon: BriefcaseBusiness,
    nav: [
      { label: "Company profile", icon: Building2, to: "/employer/company" },
      { label: "Job postings", icon: ClipboardList, to: "/employer/jobs" },
      { label: "Candidates", icon: UsersRound },
    ],
    cards: [
      {
        title: "Your company profile",
        description: "Introduce your organisation and prepare for company verification.",
        phase: "Company setup",
        to: "/employer/company",
      },
      {
        title: "Create job opportunities",
        description: "Define essential and preferred requirements for your next hire.",
        phase: "Job posting",
        to: "/employer/jobs",
      },
      {
        title: "Review your candidates",
        description: "Compare applicants and manage your hiring decisions.",
        phase: "Applicant review",
      },
    ],
  },
  admin: {
    label: "Administrator",
    title: "Keep better recruitment on track.",
    description: "A dedicated oversight space for trusted, human-led recruitment.",
    phaseDescription:
      "Core profile and vacancy tools are now available to job seekers and employers.",
    icon: ShieldCheck,
    nav: [
      { label: "Company verification", icon: Building2, to: "/admin/verification" },
      { label: "Skills taxonomy", icon: ListChecks },
      { label: "Platform oversight", icon: ScrollText },
    ],
    cards: [
      {
        title: "Company verification",
        description: "Review organisations before they publish hiring opportunities.",
        phase: "Verification",
        to: "/admin/verification",
      },
      {
        title: "Skills taxonomy",
        description: "Maintain standard skills and synonyms for clearer matching.",
        phase: "Taxonomy management",
      },
      {
        title: "Platform oversight",
        description: "Review accounts, reports and the platform audit trail.",
        phase: "Moderation",
      },
    ],
  },
} as const;

export function DashboardShell({
  role,
  activeItem = "Overview",
  children,
}: {
  role: AccountRole;
  activeItem?: string;
  children?: ReactNode;
}) {
  const { account } = authenticatedRoute.useRouteContext();
  const view = content[role];
  const Icon = view.icon;
  const initials = (account.email || view.label).slice(0, 2).toUpperCase();

  return (
    <div className="recruit-dashboard">
      <header className="recruit-topbar">
        <Brand />
        <div className="recruit-account">
          <span className="recruit-avatar" aria-hidden="true">
            {initials}
          </span>
          <span className="recruit-account-copy">
            <strong>{view.label}</strong>
            <small>{account.email}</small>
          </span>
        </div>
      </header>

      <aside className="recruit-sidebar">
        <div className="recruit-role">
          <Icon size={18} />
          {view.label} workspace
        </div>
        <nav aria-label="Workspace navigation">
          <Link
            to={dashboardPaths[role]}
            className={activeItem === "Overview" ? "recruit-nav-active" : ""}
            aria-current={activeItem === "Overview" ? "page" : undefined}
          >
            <LayoutDashboard size={18} />
            <span>Overview</span>
          </Link>
          {view.nav.map((item) => {
            const NavIcon = item.icon;
            if ("to" in item) {
              return (
                <Link
                  to={item.to}
                  className={activeItem === item.label ? "recruit-nav-active" : ""}
                  aria-current={activeItem === item.label ? "page" : undefined}
                  key={item.label}
                >
                  <NavIcon size={18} />
                  <span>{item.label}</span>
                </Link>
              );
            }
            return (
              <span className="recruit-nav-upcoming" aria-disabled="true" key={item.label}>
                <NavIcon size={18} />
                <span>{item.label}</span>
                <small>Soon</small>
              </span>
            );
          })}
        </nav>
        <div className="recruit-sidebar-bottom">
          <p>
            Thoughtful matches.
            <br />
            Human decisions.
          </p>
          <DashboardSignOut />
        </div>
      </aside>

      <main className="recruit-main">
        {children ?? (
          <>
            <section className="recruit-welcome">
              <div>
                <p className="eyebrow">YOUR SMARTRECRUIT WORKSPACE</p>
                <h1>{view.title}</h1>
                <p>{view.description}</p>
              </div>
              <span className="recruit-badge">
                <CheckCircle2 size={15} />
                {view.label} access verified
              </span>
            </section>

            {role === "job_seeker" && (
              <p>
                <Link className="button button-primary" to="/seeker/profile">
                  Set up your profile <ArrowRight size={16} />
                </Link>
              </p>
            )}
            {role === "employer" && (
              <p>
                <Link className="button button-primary" to="/employer/jobs">
                  Manage job postings <ArrowRight size={16} />
                </Link>
              </p>
            )}
            <section className="recruit-phase">
              <div>
                <span className="recruit-phase-number">02</span>
                <div>
                  <h2>Phase 2 is ready</h2>
                  <p>{view.phaseDescription}</p>
                </div>
              </div>
              <span className="recruit-phase-tag">Phase 2</span>
            </section>

            <section aria-labelledby="workspace-next-title">
              <div className="recruit-section-heading">
                <h2 id="workspace-next-title">What comes next</h2>
                <span>Built step by step</span>
              </div>
              <div className="recruit-cards">
                {view.cards.map((card, index) => {
                  const content = (
                    <>
                      <span className="recruit-card-number">0{index + 1}</span>
                      <h3>{card.title}</h3>
                      <p>{card.description}</p>
                      <div>
                        <span>
                          {card.phase}
                          {"to" in card ? " · Open" : " · Coming next"}
                        </span>
                        <ArrowRight size={17} />
                      </div>
                    </>
                  );
                  return "to" in card ? (
                    <Link className="recruit-card recruit-card-link" to={card.to} key={card.title}>
                      {content}
                    </Link>
                  ) : (
                    <article className="recruit-card" key={card.title}>
                      {content}
                    </article>
                  );
                })}
              </div>
            </section>
            <footer className="recruit-footnote">
              <ShieldCheck size={17} />
              Your workspace is restricted to your account role.
            </footer>
          </>
        )}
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
    setBusy(true);
    setError("");
    await queryClient.cancelQueries();
    queryClient.clear();
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setError("Could not sign out. Please try again.");
      setBusy(false);
      return;
    }
    await navigate({ to: "/auth", replace: true });
  }
  return (
    <div>
      <button className="button button-secondary" disabled={busy} onClick={() => void signOut()}>
        <LogOut size={16} />
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
