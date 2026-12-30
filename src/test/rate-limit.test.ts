import { beforeEach, describe, expect, it } from "vitest";
import { checkRateLimit, resetRateLimitsForTest } from "@/lib/rate-limit";

describe("checkRateLimit", () => {
  beforeEach(() => {
    resetRateLimitsForTest();
  });

  it("allows up to max calls within the window and blocks the next one", () => {
    const windowMs = 60 * 60 * 1000;
    const t0 = 1_000_000;

    for (let i = 0; i < 5; i += 1) {
      const res = checkRateLimit("cv:user-1", { max: 5, windowMs, now: t0 + i * 1000 });
      expect(res.allowed).toBe(true);
      expect(res.remaining).toBe(4 - i);
    }

    const blocked = checkRateLimit("cv:user-1", { max: 5, windowMs, now: t0 + 10_000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("isolates limits per user key", () => {
    const windowMs = 60 * 60 * 1000;
    const now = 2_000_000;

    for (let i = 0; i < 5; i += 1) {
      checkRateLimit("cv:user-a", { max: 5, windowMs, now });
    }

    expect(checkRateLimit("cv:user-a", { max: 5, windowMs, now }).allowed).toBe(false);
    expect(checkRateLimit("cv:user-b", { max: 5, windowMs, now }).allowed).toBe(true);
  });

  it("resets once the window expires", () => {
    const windowMs = 60 * 60 * 1000;
    const now = 3_000_000;

    for (let i = 0; i < 5; i += 1) {
      checkRateLimit("cv:user-c", { max: 5, windowMs, now });
    }
    expect(checkRateLimit("cv:user-c", { max: 5, windowMs, now }).allowed).toBe(false);

    const afterWindow = checkRateLimit("cv:user-c", {
      max: 5,
      windowMs,
      now: now + windowMs + 1,
    });
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(4);
  });
});
