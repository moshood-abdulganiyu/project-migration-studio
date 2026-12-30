import { useMemo, useState } from "react";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { adminAccountsOptions } from "@/lib/company.queries";
import { toggleAccountSuspension } from "@/lib/admin.functions";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/admin/accounts")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "admin");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(adminAccountsOptions()).then(() => undefined),
  head: () =>
    dashboardHead("Accounts", "Manage job seeker, employer, and administrator accounts."),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load accounts</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

function Screen() {
  return (
    <DashboardShell role="admin" activeItem="Accounts">
      <AdminAccountsView />
    </DashboardShell>
  );
}

function AdminAccountsView() {
  const { data } = useSuspenseQuery(adminAccountsOptions());
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "job_seeker" | "employer" | "admin">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [selectedId, setSelectedId] = useState<string | null>(data.accounts[0]?.id ?? null);
  const qc = useQueryClient();
  const suspendFn = useServerFn(toggleAccountSuspension);

  const suspendMutation = useMutation({
    mutationFn: suspendFn,
    onSuccess: async (res) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "accounts"] }),
        qc.invalidateQueries({ queryKey: ["admin", "dashboard"] }),
      ]);
      toast.success(
        res.suspended ? `${res.full_name} suspended` : `${res.full_name} reactivated`,
      );
    },
    onError: (err) => {
      toast.error("Could not update account", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.accounts.filter((a) => {
      if (roleFilter !== "all" && a.role !== roleFilter) return false;
      if (statusFilter === "active" && a.suspended) return false;
      if (statusFilter === "suspended" && !a.suspended) return false;
      if (!q) return true;
      return (
        a.full_name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        (a.company_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [data.accounts, query, roleFilter, statusFilter]);

  const active = filtered.find((a) => a.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Accounts</h1>
          <p>Find any job seeker, employer or admin, and manage their account status.</p>
        </div>
      </div>

      <div className="match-toolbar">
        <label className="match-search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search by name, email or company"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="match-pills">
          {(
            [
              ["all", "All"],
              ["job_seeker", "Job seekers"],
              ["employer", "Employers"],
              ["admin", "Admins"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={`match-pill${roleFilter === k ? " is-active" : ""}`}
              onClick={() => setRoleFilter(k)}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="match-pills">
          {(
            [
              ["all", "Any status"],
              ["active", "Active"],
              ["suspended", "Suspended"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={`match-pill${statusFilter === k ? " is-active" : ""}`}
              onClick={() => setStatusFilter(k)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="match-split">
        <div className="a04-table-wrap" style={{ background: "var(--paper)" }}>
          <table className="a04-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((acc) => (
                <tr
                  key={acc.id}
                  onClick={() => setSelectedId(acc.id)}
                  style={{
                    cursor: "pointer",
                    background: active?.id === acc.id ? "oklch(0.975 0.015 183)" : undefined,
                  }}
                >
                  <td>
                    <strong style={{ display: "block" }}>{acc.company_name || acc.full_name}</strong>
                    <small style={{ color: "var(--muted)" }}>{acc.email}</small>
                  </td>
                  <td style={{ textTransform: "capitalize" }}>{acc.role.replace("_", " ")}</td>
                  <td>
                    <span
                      className={`me-essentials-pill ${
                        acc.suspended ? "me-essentials-warn" : "me-essentials-ok"
                      }`}
                    >
                      {acc.suspended ? "Suspended" : "Active"}
                    </span>
                  </td>
                  <td>{new Date(acc.created_at).toLocaleDateString("en-NG")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="match-detail">
          {active && (
            <section className="me-card">
              <div className="me-header">
                <span className="company-monogram">
                  {(active.company_name || active.full_name).slice(0, 2).toUpperCase()}
                </span>
                <div className="me-summary">
                  <h2 className="me-title">{active.company_name || active.full_name}</h2>
                  <p className="me-subtitle">{active.email}</p>
                </div>
              </div>
              <div className="me-categories">
                <div className="admin-detail-row">
                  <span>Role</span>
                  <strong style={{ textTransform: "capitalize" }}>
                    {active.role.replace("_", " ")}
                  </strong>
                </div>
                <div className="admin-detail-row">
                  <span>Status</span>
                  <span>{active.suspended ? "Suspended" : "Active"}</span>
                </div>
                {active.company_name && (
                  <div className="admin-detail-row">
                    <span>Verification</span>
                    <span>{active.company_verified ? "Verified" : "Unverified"}</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                className={`button ${active.suspended ? "button-primary" : "a04-reject-btn"}`}
                disabled={suspendMutation.isPending}
                onClick={() =>
                  suspendMutation.mutate({
                    data: { userId: active.id, suspended: !active.suspended },
                  })
                }
              >
                {active.suspended ? "Reactivate account" : "Suspend account"}
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
