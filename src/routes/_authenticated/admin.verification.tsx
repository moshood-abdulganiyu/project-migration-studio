import { useEffect, useMemo, useState } from "react";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  Download,
  ExternalLink,
  FileText,
  ShieldCheck,
  X,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { adminVerificationOptions } from "@/lib/company.queries";
import { decideCompanyVerification } from "@/lib/admin.functions";
import type { UploadedDocMeta, VerificationRisk } from "@/lib/company-profile";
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

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Screen() {
  return (
    <DashboardShell role="admin" activeItem="Employer verification">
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
  const [previewDoc, setPreviewDoc] = useState<{ label: string; doc: UploadedDocMeta } | null>(
    null,
  );
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const decideFn = useServerFn(decideCompanyVerification);
  const qc = useQueryClient();

  useEffect(() => {
    const dataUrl = previewDoc?.doc.data_url;
    if (!dataUrl || !dataUrl.startsWith("data:application/pdf")) {
      setPdfBlobUrl(null);
      return;
    }
    const base64 = dataUrl.split(",")[1];
    if (!base64) {
      setPdfBlobUrl(null);
      return;
    }
    try {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setPdfBlobUrl(blobUrl);
      return () => URL.revokeObjectURL(blobUrl);
    } catch {
      setPdfBlobUrl(null);
      return;
    }
  }, [previewDoc]);

  const todayIso = new Date().toISOString();

  const mutation = useMutation({
    mutationFn: decideFn,
    onSuccess: async (res) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "verification"] }),
        qc.invalidateQueries({ queryKey: ["admin", "nav-counts"] }),
        qc.invalidateQueries({ queryKey: ["company-profile"] }),
      ]);
      setNote("");
      const actionLabel =
        res.action === "approve"
          ? "approved"
          : res.action === "request_info"
            ? "updated with information request"
            : res.action === "reject"
              ? "rejected"
              : "returned to waiting queue";
      toast.success(`${res.company.name} ${actionLabel}`, {
        description: res.company.verified
          ? "This employer can now publish vacancies."
          : res.action === "undo"
            ? "You can now submit a new verification decision."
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

  const activeDocs = useMemo(() => {
    if (!active) return [];
    const list: Array<{ label: string; doc: UploadedDocMeta }> = [];
    if (active.meta.cac_certificate) {
      list.push({ label: "CAC certificate", doc: active.meta.cac_certificate });
    }
    if (active.meta.auth_letter) {
      list.push({ label: "Letter of authorisation", doc: active.meta.auth_letter });
    }
    return list;
  }, [active]);

  const activeStatus = active
    ? active.verified
      ? "approved"
      : active.meta.verification_status
    : "not_submitted";
  const isDecided =
    activeStatus === "approved" ||
    activeStatus === "info_requested" ||
    activeStatus === "rejected";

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
        <div className="match-pills" role="group" aria-label="Show">
          {(
            [
              ["waiting", `Waiting (${waiting.length})`],
              ["decided_today", `Decided today${decidedToday.length ? ` (${decidedToday.length})` : ""}`],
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
          <div className="match-list" role="list" aria-label="Queue">
            {filtered.map((company) => {
              const isSelected = active?.id === company.id;
              const status = company.verified ? "approved" : company.meta.verification_status;
              const pill =
                status === "approved"
                  ? { label: "Approved", className: "me-essentials-ok" }
                  : status === "info_requested"
                    ? { label: "Waiting on employer", className: "a04-pill-info" }
                    : status === "rejected"
                      ? { label: "Rejected", className: "me-essentials-warn" }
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
                    <span className={`me-essentials-pill ${pill.className}`}>{pill.label}</span>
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
                          activeStatus === "approved"
                            ? "me-essentials-ok"
                            : activeStatus === "info_requested"
                              ? "a04-pill-info"
                              : activeStatus === "rejected"
                                ? "me-essentials-warn"
                                : RISK_META[active.signals.risk].className
                        }`}
                      >
                        {activeStatus === "approved"
                          ? "Approved"
                          : activeStatus === "info_requested"
                            ? "Waiting on employer"
                            : activeStatus === "rejected"
                              ? "Rejected"
                              : RISK_META[active.signals.risk].label}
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

                {isDecided && (
                  <div
                    role="status"
                    className={`a04-decided-banner a04-decided-${activeStatus}`}
                  >
                    <div>
                      <strong>
                        {activeStatus === "approved"
                          ? "Approved."
                          : activeStatus === "info_requested"
                            ? "More information requested."
                            : "Rejected."}
                      </strong>{" "}
                      {activeStatus === "approved"
                        ? "This employer can now publish vacancies and displays a verified badge."
                        : activeStatus === "info_requested"
                          ? active.meta.admin_note ||
                            "The employer was notified to provide clearer details."
                          : active.meta.admin_note ||
                            "This employer cannot publish vacancies until re-verified."}
                    </div>
                    <button
                      type="button"
                      className="a04-undo-btn"
                      disabled={mutation.isPending}
                      onClick={() =>
                        mutation.mutate({
                          data: { companyId: active.id, action: "undo" },
                        })
                      }
                    >
                      Undo
                    </button>
                  </div>
                )}

                <div>
                  <h3 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 800 }}>
                    Details against the CAC register
                  </h3>
                  <div className="a04-table-wrap">
                    <table className="a04-table">
                      <thead>
                        <tr>
                          <th>Field</th>
                          <th>Submitted</th>
                          <th>CAC register</th>
                          <th>Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Company name</td>
                          <td>{active.name}</td>
                          <td>{active.signals.hasCompleteProfile ? active.name : "Incomplete"}</td>
                          <td>
                            <span
                              className={`me-essentials-pill ${
                                active.signals.hasCompleteProfile
                                  ? "me-essentials-ok"
                                  : "me-essentials-warn"
                              }`}
                            >
                              {active.signals.hasCompleteProfile ? "Match" : "Needs details"}
                            </span>
                          </td>
                        </tr>
                        <tr>
                          <td>RC number</td>
                          <td>{active.meta.rc_number || "—"}</td>
                          <td>{active.meta.rc_number || "Not provided"}</td>
                          <td>
                            <span
                              className={`me-essentials-pill ${
                                active.signals.hasRcNumber
                                  ? "me-essentials-ok"
                                  : "me-essentials-warn"
                              }`}
                            >
                              {active.signals.hasRcNumber ? "Found" : "Missing"}
                            </span>
                          </td>
                        </tr>
                        <tr>
                          <td>Status</td>
                          <td>—</td>
                          <td>{active.verified ? "Verified" : active.meta.verification_status}</td>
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
                          <td>{active.meta.offices || active.location || "—"}</td>
                          <td>
                            <span
                              className={`me-essentials-pill ${
                                active.location ? "me-essentials-ok" : "me-band-limited"
                              }`}
                            >
                              {active.location ? "Match" : "Missing"}
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="a04-docs-signals">
                  <div>
                    <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 800 }}>Documents</h3>
                    {activeDocs.length === 0 ? (
                      <div className="a04-doc-card">
                        <FileText size={17} />
                        <span style={{ flex: 1, fontSize: 13, color: "var(--muted)" }}>
                          No CAC certificate uploaded yet
                        </span>
                      </div>
                    ) : (
                      <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
                        {activeDocs.map((entry) => (
                          <div className="a04-doc-card" key={entry.label}>
                            <FileText size={17} style={{ flexShrink: 0 }} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <strong
                                title={entry.doc.name}
                                style={{
                                  display: "block",
                                  fontSize: 13,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {entry.doc.name}
                              </strong>
                              <small style={{ color: "var(--muted)", fontSize: 11 }}>
                                {entry.label} · {formatBytes(entry.doc.size_bytes)}
                              </small>
                            </div>
                            <button
                              type="button"
                              className="a04-open-btn"
                              onClick={() => setPreviewDoc(entry)}
                            >
                              Open
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 800 }}>
                      Other signals
                    </h3>
                    <ul className="a04-signals">
                      <li>
                        <span
                          className={`a04-signal-badge ${
                            active.signals.domainMatchesEmail === true ? "is-ok" : "is-warn"
                          }`}
                        >
                          {active.signals.domainMatchesEmail === true ? "✓" : "!"}
                        </span>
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
                          <span className="a04-signal-badge is-ok">✓</span>
                          <a
                            className="me-inline-link"
                            href={active.website}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {active.website} <ExternalLink size={12} />
                          </a>
                        </li>
                      )}
                      <li>
                        <span className="a04-signal-badge is-ok">✓</span>
                        <span>
                          {active.jobs_published} published · {active.jobs_draft} draft vacancies
                        </span>
                      </li>
                    </ul>
                  </div>
                </div>

                {!isDecided && (
                  <div className="a04-decision">
                    <h3 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 800 }}>Decision</h3>
                    <div className="match-pills" role="group" aria-label="Decision">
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
                            placeholder="Please upload a clearer copy of your CAC certificate so we can read the registration seal."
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
                            placeholder="The company name you gave does not match the company registered under this RC number."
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
                )}

                <footer className="me-footer">
                  <ShieldCheck size={15} />
                  <span>
                    Approval immediately enables vacancy publishing for this employer. Feedback
                    messages appear on the employer&apos;s Company profile page.
                  </span>
                </footer>
              </section>
            )}
          </div>
        </div>
      )}

      {previewDoc && (
        <div
          className="a04-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${previewDoc.label}: ${previewDoc.doc.name}`}
          onClick={() => setPreviewDoc(null)}
        >
          <div className="a04-modal" onClick={(e) => e.stopPropagation()}>
            <div className="a04-modal-head">
              <div>
                <strong>{previewDoc.doc.name}</strong>
                <small>
                  {previewDoc.label} · {formatBytes(previewDoc.doc.size_bytes)} · Uploaded{" "}
                  {new Date(previewDoc.doc.uploaded_at).toLocaleString("en-NG")}
                </small>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {pdfBlobUrl && (
                  <a
                    className="a04-open-btn"
                    href={pdfBlobUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={14} /> Open tab
                  </a>
                )}
                {previewDoc.doc.data_url && (
                  <a
                    className="a04-open-btn"
                    href={pdfBlobUrl ?? previewDoc.doc.data_url}
                    download={previewDoc.doc.name}
                  >
                    <Download size={14} /> Download
                  </a>
                )}
                <button
                  type="button"
                  className="a04-open-btn"
                  aria-label="Close document preview"
                  onClick={() => setPreviewDoc(null)}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
            <div className="a04-modal-body">
              {previewDoc.doc.data_url?.startsWith("data:image/") ? (
                <img
                  src={previewDoc.doc.data_url}
                  alt={previewDoc.doc.name}
                  style={{ maxWidth: "100%", maxHeight: "65vh", borderRadius: 8, margin: "0 auto", display: "block" }}
                />
              ) : pdfBlobUrl ? (
                <iframe
                  title={previewDoc.doc.name}
                  src={pdfBlobUrl}
                  style={{ width: "100%", height: "65vh", border: 0, borderRadius: 8 }}
                />
              ) : (
                <div className="p2-empty">
                  <FileText size={32} />
                  <h3>Preview unavailable for this upload</h3>
                  <p>
                    This document was uploaded before inline previews were enabled (or exceeds 2
                    MB). Ask the employer to re-upload the CAC certificate in{" "}
                    <strong>Company profile → Verification flow</strong> so it can be viewed here.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
