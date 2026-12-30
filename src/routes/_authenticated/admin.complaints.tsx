import { useMemo, useState } from "react";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Flag } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { adminComplaintsOptions } from "@/lib/company.queries";
import { updateComplaintStatus } from "@/lib/admin.functions";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/admin/complaints")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "admin");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(adminComplaintsOptions()).then(() => undefined),
  head: () => dashboardHead("Complaints", "Review and resolve user reports and complaints."),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load complaints</h1>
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
    <DashboardShell role="admin" activeItem="Complaints">
      <ComplaintsView />
    </DashboardShell>
  );
}

function ComplaintsView() {
  const { data } = useSuspenseQuery(adminComplaintsOptions());
  const [filter, setFilter] = useState<"open" | "resolved" | "all">("open");
  const [selectedId, setSelectedId] = useState<string | null>(data.complaints[0]?.id ?? null);
  const [resolution, setResolution] = useState("");
  const qc = useQueryClient();
  const updateFn = useServerFn(updateComplaintStatus);

  const mutation = useMutation({
    mutationFn: updateFn,
    onSuccess: async (res) => {
      setResolution("");
      await qc.invalidateQueries({ queryKey: ["admin"] });
      toast.success(`Complaint marked ${res.status}`);
    },
    onError: (err) => {
      toast.error("Could not update complaint", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const filtered = useMemo(() => {
    if (filter === "open") {
      return data.complaints.filter((c) => c.status === "open" || c.status === "reviewing");
    }
    if (filter === "resolved") {
      return data.complaints.filter((c) => c.status === "resolved" || c.status === "dismissed");
    }
    return data.complaints;
  }, [data.complaints, filter]);

  const active = filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Complaints</h1>
          <p>Reports from job seekers and employers about people, messages, or postings.</p>
        </div>
      </div>

      <div className="match-pills">
        {(
          [
            [
              "open",
              `Open (${data.complaints.filter((c) => c.status === "open" || c.status === "reviewing").length})`,
            ],
            [
              "resolved",
              `Resolved (${data.complaints.filter((c) => c.status === "resolved" || c.status === "dismissed").length})`,
            ],
            ["all", `All (${data.complaints.length})`],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            className={`match-pill${filter === k ? " is-active" : ""}`}
            onClick={() => setFilter(k)}
          >
            {l}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <Flag size={32} />
            <h2>No complaints in this view</h2>
            <p>All caught up.</p>
          </div>
        </section>
      ) : (
        <div className="match-split">
          <div className="match-list">
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`match-list-card${active?.id === item.id ? " is-selected" : ""}`}
                onClick={() => setSelectedId(item.id)}
              >
                <div className="match-list-card-top">
                  <div className="match-list-card-copy">
                    <strong>{item.reason.slice(0, 60)}</strong>
                    <span>
                      {item.target_type} · by {item.reporter_name}
                    </span>
                  </div>
                  <span
                    className={`me-essentials-pill ${
                      item.status === "open" || item.status === "reviewing"
                        ? "me-essentials-warn"
                        : "me-essentials-ok"
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div className="match-detail">
            {active && (
              <section className="me-card">
                <div>
                  <h2 className="me-title">{active.target_type} complaint</h2>
                  <p className="me-subtitle">
                    Reported by {active.reporter_name} ({active.reporter_email}) ·{" "}
                    {new Date(active.created_at).toLocaleString("en-NG")}
                  </p>
                </div>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>{active.reason}</p>
                <label className="p2-field" style={{ margin: 0 }}>
                  <span>Resolution note</span>
                  <textarea
                    rows={3}
                    placeholder="Record the decision or note for the reporter."
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value)}
                  />
                </label>
                <div className="p2-actions">
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={mutation.isPending}
                    onClick={() =>
                      mutation.mutate({
                        data: { reportId: active.id, status: "reviewing", resolution },
                      })
                    }
                  >
                    Mark as in review
                  </button>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={mutation.isPending}
                    onClick={() =>
                      mutation.mutate({
                        data: { reportId: active.id, status: "resolved", resolution },
                      })
                    }
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    className="button a04-reject-btn"
                    disabled={mutation.isPending}
                    onClick={() =>
                      mutation.mutate({
                        data: { reportId: active.id, status: "dismissed", resolution },
                      })
                    }
                  >
                    Dismiss
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
