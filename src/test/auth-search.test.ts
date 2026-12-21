import { describe, expect, it } from "vitest";

import { validateAuthSearch } from "@/lib/auth-search";

describe("Authentication URL state", () => {
  it("opens the original job seeker sign-up variation", () => {
    expect(validateAuthSearch({ mode: "signup", role: "job_seeker" })).toEqual({ mode: "signup", role: "job_seeker" });
  });

  it("opens the original employer sign-up variation", () => {
    expect(validateAuthSearch({ mode: "signup", role: "employer" })).toEqual({ mode: "signup", role: "employer" });
  });

  it("supports password recovery and ignores invalid URL values", () => {
    expect(validateAuthSearch({ mode: "recovery", role: "admin" })).toEqual({ mode: "recovery" });
    expect(validateAuthSearch({ mode: "unexpected" })).toEqual({});
  });
});
