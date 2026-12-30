import { useState } from "react";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarDays, Download } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { Field } from "@/components/PhaseTwoFields";
import { employerInterviewsOptions } from "@/lib/employer-pipeline.queries";
import { cancelInterview, scheduleInterview } from "@/lib/employer-pipeline.functions";
import {
  buildInterviewIcs,
  downloadIcsFile,
  formatLagosDateParts,
  lagosLocalToUtcIso,
} from "@/lib/ics";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/employer/interviews")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "employer");
    if (to) throw redirect({ to });
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(employerInterviewsOptions()).then(() => undefined),
  head: () =>
    dashboardHead(
      "Interviews",
      "Schedule interviews in Africa/Lagos time and download .ics calendar invites.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load interviews</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
});

const DURATION_OPTIONS = [30, 45, 60] as const;

function defaultDate(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return tomorrow.toISOString().slice(0, 10);
}

function Screen() {
  return (
    <DashboardShell role="employer" activeItem="Interviews">
      <InterviewsView />
    </DashboardShell>
  );
}

function InterviewsView() {
  const { data } = useSuspenseQuery(employerInterviewsOptions());
  const [applicationId, setApplicationId] = useState(data.candidates[0]?.application_id ?? "");
  const [mode, setMode] = useState<"online" | "in_person">("online");
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("10:00");
  const [duration, setDuration] = useState<number>(45);
  const [meetingDetails, setMeetingDetails] = useState("");
  const qc = useQueryClient();

  const scheduleFn = useServerFn(scheduleInterview);
  const cancelFn = useServerFn(cancelInterview);

  const scheduleMutation = useMutation({
    mutationFn: scheduleFn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["employer", "interviews"] }),
        qc.invalidateQueries({ queryKey: ["employer", "pipeline"] }),
        qc.invalidateQueries({ queryKey: ["employer", "overview"] }),
      ]);
      toast.success("Interview scheduled", {
        description: "Stored in UTC and shown in Africa/Lagos (WAT) time.",
      });
    },
    onError: (err) => {
      toast.error("Could not schedule interview", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: cancelFn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["employer", "interviews"] }),
        qc.invalidateQueries({ queryKey: ["employer", "overview"] }),
      ]);
      toast.success("Interview cancelled");
    },
    onError: (err) => {
      toast.error("Could not cancel interview", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  return (
    <div className="e02-page">
      <div className="p2-heading" style={{ marginTop: 24, marginBottom: 0 }}>
        <div>
          <h1>Interviews</h1>
          <p>Schedule interviews (displayed in Africa/Lagos · WAT) and download .ics invites.</p>
        </div>
      </div>

      <div className="e02-middle-grid">
        <section className="p2-panel e02-card">
          <h2>Schedule an interview</h2>
          {data.candidates.length === 0 ? (
            <div className="p2-empty">
              <CalendarDays size={30} />
              <p>No active applicants yet. Once candidates apply, you can schedule interviews here.</p>
              <Link className="button button-secondary" to="/employer/applicants">
                Go to applicants
              </Link>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!applicationId) {
                  toast.error("Select a candidate first.");
                  return;
                }
                try {
                  const scheduledAtUtc = lagosLocalToUtcIso(date, time);
                  scheduleMutation.mutate({
                    data: {
                      applicationId,
                      scheduledAtUtc,
                      durationMinutes: duration,
                      mode,
                      meetingDetails,
                    },
                  });
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Invalid date/time");
                }
              }}
            >
              <Field label="Candidate & vacancy">
                <select
                  value={applicationId}
                  onChange={(e) => setApplicationId(e.target.value)}
                  style={{
                    minHeight: 44,
                    padding: "0 12px",
                    borderRadius: 10,
                    border: "1px solid var(--line)",
                    background: "var(--paper)",
                  }}
                >
                  {data.candidates.map((c) => (
                    <option key={c.application_id} value={c.application_id}>
                      {c.candidate_label} — {c.job_title} ({c.status})
                    </option>
                  ))}
                </select>
              </Field>

              <div className="e04-pill-block">
                <strong>Type</strong>
                <div className="match-pills" role="group" aria-label="Interview type">
                  <button
                    type="button"
                    className={`match-pill${mode === "online" ? " is-active" : ""}`}
                    onClick={() => setMode("online")}
                  >
                    Video call
                  </button>
                  <button
                    type="button"
                    className={`match-pill${mode === "in_person" ? " is-active" : ""}`}
                    onClick={() => setMode("in_person")}
                  >
                    In person
                  </button>
                </div>
              </div>

              <div className="p2-grid">
                <Field label="Date">
                  <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
                </Field>
                <Field label="Start time (Africa/Lagos)">
                  <input type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
                </Field>
              </div>

              <div className="e04-pill-block">
                <strong>Length</strong>
                <div className="match-pills" role="group" aria-label="Duration">
                  {DURATION_OPTIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      className={`match-pill${duration === mins ? " is-active" : ""}`}
                      onClick={() => setDuration(mins)}
                    >
                      {mins} min
                    </button>
                  ))}
                </div>
              </div>

              <Field label={mode === "online" ? "Meeting link" : "Office address"}>
                <input
                  type="text"
                  placeholder={
                    mode === "online"
                      ? "https://meet.google.com/..."
                      : "12 Kofo Abayomi Street, Victoria Island, Lagos"
                  }
                  value={meetingDetails}
                  onChange={(e) => setMeetingDetails(e.target.value)}
                />
              </Field>

              <button
                type="submit"
                className="button button-primary"
                disabled={scheduleMutation.isPending}
              >
                {scheduleMutation.isPending ? "Sending invite…" : "Send invite"}
              </button>
            </form>
          )}
        </section>

        <section className="p2-panel e02-card">
          <h2>Upcoming</h2>
          {data.interviews.length === 0 ? (
            <div className="e02-empty-mini">
              <CalendarDays size={24} />
              <p>No interviews scheduled yet.</p>
            </div>
          ) : (
            <div className="e02-interview-list">
              {data.interviews.map((item) => {
                const when = formatLagosDateParts(item.scheduled_at);
                return (
                  <div className="e08-row" key={item.id}>
                    <span className="e02-date-tile">
                      <small>{when.mon}</small>
                      <strong>{when.day}</strong>
                    </span>
                    <div className="e02-todo-copy">
                      <strong>{item.candidate_label}</strong>
                      <small>
                        {when.time} WAT · {item.duration_minutes} min ·{" "}
                        {item.mode === "online" ? "Video call" : "In person"} · {item.job_title}
                      </small>
                      {item.meeting_details && (
                        <small style={{ color: "var(--teal-dark)" }}>{item.meeting_details}</small>
                      )}
                      <div className="p2-actions" style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          className="a04-open-btn"
                          onClick={() => {
                            const ics = buildInterviewIcs({
                              uid: item.id,
                              title: `Interview: ${item.job_title} (${data.company_name})`,
                              description: `Interview with ${item.candidate_label} for ${item.job_title}.`,
                              location: item.meeting_details || (item.mode === "online" ? "Online" : "In person"),
                              scheduledAtIso: item.scheduled_at,
                              durationMinutes: item.duration_minutes,
                            });
                            downloadIcsFile(`interview-${item.id.slice(0, 8)}.ics`, ics);
                          }}
                        >
                          <Download size={13} /> .ics
                        </button>
                        <button
                          type="button"
                          className="a04-open-btn"
                          style={{ color: "var(--destructive)" }}
                          disabled={cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate({ data: { interviewId: item.id } })}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
