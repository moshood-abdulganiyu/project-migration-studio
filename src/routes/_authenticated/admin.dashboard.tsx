import { createFileRoute, redirect } from "@tanstack/react-router";
import { AdminConsole } from "@/components/AdminConsole";
import { DashboardShell } from "@/components/DashboardShell";
import { dashboardRedirect, dashboardHead } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/admin/dashboard")({
  beforeLoad: ({ context }) => {
    const destination = dashboardRedirect(context.account, "admin");
    if (destination) throw redirect({ to: destination, replace: true });
  },
  head: () => dashboardHead("Platform administration", "Review reports, moderate job listings and inspect SmartRecruit activity."),
  component: () => (
    <DashboardShell role="admin" activeItem="Platform oversight">
      <AdminConsole />
    </DashboardShell>
  ),
});
