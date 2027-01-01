import { useState, type ReactNode } from "react";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowRight,
  BarChart3,
  Bell,
  Bookmark,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  Flag,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserRound,
  UsersRound,
} from "lucide-react";
import { Brand } from "./Brand";
import { supabase } from "@/integrations/supabase/client";
import { dashboardPaths, type AccountRole } from "@/lib/dashboard-access";
import { adminNavCountsOptions, employerHeaderOptions } from "@/lib/company.queries";
import { markEmployerNotificationsRead } from "@/lib/company.functions";
import { seekerHeaderOptions } from "@/lib/seeker.queries";
import { markSeekerNotificationsRead } from "@/lib/seeker.functions";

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
      { label: "Find matches", icon: Search, to: "/seeker/find-matches" },
      { label: "Jobs for you", icon: BriefcaseBusiness, to: "/seeker/matches" },
      { label: "Search jobs", icon: Search, to: "/seeker/matches" },
      { label: "Applications", icon: FileText, to: "/seeker/applications" },
      { label: "Saved jobs", icon: Bookmark, to: "/seeker/saved" },
      { label: "Notifications", icon: Bell, to: "/seeker/notifications" },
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
      { label: "Vacancies", icon: BriefcaseBusiness, to: "/employer/jobs" },
      { label: "Post a job", icon: Plus, to: "/employer/jobs/new" },
      { label: "Recommended candidates", icon: UserCheck, to: "/employer/jobs" },
      { label: "Applicants", icon: UsersRound, to: "/employer/applicants" },
      { label: "Interviews", icon: CalendarDays, to: "/employer/interviews" },
      { label: "Messages", icon: MessageSquare },
      { label: "Company profile", icon: Building2, to: "/employer/company" },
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
      { label: "Accounts", icon: UsersRound, to: "/admin/accounts" },
      { label: "Roles and permissions", icon: ShieldCheck },
      {
        label: "Employer verification",
        icon: Building2,
        to: "/admin/verification",
        countKey: "employers_waiting",
      },
      {
        label: "Job moderation",
        icon: BriefcaseBusiness,
        to: "/admin/moderation",
        countKey: "jobs_to_review",
      },
      {
        label: "Complaints",
        icon: Flag,
        to: "/admin/complaints",
        countKey: "open_complaints",
      },
      { label: "Activity and reports", icon: BarChart3, to: "/admin/reports" },
    ],
    cards: [
      {
        title: "Employer verification",
        description: "Review organisations against the CAC register before vacancies go live.",
        phase: "Verification",
        to: "/admin/verification",
      },
      {
        title: "Job moderation",
        description: "Review flagged postings and first-time employer vacancies.",
        phase: "Moderation",
        to: "/admin/moderation",
      },
      {
        title: "Complaints & audit log",
        description: "Handle reports from job seekers and employers with a full audit trail.",
        phase: "Trust & safety",
        to: "/admin/complaints",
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
  const isAdmin = role === "admin";
  const isEmployer = role === "employer";
  const isSeeker = role === "job_seeker";
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const qc = useQueryClient();

  const { data: adminCounts } = useQuery({
    ...adminNavCountsOptions(),
    enabled: isAdmin,
  });

  const { data: employerHeader } = useQuery({
    ...employerHeaderOptions(),
    enabled: isEmployer,
  });

  const { data: seekerHeader } = useQuery({
    ...seekerHeaderOptions(),
    enabled: isSeeker,
  });

  const markReadFn = useServerFn(markEmployerNotificationsRead);
  const markReadMutation = useMutation({
    mutationFn: () => markReadFn(),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["employer", "header"] }),
        qc.invalidateQueries({ queryKey: ["employer", "overview"] }),
      ]);
      toast.success("Notifications marked as read");
    },
  });

  const markSeekerReadFn = useServerFn(markSeekerNotificationsRead);
  const markSeekerReadMutation = useMutation({
    mutationFn: () => markSeekerReadFn(),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["seeker", "header"] }),
        qc.invalidateQueries({ queryKey: ["seeker", "overview"] }),
      ]);
      toast.success("Notifications marked as read");
    },
  });

  const displayName =
    isEmployer && employerHeader?.owner_name
      ? employerHeader.owner_name
      : isSeeker && seekerHeader?.full_name
        ? seekerHeader.full_name
        : "";
  const initials = (
    displayName
      ? displayName
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? "")
          .join("")
      : (account.email || view.label).slice(0, 2).toUpperCase()
  );

  const companyMonogram = (employerHeader?.company.name || "CO")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  const overviewLabel = isAdmin ? "Dashboard" : "Overview";

  return (
    <div className={`recruit-dashboard${isAdmin ? " recruit-dashboard-admin" : ""}`}>
      <header className={`recruit-topbar${isAdmin ? " recruit-topbar-admin" : ""}`}>
        <div className="recruit-brand-group">
          <Brand inverse={isAdmin} />
          {isAdmin && <span className="admin-role-pill">Admin</span>}
          {isEmployer && <span className="employer-role-pill">Employer</span>}
        </div>
        <div className="recruit-topbar-right">
          {isAdmin && (
            <span className="admin-status-pill">
              <span className="admin-status-dot" aria-hidden="true" />
              All systems normal
            </span>
          )}

          {isEmployer && employerHeader && (
            <>
              <Link className="emp-company-chip" to="/employer/company">
                <span className="emp-company-monogram" aria-hidden="true">
                  {companyMonogram}
                </span>
                <span className="emp-company-chip-name">{employerHeader.company.name}</span>
                {employerHeader.company.verified && (
                  <span
                    className="emp-verified-check"
                    title="Verified employer"
                    aria-label="Verified"
                  >
                    <Check size={11} strokeWidth={3} />
                  </span>
                )}
              </Link>

              <div className="emp-notif-wrap">
                <button
                  type="button"
                  className="emp-notif-btn"
                  aria-label={`Notifications${employerHeader.unread_count > 0 ? `, ${employerHeader.unread_count} unread` : ""}`}
                  aria-expanded={notifOpen}
                  onClick={() => setNotifOpen((open) => !open)}
                >
                  <Bell size={18} />
                  {employerHeader.unread_count > 0 && (
                    <span className="emp-notif-badge" aria-hidden="true">
                      {employerHeader.unread_count}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="emp-notif-popover" role="region" aria-label="Notifications">
                    <div className="emp-notif-head">
                      <strong>Notifications</strong>
                      {employerHeader.notifications.some((n) => !n.read_at && !n.synthetic) && (
                        <button
                          type="button"
                          className="a04-undo-btn"
                          disabled={markReadMutation.isPending}
                          onClick={() => markReadMutation.mutate()}
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    {employerHeader.notifications.length === 0 ? (
                      <p className="emp-notif-empty">You&apos;re all caught up. No notifications yet.</p>
                    ) : (
                      <ul className="emp-notif-list">
                        {employerHeader.notifications.map((n) => (
                          <li key={n.id} className={n.read_at ? "" : "is-unread"}>
                            <strong>{n.title}</strong>
                            <p>{n.body}</p>
                            <small>{new Date(n.created_at).toLocaleDateString("en-NG")}</small>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="emp-notif-foot">
                      <Link
                        to="/employer/company"
                        className="me-inline-link"
                        onClick={() => setNotifOpen(false)}
                      >
                        Company verification status
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {isSeeker && seekerHeader && (
            <div className="emp-notif-wrap">
              <button
                type="button"
                className="emp-notif-btn"
                aria-label={`Notifications${seekerHeader.unread_count > 0 ? `, ${seekerHeader.unread_count} unread` : ""}`}
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((open) => !open)}
              >
                <Bell size={18} />
                {seekerHeader.unread_count > 0 && (
                  <span className="emp-notif-badge" aria-hidden="true">
                    {seekerHeader.unread_count}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="emp-notif-popover" role="region" aria-label="Notifications">
                  <div className="emp-notif-head">
                    <strong>Notifications</strong>
                    {seekerHeader.unread_count > 0 && (
                      <button
                        type="button"
                        className="a04-undo-btn"
                        disabled={markSeekerReadMutation.isPending}
                        onClick={() => markSeekerReadMutation.mutate()}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {seekerHeader.notifications.length === 0 ? (
                    <p className="emp-notif-empty">
                      You&apos;re all caught up. No notifications yet.
                    </p>
                  ) : (
                    <ul className="emp-notif-list">
                      {seekerHeader.notifications.map((n) => (
                        <li key={n.id} className={n.read_at ? "" : "is-unread"}>
                          <strong>{n.title}</strong>
                          <p>{n.body}</p>
                          <small>{new Date(n.created_at).toLocaleDateString("en-NG")}</small>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="emp-notif-foot">
                    <Link
                      to="/seeker/notifications"
                      className="me-inline-link"
                      onClick={() => setNotifOpen(false)}
                    >
                      All notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          <div
            className="recruit-account-menu"
            onMouseEnter={() => setAccountOpen(true)}
            onMouseLeave={() => setAccountOpen(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setAccountOpen(false);
            }}
          >
            <button
              type="button"
              className="recruit-account-trigger"
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              aria-label="Account menu"
              onClick={() => setAccountOpen((open) => !open)}
            >
              <span
                className={`recruit-avatar${
                  isAdmin ? " recruit-avatar-admin" : isEmployer ? " recruit-avatar-employer" : ""
                }`}
                aria-hidden="true"
              >
                {initials}
              </span>
              {!isEmployer && !isSeeker && (
                <span className="recruit-account-copy">
                  <strong>{isAdmin ? "Super admin" : view.label}</strong>
                  <small>{account.email}</small>
                </span>
              )}
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`recruit-account-caret${isAdmin ? " is-inverse" : ""}`}
              />
            </button>

            {accountOpen && (
              <div className="recruit-account-dropdown" role="menu" aria-label="Account actions">
                <div className="recruit-account-meta">
                  <strong>{displayName || view.label}</strong>
                  <small>{account.email}</small>
                </div>
                {isSeeker && (
                  <Link
                    role="menuitem"
                    to="/seeker/profile"
                    className="recruit-dropdown-link"
                    onClick={() => setAccountOpen(false)}
                  >
                    <UserRound size={15} aria-hidden="true" />
                    My profile
                  </Link>
                )}
                {isEmployer && (
                  <Link
                    role="menuitem"
                    to="/employer/company"
                    className="recruit-dropdown-link"
                    onClick={() => setAccountOpen(false)}
                  >
                    <Building2 size={15} aria-hidden="true" />
                    Company profile
                  </Link>
                )}
                <div className="recruit-dropdown-sep" role="separator" />
                <DashboardSignOut compact />
              </div>
            )}
          </div>
        </div>
      </header>

      <aside className="recruit-sidebar">
        {!isAdmin && !isEmployer && (
          <div className="recruit-role">
            <Icon size={18} />
            {view.label} workspace
          </div>
        )}
        <nav aria-label={isAdmin ? "Admin" : "Workspace navigation"}>
          <Link
            to={dashboardPaths[role]}
            className={
              activeItem === "Overview" || activeItem === "Dashboard" ? "recruit-nav-active" : ""
            }
            aria-current={
              activeItem === "Overview" || activeItem === "Dashboard" ? "page" : undefined
            }
          >
            <LayoutDashboard size={18} />
            <span>{overviewLabel}</span>
          </Link>
          {view.nav.map((item) => {
            const NavIcon = item.icon;
            const badgeCount =
              isAdmin && "countKey" in item && adminCounts ? adminCounts[item.countKey] : null;
            if ("to" in item) {
              const isNavActive =
                activeItem === item.label ||
                (item.label === "Vacancies" && activeItem === "Job postings");
              return (
                <Link
                  to={item.to}
                  className={isNavActive ? "recruit-nav-active" : ""}
                  aria-current={isNavActive ? "page" : undefined}
                  key={item.label}
                >
                  <NavIcon size={18} />
                  <span>{item.label}</span>
                  {badgeCount !== null && badgeCount > 0 && (
                    <span
                      className="admin-nav-count"
                      aria-label={`${badgeCount} waiting`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </Link>
              );
            }
            return (
              <span className="recruit-nav-upcoming" aria-disabled="true" key={item.label}>
                <NavIcon size={18} />
                <span>{item.label}</span>
                {badgeCount !== null && badgeCount > 0 ? (
                  <span
                    className="admin-nav-count"
                    aria-label={`${badgeCount} waiting`}
                  >
                    {badgeCount}
                  </span>
                ) : (
                  <small>Soon</small>
                )}
              </span>
            );
          })}
        </nav>
        {isAdmin && (
          <div className="admin-audit-note">
            Every admin action is recorded in the audit log, with who did it and when.
          </div>
        )}
        <div className="recruit-sidebar-bottom">
          {!isAdmin && (
            <p>
              Thoughtful matches.
              <br />
              Human decisions.
            </p>
          )}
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

export function DashboardSignOut({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
} = {}) {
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
  if (compact) {
    return (
      <div>
        <button
          type="button"
          role="menuitem"
          className="recruit-dropdown-signout"
          disabled={busy}
          onClick={() => void signOut()}
        >
          <LogOut size={15} aria-hidden="true" />
          {busy ? "Signing out…" : "Log out"}
        </button>
        {error && <p role="alert" style={{ margin: "6px 10px 0", fontSize: 12 }}>{error}</p>}
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        className={`button button-secondary${className ? ` ${className}` : ""}`}
        disabled={busy}
        onClick={() => void signOut()}
      >
        <LogOut size={16} />
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
