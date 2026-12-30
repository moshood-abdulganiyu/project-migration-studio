import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  BriefcaseBusiness,
  CheckCircle2,
  ClipboardList,
  FileSearch,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type Tab = "overview" | "reports" | "jobs" | "users" | "audit";
type Profile = { id: string; email: string; full_name: string; suspended: boolean; created_at: string };
type Report = {
  id: string;
  reason: string;
  status: string;
  target_type: string;
  target_id: string;
  created_at: string;
  resolution: string | null;
  reporter: { email: string; full_name: string } | null;
};
type Job = {
  id: string;
  title: string;
  status: "draft" | "published" | "closed";
  created_at: string;
  company: { name: string; verified: boolean } | null;
};
type AuditEntry = {
  id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor: { email: string; full_name: string } | null;
};

const tabs: { id: Tab; label: string; icon: typeof ShieldCheck }[] = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "reports", label: "Reports", icon: ClipboardList },
  { id: "jobs", label: "Job moderation", icon: BriefcaseBusiness },
  { id: "users", label: "Users", icon: Users },
  { id: "audit", label: "Audit log", icon: FileSearch },
];

function dateLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function StatusPill({ value }: { value: string }) {
  const tone = value === "resolved" || value === "published" ? "bg-emerald-50 text-emerald-700" : value === "dismissed" || value === "closed" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${tone}`}>{value}</span>;
}

export function AdminConsole() {
  const [tab, setTab] = useState<Tab>("overview");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [profileResult, reportResult, jobResult, auditResult] = await Promise.all([
      supabase.from("profiles").select("id,email,full_name,suspended,created_at").order("created_at", { ascending: false }).limit(100),
      supabase.from("reports").select("id,reason,status,target_type,target_id,created_at,resolution,reporter:profiles!reports_reporter_id_fkey(email,full_name)").order("created_at", { ascending: false }).limit(100),
      supabase.from("jobs").select("id,title,status,created_at,company:companies(name,verified)").order("created_at", { ascending: false }).limit(100),
      supabase.from("audit_log").select("id,action,target_type,target_id,details,created_at,actor:profiles!audit_log_actor_id_fkey(email,full_name)").order("created_at", { ascending: false }).limit(100),
    ]);
    const firstError = profileResult.error ?? reportResult.error ?? jobResult.error ?? auditResult.error;
    if (firstError) {
      setError("Some monitoring data could not be loaded. Check the administrator permissions and try again.");
    } else {
      setProfiles((profileResult.data ?? []) as Profile[]);
      setReports((reportResult.data ?? []) as unknown as Report[]);
      setJobs((jobResult.data ?? []) as unknown as Job[]);
      setAudit((auditResult.data ?? []) as unknown as AuditEntry[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openReports = reports.filter((report) => report.status === "open" || report.status === "reviewing");
  const publishedJobs = jobs.filter((job) => job.status === "published");
  const suspendedUsers = profiles.filter((profile) => profile.suspended);
  const filteredProfiles = useMemo(() => profiles.filter((profile) => `${profile.full_name} ${profile.email}`.toLowerCase().includes(search.toLowerCase())), [profiles, search]);
  const filteredReports = useMemo(() => reports.filter((report) => `${report.reason} ${report.target_type} ${report.reporter?.email ?? ""}`.toLowerCase().includes(search.toLowerCase())), [reports, search]);
  const filteredJobs = useMemo(() => jobs.filter((job) => `${job.title} ${job.company?.name ?? ""} ${job.status}`.toLowerCase().includes(search.toLowerCase())), [jobs, search]);
  const filteredAudit = useMemo(() => audit.filter((entry) => `${entry.action} ${entry.target_type} ${entry.actor?.email ?? ""}`.toLowerCase().includes(search.toLowerCase())), [audit, search]);

  async function updateReport(report: Report, status: "reviewing" | "resolved" | "dismissed") {
    setBusyId(report.id);
    const { error: updateError } = await supabase.from("reports").update({
      status,
      resolution: status === "resolved" ? "Reviewed by an administrator." : status === "dismissed" ? "Dismissed after administrator review." : null,
      resolved_at: status === "resolved" || status === "dismissed" ? new Date().toISOString() : null,
    }).eq("id", report.id);
    setBusyId(null);
    if (updateError) { toast.error("The report could not be updated."); return; }
    toast.success("Report status updated.");
    await load();
  }

  async function updateJob(job: Job, status: "published" | "closed") {
    setBusyId(job.id);
    const { error: updateError } = await supabase.from("jobs").update({ status }).eq("id", job.id);
    setBusyId(null);
    if (updateError) { toast.error("The job status could not be updated."); return; }
    toast.success(`Job ${status === "closed" ? "closed" : "published"}.`);
    await load();
  }

  async function setSuspended(profile: Profile) {
    setBusyId(profile.id);
    const client = supabase as unknown as {
      rpc(name: string, args: Record<string, unknown>): PromiseLike<{ error: unknown }>;
    };
    const { error: rpcError } = await client.rpc("admin_set_account_suspension", {
      p_user_id: profile.id,
      p_suspended: !profile.suspended,
    });
    setBusyId(null);
    if (rpcError) { toast.error("The account status could not be changed."); return; }
    toast.success(profile.suspended ? "Account restored." : "Account suspended.");
    await load();
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Platform administration</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Platform oversight</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Review reports, moderate job listings and inspect account activity. Access is enforced by the connected Supabase role policies.</p>
        </div>
        <button type="button" className="button button-secondary inline-flex items-center gap-2 self-start" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh data
        </button>
      </header>

      <nav aria-label="Administration sections" className="flex flex-wrap gap-2 border-b pb-3">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => { setTab(id); setSearch(""); }} aria-current={tab === id ? "page" : undefined}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${tab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
            <Icon size={16} />{label}
          </button>
        ))}
      </nav>

      {error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><AlertCircle size={18} className="mt-0.5 shrink-0 text-destructive" />{error}</div>}
      {loading ? <div role="status" className="rounded-xl border p-8 text-center text-sm text-muted-foreground">Loading administration data…</div> : (
        <>
          {tab === "overview" && <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Metric label="Accounts reviewed" value={profiles.length} detail="Latest 100 accounts" icon={Users} />
              <Metric label="Open reports" value={openReports.length} detail="Awaiting review" icon={ClipboardList} />
              <Metric label="Published jobs" value={publishedJobs.length} detail="Latest 100 listings" icon={BriefcaseBusiness} />
              <Metric label="Suspended accounts" value={suspendedUsers.length} detail="Within latest 100 accounts" icon={ShieldCheck} />
            </div>
            <section className="rounded-xl border bg-card p-5">
              <div className="flex items-center gap-2"><CheckCircle2 size={18} className="text-primary"/><h2 className="font-semibold">Administration checklist</h2></div>
              <ul className="mt-4 grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
                <li>Review new reports and record a resolution.</li><li>Check job listings for policy compliance.</li><li>Use the audit log to trace recorded administrative activity.</li><li>Review account status without exposing private CV contents.</li>
              </ul>
            </section>
          </>}

          {tab !== "overview" && <div className="relative max-w-md"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input aria-label="Search this section" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${tab}…`} className="w-full rounded-lg border bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"/></div>}
          {tab === "reports" && <section className="overflow-hidden rounded-xl border bg-card"><SectionHeading title="Reports queue" count={filteredReports.length}/>{filteredReports.length === 0 ? <EmptyState message="No reports match this search."/> : <div className="divide-y">{filteredReports.map((report) => <article key={report.id} className="space-y-3 p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><StatusPill value={report.status}/><span className="text-xs text-muted-foreground">{report.target_type} · {dateLabel(report.created_at)}</span></div><span className="text-xs text-muted-foreground">{report.reporter?.email ?? "Unknown reporter"}</span></div><p className="text-sm">{report.reason}</p><p className="break-all text-xs text-muted-foreground">Target: {report.target_id}</p><div className="flex flex-wrap gap-2">{report.status !== "reviewing" && report.status !== "resolved" && report.status !== "dismissed" && <button className="button button-secondary" disabled={busyId === report.id} onClick={() => void updateReport(report, "reviewing")}>Mark reviewing</button>}{report.status !== "resolved" && <button className="button button-primary" disabled={busyId === report.id} onClick={() => void updateReport(report, "resolved")}>Resolve</button>}{report.status !== "dismissed" && <button className="button button-secondary" disabled={busyId === report.id} onClick={() => void updateReport(report, "dismissed")}>Dismiss</button>}</div></article>)}</div>}</section>}
          {tab === "jobs" && <section className="overflow-hidden rounded-xl border bg-card"><SectionHeading title="Job moderation" count={filteredJobs.length}/>{filteredJobs.length === 0 ? <EmptyState message="No job listings match this search."/> : <div className="divide-y">{filteredJobs.map((job) => <article key={job.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{job.title}</h3><StatusPill value={job.status}/></div><p className="mt-1 text-sm text-muted-foreground">{job.company?.name ?? "Unknown company"} · {job.company?.verified ? "Verified company" : "Unverified company"}</p><p className="mt-1 text-xs text-muted-foreground">Created {dateLabel(job.created_at)}</p></div><div className="flex shrink-0 gap-2">{job.status === "published" ? <button className="button button-secondary" disabled={busyId === job.id} onClick={() => void updateJob(job, "closed")}>Close listing</button> : <button className="button button-primary" disabled={busyId === job.id || !job.company?.verified} title={!job.company?.verified ? "Only verified companies can have published listings." : undefined} onClick={() => void updateJob(job, "published")}>Publish</button>}</div></article>)}</div>}</section>}
          {tab === "users" && <section className="overflow-hidden rounded-xl border bg-card"><SectionHeading title="Account directory" count={filteredProfiles.length}/><p className="px-4 pb-3 text-xs text-muted-foreground">Suspend or restore accounts. Administrator accounts and your own account are protected by the database.</p>{filteredProfiles.length === 0 ? <EmptyState message="No accounts match this search."/> : <div className="divide-y">{filteredProfiles.map((profile) => <article key={profile.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-medium">{profile.full_name || "Name not provided"}</h3><p className="text-sm text-muted-foreground">{profile.email}</p><p className="mt-1 text-xs text-muted-foreground">Joined {dateLabel(profile.created_at)}</p></div><div className="flex items-center gap-2"><StatusPill value={profile.suspended ? "suspended" : "active"}/><button type="button" className="button button-secondary" disabled={busyId === profile.id} aria-label={`${profile.suspended ? "Restore" : "Suspend"} ${profile.email}`} onClick={() => void setSuspended(profile)}>{profile.suspended ? "Restore" : "Suspend"}</button></div></article>)}</div>}</section>}
          {tab === "audit" && <section className="overflow-hidden rounded-xl border bg-card"><SectionHeading title="Audit trail" count={filteredAudit.length}/>{filteredAudit.length === 0 ? <EmptyState message="No audit entries are available."/> : <div className="divide-y">{filteredAudit.map((entry) => <article key={entry.id} className="space-y-1 p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{entry.action}</strong><span className="text-xs text-muted-foreground">{dateLabel(entry.created_at)}</span></div><p className="text-sm text-muted-foreground">{entry.actor?.email ?? "System / deleted account"} · {entry.target_type}{entry.target_id ? ` · ${entry.target_id}` : ""}</p><details className="pt-1 text-xs"><summary className="cursor-pointer font-medium text-primary">View event details</summary><pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-3">{JSON.stringify(entry.details, null, 2)}</pre></details></article>)}</div>}</section>}
        </>
      )}
      <p className="text-xs text-muted-foreground">For privacy, this console does not display resume files or extracted CV contents. Results are limited to the latest 100 records per section.</p>
    </div>
  );
}

function Metric({ label, value, detail, icon: Icon }: { label: string; value: number; detail: string; icon: typeof ShieldCheck }) {
  return <article className="rounded-xl border bg-card p-4"><div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">{label}</span><Icon size={18} className="text-muted-foreground"/></div><p className="mt-3 text-3xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></article>;
}
function SectionHeading({ title, count }: { title: string; count: number }) { return <header className="flex items-center justify-between border-b px-4 py-4 sm:px-5"><h2 className="font-semibold">{title}</h2><span className="text-xs text-muted-foreground">{count} records</span></header>; }
function EmptyState({ message }: { message: string }) { return <p className="p-8 text-center text-sm text-muted-foreground">{message}</p>; }
