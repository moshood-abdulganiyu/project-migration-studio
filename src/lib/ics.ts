/**
 * Pure RFC 5545 .ics calendar invite generator for scheduled interviews.
 * Stores timestamps in UTC (`Z`) so calendar clients convert cleanly to Africa/Lagos or local time.
 */

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

export function buildInterviewIcs(input: {
  uid: string;
  title: string;
  description: string;
  location: string;
  scheduledAtIso: string;
  durationMinutes: number;
}): string {
  const start = new Date(input.scheduledAtIso);
  const end = new Date(start.getTime() + input.durationMinutes * 60 * 1000);
  const stamp = formatIcsUtc(new Date());

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SmartRecruit//Interviews//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(input.uid)}@smartrecruit`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(input.title)}`,
    `DESCRIPTION:${escapeIcsText(input.description)}`,
    `LOCATION:${escapeIcsText(input.location)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export function downloadIcsFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.endsWith(".ics") ? filename : `${filename}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Convert an Africa/Lagos (UTC+1, no DST) local date + time into a UTC ISO string. */
export function lagosLocalToUtcIso(dateStr: string, timeStr: string): string {
  const iso = `${dateStr}T${timeStr}:00+01:00`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Choose a valid interview date and time.");
  }
  return parsed.toISOString();
}

export function formatLagosDateParts(utcIso: string): {
  mon: string;
  day: string;
  time: string;
  full: string;
} {
  const date = new Date(utcIso);
  return {
    mon: date
      .toLocaleDateString("en-GB", { month: "short", timeZone: "Africa/Lagos" })
      .toUpperCase(),
    day: date.toLocaleDateString("en-GB", { day: "2-digit", timeZone: "Africa/Lagos" }),
    time: date.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Lagos",
    }),
    full: date.toLocaleString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Lagos",
    }),
  };
}
