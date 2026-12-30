import { describe, expect, it } from "vitest";
import { buildInterviewIcs, formatLagosDateParts, lagosLocalToUtcIso } from "@/lib/ics";

describe("Interview scheduling (.ics & Africa/Lagos timezone)", () => {
  it("converts Africa/Lagos (UTC+1) local date/time to UTC ISO", () => {
    expect(lagosLocalToUtcIso("2026-12-30", "10:00")).toBe("2026-12-30T09:00:00.000Z");
  });

  it("formats UTC timestamps back into Africa/Lagos time parts", () => {
    const parts = formatLagosDateParts("2026-12-30T09:00:00.000Z");
    expect(parts.mon).toBe("DEC");
    expect(parts.day).toBe("30");
    expect(parts.time).toBe("10:00");
  });

  it("generates a valid RFC 5545 .ics calendar invite", () => {
    const ics = buildInterviewIcs({
      uid: "int-123",
      title: "Interview: Investment Analyst (Kestrel Capital)",
      description: "First-round interview.",
      location: "https://meet.example/call",
      scheduledAtIso: "2026-12-30T09:00:00.000Z",
      durationMinutes: 45,
    });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("DTSTART:20261230T090000Z");
    expect(ics).toContain("DTEND:20261230T094500Z");
    expect(ics).toContain("SUMMARY:Interview: Investment Analyst (Kestrel Capital)");
    expect(ics).toContain("END:VCALENDAR");
  });
});
