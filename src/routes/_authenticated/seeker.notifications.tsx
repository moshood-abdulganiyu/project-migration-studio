import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, BriefcaseBusiness, Check, CheckCircle2, FileText, UserRound } from "lucide-react";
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
type Channel = "app" | "email" | "sms";
type AlertFrequency = "instant" | "daily" | "weekly";

type NotifSettings = {
  channels: Record<string, Record<Channel, boolean>>;
  frequency: AlertFrequency;
  quietHours: boolean;
};

const SETTING_GROUPS = [
  {
    key: "matches",
    title: "New jobs that match my CV",
    desc: "When matching finds new jobs for you",
  },
  {
    key: "applications",
    title: "Application updates",
    desc: "Viewed, interview invites, offers and decisions",
  },
  {
    key: "closing",
    title: "Saved jobs closing soon",
    desc: "3 days before a saved job closes",
  },
  {
    key: "profileViews",
    title: "Employers viewing my profile",
    desc: "Only if your profile is visible to employers",
  },
  {
    key: "tips",
    title: "Tips to improve my matches",
    desc: "Skills that would raise your scores",
  },
] as const;

const DEFAULT_SETTINGS: NotifSettings = {
  channels: {
    matches: { app: true, email: true, sms: false },
    applications: { app: true, email: true, sms: true },
    closing: { app: true, email: false, sms: false },
    profileViews: { app: true, email: false, sms: false },
    tips: { app: false, email: true, sms: false },
  },
  frequency: "daily",
  quietHours: true,
};

const STORAGE_KEY = "smartrecruit:seeker-notif-settings";

function classifyNotif(title: string, body: string): Exclude<NotifTab, "all" | "unread"> {
  const text = `${title} ${body}`.toLowerCase();
  if (
    text.includes("application") ||
    text.includes("interview") ||
    text.includes("offer") ||
    text.includes("shortlist")
  ) {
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
  const [settings, setSettings] = useState<NotifSettings>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved) as NotifSettings;
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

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

  function toggleChannel(groupKey: string, channel: Channel) {
    setSettings((prev) => {
      const group = prev.channels[groupKey] ?? { app: true, email: false, sms: false };
      return {
        ...prev,
        channels: {
          ...prev.channels,
          [groupKey]: { ...group, [channel]: !group[channel] },
        },
      };
    });
  }

  return (
    <div className="j11-page">
      <div className="j04-head">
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

      <div className="j11-layout">
        <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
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
                    ? "Track it →"
                    : category === "profile"
                      ? "Profile visibility →"
                      : "See the jobs →";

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
                      <CheckCircle2
                        size={15}
                        style={{ color: "var(--muted)", flexShrink: 0 }}
                        aria-hidden="true"
                      />
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </div>

        <aside className="j11-settings-card" aria-label="Notification settings">
          <h2>Notification settings</h2>
          <p className="a04-muted" style={{ margin: "0 0 14px" }}>
            Choose what you hear about and where. Tap a channel to turn it on or off.
          </p>

          <div className="j11-setting-list">
            {SETTING_GROUPS.map((group) => {
              const groupState = settings.channels[group.key] ?? {
                app: true,
                email: false,
                sms: false,
              };
              return (
                <div className="j11-setting-row" key={group.key}>
                  <strong>{group.title}</strong>
                  <small>{group.desc}</small>
                  <div className="j11-channel-row">
                    {(
                      [
                        { id: "app", label: "App" },
                        { id: "email", label: "Email" },
                        { id: "sms", label: "SMS" },
                      ] as const
                    ).map((ch) => {
                      const active = Boolean(groupState[ch.id]);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          aria-pressed={active}
                          className={`j11-channel-pill${active ? " is-active" : ""}`}
                          onClick={() => toggleChannel(group.key, ch.id)}
                        >
                          {active && <Check size={12} strokeWidth={2.5} />}
                          {ch.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="j11-setting-row">
              <strong>How often to send job alerts</strong>
              <div className="j11-channel-row" style={{ marginTop: 6 }}>
                {(
                  [
                    { id: "instant", label: "As soon as they appear" },
                    { id: "daily", label: "Once a day" },
                    { id: "weekly", label: "Once a week" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={settings.frequency === opt.id}
                    className={`j11-freq-pill${settings.frequency === opt.id ? " is-active" : ""}`}
                    onClick={() => setSettings((prev) => ({ ...prev, frequency: opt.id }))}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="j11-setting-row" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div>
                <strong>Quiet hours</strong>
                <small>No SMS or email between 9 pm and 7 am</small>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.quietHours}
                aria-label="Toggle quiet hours"
                className={`j11-switch${settings.quietHours ? " is-on" : ""}`}
                onClick={() =>
                  setSettings((prev) => ({ ...prev, quietHours: !prev.quietHours }))
                }
              >
                <span />
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
