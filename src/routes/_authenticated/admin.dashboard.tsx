import { createFileRoute, redirect } from "@tanstack/react-router";
import { DashboardShell } from "@/components/DashboardShell";
import { dashboardRedirect, dashboardHead } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/admin/dashboard")({
  beforeLoad: ({ context }) => {
    const destination = dashboardRedirect(context.account, "admin");
    if (destination) throw redirect({ to: destination, replace: true });
  },
  head: () => dashboardHead("Administrator dashboard", "Your role-protected SmartRecruit workspace. Recruitment tools are coming in subsequent phases."),
  component: () => <DashboardShell role="admin" />,
});
