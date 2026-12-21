import type { Database } from "@/integrations/supabase/types";

export type AccountRole = Database["public"]["Enums"]["app_role"];
export type AccountAccess = { userId: string; email: string; role: AccountRole | null; suspended: boolean };
export const dashboardPaths = {
  job_seeker: "/seeker/dashboard",
  employer: "/employer/dashboard",
  admin: "/admin/dashboard",
} as const;

export function accountDestination(account: AccountAccess) {
  return !account.role || account.suspended ? "/workspace" : dashboardPaths[account.role];
}

export function dashboardRedirect(account: AccountAccess, requiredRole: AccountRole) {
  return account.role === requiredRole && !account.suspended ? null : accountDestination(account);
}

export function dashboardHead(title: string, description: string) {
  return { meta: [
    { title: `${title} | SmartRecruit` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} | SmartRecruit` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow" },
  ] };
}
