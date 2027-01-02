import { useMemo, useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/DashboardShell";
import { employerPipelineOptions } from "@/lib/employer-pipeline.queries";
import {
  getConversationMessages,
  sendApplicationMessage,
} from "@/lib/messages.functions";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/employer/messages")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "employer");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(employerPipelineOptions(null)).then(() => undefined),
  head: () =>
    dashboardHead(
      "Messages",
      "Talk to candidates inside SmartRecruit while keeping your email address private.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load messages</h1>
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
    <DashboardShell role="employer" activeItem="Messages">
      <EmployerMessagesView />
    </DashboardShell>
  );
}

function firstNameOf(label: string): string {
  return label.trim().split(/\s+/)[0] || "there";
}

function monogramOf(label: string): string {
  return (
    label
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "CA"
  );
}

function EmployerMessagesView() {
  const { data: pipeline } = useSuspenseQuery(employerPipelineOptions(null));
  const threads = pipeline.applicants;
  const [selectedId, setSelectedId] = useState<string | null>(
    threads[0]?.application_id ?? null,
  );
  const [draft, setDraft] = useState("");
  const qc = useQueryClient();

  const activeThread = useMemo(
    () => threads.find((t) => t.application_id === selectedId) ?? threads[0] ?? null,
    [selectedId, threads],
  );

  const loadMsgsFn = useServerFn(getConversationMessages);
  const sendMsgFn = useServerFn(sendApplicationMessage);

  const messagesQuery = useQuery({
    queryKey: ["messages", activeThread?.application_id ?? null],
    enabled: Boolean(activeThread?.application_id),
    queryFn: () =>
      loadMsgsFn({ data: { applicationId: activeThread!.application_id } }),
  });

  const sendMutation = useMutation({
    mutationFn: sendMsgFn,
    onSuccess: async () => {
      setDraft("");
      await qc.invalidateQueries({
        queryKey: ["messages", activeThread?.application_id ?? null],
      });
      toast.success("Message sent");
    },
    onError: (err) => {
      toast.error("Could not send message", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  function applyTemplate(kind: "interview" | "documents" | "closing") {
    if (!activeThread) return;
    const name = firstNameOf(activeThread.label);
    const role = activeThread.job_title;
    if (kind === "interview") {
      setDraft(
        `Hi ${name}, thanks for applying for the ${role} role. We would like to invite you to an interview. I will send the details shortly.`,
      );
    } else if (kind === "documents") {
      setDraft(
        `Hi ${name}, thanks for your application for ${role}. Could you please share any supporting certifications or portfolio samples ahead of our next review step?`,
      );
    } else {
      setDraft(
        `Hi ${name}, thank you for taking the time to apply for the ${role} role. After careful review, we will not be moving forward with your application on this occasion. We wish you all the best in your search.`,
      );
    }
  }

  return (
    <div className="e09-page">
      <div className="e09-header">
        <h1>Messages</h1>
        <p>Talk to candidates inside SmartRecruit. Your email address stays private.</p>
      </div>

      {messagesQuery.data?.tableMissing && (
        <div className="j10-hidden-alert" role="status" style={{ margin: 0 }}>
          Database setup needed: run the <code>public.messages</code> SQL snippet in Supabase to
          enable persistent message history. Templates and thread navigation are ready to use.
        </div>
      )}

      {threads.length === 0 ? (
        <section className="p2-panel">
          <div className="p2-empty">
            <MessageSquare size={32} />
            <h2>No conversations yet</h2>
            <p>Once job seekers apply to your vacancies, you can message them right here.</p>
          </div>
        </section>
      ) : (
        <div className="e09-shell">
          <aside className="e09-threads" aria-label="Candidate conversations">
            {threads.map((thread) => {
              const isSelected = activeThread?.application_id === thread.application_id;
              return (
                <button
                  key={thread.application_id}
                  type="button"
                  aria-pressed={isSelected}
                  className={`e09-thread-btn${isSelected ? " is-selected" : ""}`}
                  onClick={() => {
                    setSelectedId(thread.application_id);
                    setDraft("");
                  }}
                >
                  <span className="e09-monogram" aria-hidden="true">
                    {monogramOf(thread.label)}
                  </span>
                  <div className="e09-thread-copy">
                    <strong>{thread.label}</strong>
                    <small>
                      {thread.job_title} · {thread.status}
                    </small>
                  </div>
                </button>
              );
            })}
          </aside>

          <section className="e09-convo" aria-label="Active conversation">
            {activeThread && (
              <>
                <header className="e09-convo-head">
                  <div>
                    <h2>{activeThread.label}</h2>
                    <small>
                      {activeThread.job_title} ·{" "}
                      <span style={{ textTransform: "capitalize" }}>{activeThread.status}</span>
                    </small>
                  </div>
                  <div className="p2-actions">
                    <Link
                      className="button button-secondary"
                      to="/employer/jobs/$id/matches"
                      params={{ id: activeThread.job_id }}
                    >
                      View profile
                    </Link>
                    <Link className="button button-secondary" to="/employer/interviews">
                      Schedule interview
                    </Link>
                  </div>
                </header>

                <div className="e09-messages">
                  {messagesQuery.isLoading ? (
                    <p className="a04-muted">Loading conversation…</p>
                  ) : !messagesQuery.data || messagesQuery.data.messages.length === 0 ? (
                    <p className="e09-empty-msg">
                      No messages yet with {activeThread.label}. Pick a template below or write a
                      message to start the conversation.
                    </p>
                  ) : (
                    messagesQuery.data.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`e09-bubble-wrap${msg.is_mine ? " is-mine" : ""}`}
                      >
                        <div className={`e09-bubble${msg.is_mine ? " is-mine" : ""}`}>
                          {msg.body}
                        </div>
                        <small>
                          {msg.is_mine ? "You" : firstNameOf(activeThread.label)} ·{" "}
                          {new Date(msg.created_at).toLocaleString("en-NG", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </small>
                      </div>
                    ))
                  )}
                </div>

                <footer className="e09-composer">
                  <div className="e09-templates">
                    <span>Templates:</span>
                    <button
                      type="button"
                      className="e09-tpl-btn"
                      onClick={() => applyTemplate("interview")}
                    >
                      Invite to interview
                    </button>
                    <button
                      type="button"
                      className="e09-tpl-btn"
                      onClick={() => applyTemplate("documents")}
                    >
                      Ask for documents
                    </button>
                    <button
                      type="button"
                      className="e09-tpl-btn"
                      onClick={() => applyTemplate("closing")}
                    >
                      Not moving forward
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={4000}
                    placeholder="Write a message"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && draft.trim()) {
                        e.preventDefault();
                        sendMutation.mutate({
                          data: {
                            applicationId: activeThread.application_id,
                            body: draft,
                          },
                        });
                      }
                    }}
                  />
                  <div className="e09-send-row">
                    <small>Press Ctrl+Enter to send</small>
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={!draft.trim() || sendMutation.isPending}
                      onClick={() =>
                        sendMutation.mutate({
                          data: {
                            applicationId: activeThread.application_id,
                            body: draft,
                          },
                        })
                      }
                    >
                      {sendMutation.isPending ? "Sending…" : "Send"}
                    </button>
                  </div>
                </footer>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
