import { describe, expect, it } from "vitest";
import { buildCsvReport, detectJobFlags } from "@/lib/admin-helpers";

describe("detectJobFlags", () => {
  it("flags upfront fee requests", () => {
    const flags = detectJobFlags(
      "Graduate Trainee",
      "Successful applicants will pay a registration fee of ₦5,000 before onboarding.",
    );
    expect(flags.map((f) => f.code)).toContain("fee_request");
  });

  it("flags off-platform WhatsApp/Telegram contact requests", () => {
    const flags = detectJobFlags(
      "Sales Associate",
      "Do not apply on the site. Send your CV directly on WhatsApp or Telegram.",
    );
    expect(flags.map((f) => f.code)).toContain("off_platform");
  });

  it("flags restrictive age or gender wording", () => {
    const flags = detectJobFlags(
      "Front Desk Officer",
      "Female only, must be under 25 only and based in Ikeja.",
    );
    expect(flags.map((f) => f.code)).toContain("discrimination");
  });

  it("returns no flags for a clean job posting", () => {
    const flags = detectJobFlags(
      "Senior Frontend Engineer",
      "Build accessible React and TypeScript interfaces with our product team in Lagos. Hybrid schedule, competitive salary, and health insurance.",
    );
    expect(flags).toEqual([]);
  });
});

describe("buildCsvReport", () => {
  it("quotes cells and neutralizes spreadsheet formula injection", () => {
    const csv = buildCsvReport(
      ["Name", "Note", "Count"],
      [
        ["Acme \"HQ\"", "=HYPERLINK(\"http://evil\")", 12],
        ["+1234", "-cmd|calc", "@sum(A1)"],
      ],
    );

    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe('"Name","Note","Count"');
    expect(lines[1]).toBe('"Acme ""HQ""","\'=HYPERLINK(""http://evil"")","12"');
    expect(lines[2]).toBe('"\'+1234","\'-cmd|calc","\'@sum(A1)"');
  });
});
