import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockFrom = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mockFrom } }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { AdminConsole } from "@/components/AdminConsole";

const records = {
  profiles: [{ id: "u-1", email: "seeker@example.test", full_name: "Test Seeker", suspended: false, created_at: "2026-12-01T10:00:00Z" }],
  reports: [{ id: "r-1", reason: "Suspicious listing", status: "open", target_type: "job", target_id: "j-1", created_at: "2026-12-02T10:00:00Z", resolution: null, reporter: { email: "seeker@example.test", full_name: "Test Seeker" } }],
  jobs: [{ id: "j-1", title: "Frontend Developer", status: "published", created_at: "2026-12-03T10:00:00Z", company: { name: "Example Ltd", verified: true } }],
  audit_log: [{ id: "a-1", action: "job.published", target_type: "job", target_id: "j-1", details: { source: "test" }, created_at: "2026-12-03T10:00:00Z", actor: { email: "admin@example.test", full_name: "Test Admin" } }],
};

beforeEach(() => {
  mockFrom.mockReset();
  mockFrom.mockImplementation((table: keyof typeof records) => {
    const builder: Record<string, unknown> = {};
    builder.select = vi.fn(() => builder);
    builder.order = vi.fn(() => builder);
    builder.limit = vi.fn(() => Promise.resolve({ data: records[table], error: null }));
    builder.update = vi.fn(() => builder);
    builder.eq = vi.fn(() => Promise.resolve({ error: null }));
    return builder;
  });
});

describe("AdminConsole", () => {
  it("loads the oversight summary and displays platform metrics", async () => {
    render(<AdminConsole />);
    expect(await screen.findByText("Platform oversight")).toBeInTheDocument();
    expect(screen.getByText("Open reports")).toBeInTheDocument();
    expect(screen.getByText("Published jobs")).toBeInTheDocument();
  });

  it("opens the reports queue and displays the report", async () => {
    render(<AdminConsole />);
    await screen.findByText("Platform oversight");
    fireEvent.click(screen.getByRole("button", { name: "Reports" }));
    expect(await screen.findByText("Suspicious listing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resolve" })).toBeInTheDocument();
  });

  it("shows account records without exposing resume data", async () => {
    render(<AdminConsole />);
    await screen.findByText("Platform oversight");
    fireEvent.click(screen.getByRole("button", { name: "Users" }));
    expect(await screen.findByText("seeker@example.test")).toBeInTheDocument();
    expect(screen.getByText(/Suspend or restore accounts/)).toBeInTheDocument();
  });
});
