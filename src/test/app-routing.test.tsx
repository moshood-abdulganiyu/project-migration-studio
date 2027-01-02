import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it.each([
    "/auth",
    "/privacy",
    "/workspace",
    "/seeker/dashboard",
    "/seeker/profile",
    "/seeker/find-matches",
    "/seeker/matches",
    "/seeker/applications",
    "/seeker/notifications",
    "/seeker/saved",
    "/employer/dashboard",
    "/employer/company",
    "/employer/applicants",
    "/employer/interviews",
    "/employer/messages",
    "/employer/jobs",
    "/employer/jobs/new",
    "/employer/jobs/223e4567-e89b-12d3-a456-426614174000/edit",
    "/employer/jobs/223e4567-e89b-12d3-a456-426614174000/matches",
    "/admin/dashboard",
    "/admin/accounts",
    "/admin/verification",
    "/admin/moderation",
    "/admin/complaints",
    "/admin/reports",
  ])("preserves the migrated %s route", (path) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes(path);

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
