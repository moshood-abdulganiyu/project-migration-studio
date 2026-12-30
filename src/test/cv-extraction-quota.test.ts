import { describe, expect, it, vi } from "vitest";
import { consumeCvExtractionQuota } from "@/lib/phase-two.server";

function databaseResponse(data: unknown, error: { message: string } | null = null) {
  return { rpc: vi.fn().mockResolvedValue({ data, error }) } as never;
}

describe("CV extraction quota", () => {
  it("allows a request when the database quota RPC grants it", async () => {
    const db = databaseResponse({ allowed: true });
    await expect(consumeCvExtractionQuota(db, "user-1")).resolves.toBeUndefined();
    expect((db as { rpc: ReturnType<typeof vi.fn> }).rpc).toHaveBeenCalledWith(
      "consume_cv_extraction_quota",
      { p_user_id: "user-1" },
    );
  });

  it("rejects requests after the hourly limit and reports a retry window", async () => {
    const db = databaseResponse({ allowed: false, retry_after_seconds: 125 });
    await expect(consumeCvExtractionQuota(db, "user-1")).rejects.toThrow(/about 3 minute/);
  });

  it("fails closed if the database quota service is unavailable", async () => {
    const db = databaseResponse(null, { message: "function not found" });
    await expect(consumeCvExtractionQuota(db, "user-1")).rejects.toThrow(/temporarily unavailable/);
  });

  it("fails closed on an unexpected RPC response", async () => {
    const db = databaseResponse({ count: 1 });
    await expect(consumeCvExtractionQuota(db, "user-1")).rejects.toThrow(/temporarily unavailable/);
  });
});
