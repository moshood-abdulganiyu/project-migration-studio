import { useMemo, useState } from "react";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  ShieldCheck,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { adminVerificationOptions } from "@/lib/company.queries";
import { decideCompanyVerification } from "@/lib/admin.functions";
import type { VerificationRisk } from "@/lib/company-profile";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/admin/verification")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "admin");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(adminVerificationOptions()).then(() => undefined),
  head: () =>
    dashboardHead(
      "Employer verification",
      "Check each company against the CAC register before its vacancies can go live.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load verification queue</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

type QueueFilter = "waiting" | "decided_today" | "all";
type DecisionMode = "approve" | "request_info" | "reject";

const RISK_META: Record<VerificationRisk, { label: string; className: string }> = {
  looks_good: { label: "Looks good", className: "me-band-strong" },
  needs_look: { label: "Needs a look", className: "me-band-limited" },
  high_risk: { label: "High risk", className: "me-essentials-warn" },
};

function isSameUtcDay(iso: string | null, refIso: string): boolean {
  if (!iso) return false;
  return iso.slice(0, 10) === refIso.slice(0, 10);
}

function Screen() {
  return (
    <DashboardShell role="admin" activeItem="Company verification">
      <AdminVerificationView />
    </DashboardShell>
  );
}

function AdminVerificationView() {
  const { data } = useSuspenseQuery(adminVerificationOptions());
  const [filter, setFilter] = useState<QueueFilter>("waiting");
  const [selectedId, setSelectedId] = useState<string | null>(data.companies[0]?.id ?? null);
  const [decision, setDecision] = useState<DecisionMode>("approve");
  const [note, setNote] = useState("");
  const decideFn = useServerFn(decideCompanyVerification);
  const qc = useQueryClient();

  const todayIso = new Date().toISOString();

  const mutation = useMutation({
    mutationFn: decideFn,
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["admin", "verification"] });
      await qc.invalidateQueries({ queryKey: ["company-profile"] });
      setNote("");
      const actionLabel =
        res.action === "approve"
          ? "approved"
          : res.action === "request_info"
            ? "updated with information request"
            : "rejected";
      toast.success(`${res.company.name} ${actionLabel}`, {
        description: res.company.verified
          ? "This employer can now publish vacancies."
          : "The employer will see your feedback on their company profile.",
      });
    },
    onError: (err) => {
      toast.error("Decision could not be saved", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const waiting = useMemo(() => data.companies.filter((c) => !c.verified), [data.companies]);
  const decidedToday = useMemo(
    () => data.companies.filter((c) => isSameUtcDay(c.meta.decided_at, todayIso)),
    [data.companies, todayIso],
  );

  const filtered = useMemo(() => {
    if (filter === "waiting") return waiting;
    if (filter === "decided_today") return decidedToday;
    return data.companies;
  }, [data.companies, decidedToday, filter, waiting]);

  const active = filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="match-page">
      <div className="p2-heading">
        <div>
          <p className="eyebrow">TRUST &amp; SAFETY</p>
          <h1>Employer verification</h1>
          <p>Check each company against the CAC register before its vacancies can go live.</p>
        </div>
        <span className="recruit-badge">
          <ShieldCheck size={15} />
          Admin verification queue
        </span>
      </div>

      <div className="match-toolbar">
        <div className="match-pills" role="group" aria-label="Filter organisations">
          {(
            [
              ["waiting", `Waiting (${waiting.length})`],
              ["decided_today", `Decided today (${decidedToday.length})`],
              ["all", `All (${data.companies.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`match-pill${filter === key ? " is-active" : ""}`}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <Building2 size={32} />
            <h2>{filter === "waiting" ? "All caught up" : "No organisations in this view"}</h2>
            <p>
              {filter === "waiting"
                ? "No employer organisations are currently awaiting verification."
                : "Try switching to another filter tab."}
            </p>
          </div>
        </section>
      ) : (
        <div className="match-split">
          <div className="match-list" role="list" aria-label="Employer organisations">
            {filtered.map((company) => {
              const isSelected = active?.id === company.id;
              const risk = company.verified
                ? { label: "Verified", className: "me-essentials-ok" }
                : RISK_META[company.signals.risk];
              return (
                <button
                  key={company.id}
                  type="button"
                  role="listitem"
                  className={`match-list-card${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedId(company.id);
                    setDecision("approve");
                    setNote("");
                  }}
                >
                  <div className="match-list-card-top">
                    <div className="match-list-card-copy">
                      <strong>{company.name}</strong>
                      <span>{company.signals.summary}</span>
                    </div>
                    <span className={`me-essentials-pill ${risk.className}`}>{risk.label}</span>
                  </div>
                  <div className="match-list-card-meta">
                    <span>
                      Submitted{" "}
                      {new Date(company.meta.submitted_at || company.created_at).toLocaleDateString(
                        "en-NG",
                      )}
                    </span>
                    {company.meta.rc_number && <span>{company.meta.rc_number}</span>}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="match-detail">
            {active && (
              <section className="me-card" aria-label={`Review ${active.name}`}>
                <div className="me-header">
                  <span className="company-monogram" aria-hidden="true">
                    {active.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="me-summary" style={{ flex: 1 }}>
                    <div className="me-badges" style={{ justifyContent: "space-between" }}>
                      <h2 className="me-title">{active.name}</h2>
                      <span
                        className={`me-essentials-pill ${
                          active.verified
                            ? "me-essentials-ok"
                            : RISK_META[active.signals.risk].className
                        }`}
                      >
                        {active.verified ? "Verified" : RISK_META[active.signals.risk].label}
                      </span>
                    </div>
                    <p className="me-subtitle">
                      {[
                        active.meta.industry || "Industry not set",
                        active.location || "Location not set",
                        `submitted ${new Date(
                          active.meta.submitted_at || active.created_at,
                        ).toLocaleDateString("en-NG")}`,
                      ].join(" · ")}
                    </p>
                    <p className="me-counts">
                      Registered by {active.owner_name} · {active.owner_email || "no email"}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 800 }}>
                    Details against the CAC register
                  </h3>
                  <div className="a04-table-wrap">
                    <table className="a04-table">
                      <thead>
                        <tr>
                          <th>Field</th>
                          <th>Submitted</th>
                          <th>Check</th>
                          <th>Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Company name</td>
                          <td>{active.name}</td>
                          <td>Profile complete</td>
                          <td>
                            <span
                              className={`me-essentials-pill ${
                                active.signals.hasCompleteProfile
                                  ? "me-essentials-ok"
                                  : "me-essentials-warn"
                              }`}
                            >
                              {active.signals.hasCompleteProfile ? "Complete" : "Needs details"}
                            </span>
                          </td>
                        </tr>
                        <tr>
                          <td>RC number</td>
                          <td>{active.meta.rc_number || "—"}</td>
                          <td>Format check</td>
                          <td>
                            <span
                              className={`me-essentials-pill ${
                                active.signals.hasRcNumber
                                  ? "me-essentials-ok"
                                  : "me-essentials-warn"
                              }`}
                            >
                              {active.signals.hasRcNumber ? "Provided" : "Missing"}
                            </span>
                          </td>
                        </tr>
                        <tr>
                          <td>Status</td>
                          <td>{active.verified ? "Verified" : active.meta.verification_status}</td>
                          <td>{active.jobs_total} vacancies</td>
                          <td>
                            <span
                              className={`me-essentials-pill ${
                                active.verified ? "me-essentials-ok" : "me-band-limited"
                              }`}
                            >
                              {active.verified ? "Active" : "Pending"}
                            </span>
                          </td>
                        </tr>
                        <tr>
                          <td>Address</td>
                          <td>{active.location || "—"}</td>
                          <td>{active.meta.offices || "Primary office"}</td>
                          <td>
                            <span
                              className={`me-essentials-pill ${
                                active.location ? "me-essentials-ok" : "me-band-limited"
                              }`}
                            >
                              {active.location ? "Provided" : "Missing"}
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="p2-grid">
                  <div>
                    <h3 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 800 }}>Documents</h3>
                    <div className="a04-doc-card">
                      <FileText size={16} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ display: "block", fontSize: 12 }}>
                          {active.meta.cac_certificate?.name ?? "No CAC certificate uploaded"}
                        </strong>
                        {active.meta.auth_letter && (
                          <small style={{ color: "var(--muted)", fontSize: 11 }}>
                            Auth letter: {active.meta.auth_letter.name}
                          </small>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 800 }}>
                      Other signals
                    </h3>
                    <ul className="a04-signals">
                      <li>
                        {active.signals.domainMatchesEmail === true ? (
                          <CheckCircle2 size={14} className="a04-ok" />
                        ) : (
                          <AlertTriangle size={14} className="a04-warn" />
                        )}
                        <span>
                          {active.signals.domainMatchesEmail === true
                            ? "Work email matches company website domain"
                            : active.website
                              ? "Email domain differs from company website"
                              : "No company website provided yet"}
                        </span>
                      </li>
                      {active.website && (
                        <li>
                          <ExternalLink size={14} className="a04-ok" />
                          <a
                            className="me-inline-link"
                            href={active.website}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {active.website}
                          </a>
                        </li>
                      )}
                      <li>
                        <CheckCircle2 size={14} className="a04-ok" />
                        <span>
                          {active.jobs_published} published · {active.jobs_draft} draft vacancies
                        </span>
                      </li>
                    </ul>
                  </div>
                </div>

                <div className="a04-decision">
                  <h3 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 800 }}>Decision</h3>
                  <div className="match-pills" role="group" aria-label="Verification decision">
                    {(
                      [
                        ["approve", "Approve"],
                        ["request_info", "Ask for more information"],
                        ["reject", "Reject"],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        className={`match-pill${decision === mode ? " is-active" : ""}`}
                        aria-pressed={decision === mode}
                        onClick={() => setDecision(mode)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {decision === "approve" && (
                    <div style={{ marginTop: 14 }}>
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={mutation.isPending}
                        onClick={() =>
                          mutation.mutate({
                            data: { companyId: active.id, action: "approve" },
                          })
                        }
                      >
                        {mutation.isPending ? "Approving…" : "Approve employer"}
                      </button>
                    </div>
                  )}

                  {decision === "request_info" && (
                    <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
                      <label className="p2-field" style={{ margin: 0 }}>
                        <span>Message to the employer</span>
                        <textarea
                          rows={3}
                          placeholder="e.g. Please upload a clearer copy of your CAC certificate so we can read the registration seal."
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                        />
                      </label>
                      <div>
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={mutation.isPending}
                          onClick={() =>
                            mutation.mutate({
                              data: {
                                companyId: active.id,
                                action: "request_info",
                                note,
                              },
                            })
                          }
                        >
                          {mutation.isPending ? "Sending…" : "Send request"}
                        </button>
                      </div>
                    </div>
                  )}

                  {decision === "reject" && (
                    <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
                      <label className="p2-field" style={{ margin: 0 }}>
                        <span>Reason (sent to the employer)</span>
                        <textarea
                          rows={3}
                          placeholder="e.g. The company name you gave does not match the company registered under this RC number."
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                        />
                      </label>
                      <div>
                        <button
                          type="button"
                          className="button a04-reject-btn"
                          disabled={mutation.isPending}
                          onClick={() =>
                            mutation.mutate({
                              data: {
                                companyId: active.id,
                                action: "reject",
                                note,
                              },
                            })
                          }
                        >
                          {mutation.isPending ? "Rejecting…" : "Reject verification"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <footer className="me-footer">
                  <ShieldCheck size={15} />
                  <span>
                    Approval immediately enables vacancy publishing for this employer. Feedback
                    messages are visible on the employer&apos;s Company profile page.
                  </span>
                </footer>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
