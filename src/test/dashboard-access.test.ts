import { describe, expect, it } from "vitest";
import { accountDestination, dashboardRedirect, type AccountAccess, type AccountRole } from "@/lib/dashboard-access";
const account = (role: AccountRole | null, suspended = false): AccountAccess => ({ userId: "test", email: "", role, suspended });
describe("Role dashboard access", () => {
  it.each([
    ["job_seeker", "/seeker/dashboard"], ["employer", "/employer/dashboard"], ["admin", "/admin/dashboard"],
  ] as const)("routes %s workspace to %s", (role, path) => expect(accountDestination(account(role))).toBe(path));
  it.each(["job_seeker", "employer", "admin"] as const)("allows only the %s dashboard for that role", role => {
    expect(dashboardRedirect(account(role), role)).toBeNull();
    for (const other of ["job_seeker", "employer", "admin"] as const) {
      if (other !== role) expect(dashboardRedirect(account(other), role)).toBe(accountDestination(account(other)));
    }
  });
  it("keeps a missing role away from all dashboards", () => {
    expect(accountDestination(account(null))).toBe("/workspace");
    expect(dashboardRedirect(account(null), "admin")).toBe("/workspace");
  });
  it.each(["job_seeker", "employer", "admin"] as const)("denies suspended %s accounts", role => {
    expect(accountDestination(account(role, true))).toBe("/workspace");
    expect(dashboardRedirect(account(role, true), role)).toBe("/workspace");
  });
});
