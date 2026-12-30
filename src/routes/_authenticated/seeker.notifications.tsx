import { useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, BriefcaseBusiness, CheckCircle2, FileText, UserRound } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/DashboardShell";
import { seekerHeaderOptions } from "@/lib/seeker.queries";
import { markSeekerNotificationsRead } from "@/lib/seeker.functions";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/seeker/notifications")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "job_seeker");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(seekerHeaderOptions()).then(() => undefined),
  head: () =>
    dashboardHead("Notifications", "All updates on your job matches, applications, and profile."),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load notifications</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

type NotifTab = "all" | "unread" | "jobs" | "applications" | "profile";

function classifyNotif(title: string, body: string): Exclude<NotifTab, "all" | "unread"> {
  const text = `${title} ${body}`.toLowerCase();
  if (text.includes("application") || text.includes("interview") || text.includes("offer") || text.includes("shortlist")) {
    return "applications";
  }
  if (text.includes("profile") || text.includes("skill") || text.includes("cv")) {
    return "profile";
  }
  return "jobs";
}

function Screen() {
  return (
    <DashboardShell role="job_seeker" activeItem="Notifications">
      <SeekerNotificationsView />
    </DashboardShell>
  );
}

function SeekerNotificationsView() {
  const { data } = useSuspenseQuery(seekerHeaderOptions());
  const [tab, setTab] = useState<NotifTab>("all");
  const qc = useQueryClient();
  const markReadFn = useServerFn(markSeekerNotificationsRead);

  const markAllMutation = useMutation({
    mutationFn: () => markReadFn(),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["seeker", "header"] }),
        qc.invalidateQueries({ queryKey: ["seeker", "overview"] }),
      ]);
      toast.success("All notifications marked as read");
    },
  });

  const filtered = useMemo(() => {
    return data.notifications.filter((n) => {
      if (tab === "all") return true;
      if (tab === "unread") return !n.read_at;
      return classifyNotif(n.title, n.body) === tab;
    });
  }, [data.notifications, tab]);

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Notifications</h1>
          <p>
            {data.unread_count > 0
              ? `You have ${data.unread_count} unread ${data.unread_count === 1 ? "notification" : "notifications"}.`
              : "You're all caught up."}
          </p>
        </div>
        {data.unread_count > 0 && (
          <button
            type="button"
            className="button button-secondary"
            disabled={markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
          >
            Mark all as read
          </button>
        )}
      </div>

      <div className="match-pills" role="group" aria-label="Filter notifications">
        {(
          [
            ["all", `All (${data.notifications.length})`],
            ["unread", `Unread (${data.unread_count})`],
            ["jobs", "Jobs"],
            ["applications", "Applications"],
            ["profile", "Profile"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`match-pill${tab === key ? " is-active" : ""}`}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <Bell size={32} />
            <h2>No notifications here</h2>
            <p>Updates about matches, applications, and interviews will appear here.</p>
          </div>
        </section>
      ) : (
        <section className="j11-list-card">
          {filtered.map((item) => {
            const category = classifyNotif(item.title, item.body);
            const Icon =
              category === "applications"
                ? FileText
                : category === "profile"
                  ? UserRound
                  : BriefcaseBusiness;
            const linkTo =
              category === "applications"
                ? "/seeker/applications"
                : category === "profile"
                  ? "/seeker/profile"
                  : "/seeker/matches";
            const linkLabel =
              category === "applications"
                ? "View applications →"
                : category === "profile"
                  ? "Open profile →"
                  : "View matches →";

            return (
              <article
                className={`j11-item${item.read_at ? "" : " is-unread"}`}
                key={item.id}
              >
                <span className="j11-icon" aria-hidden="true">
                  <Icon size={17} />
                </span>
                <div className="j11-copy">
                  <div className="j11-copy-head">
                    <strong>{item.title}</strong>
                    <small>{new Date(item.created_at).toLocaleDateString("en-NG")}</small>
                  </div>
                  <p>{item.body}</p>
                  <Link className="me-inline-link" to={linkTo}>
                    {linkLabel}
                  </Link>
                </div>
                {!item.read_at ? (
                  <span className="j11-unread-dot" aria-label="Unread" />
                ) : (
                  <CheckCircle2 size={15} style={{ color: "var(--muted)", flexShrink: 0 }} aria-hidden="true" />
                )}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
