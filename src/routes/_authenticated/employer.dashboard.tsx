import { createFileRoute, redirect } from "@tanstack/react-router";
import { DashboardShell } from "@/components/DashboardShell";
import { dashboardRedirect, dashboardHead } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/employer/dashboard")({
  beforeLoad: ({ context }) => {
    const destination = dashboardRedirect(context.account, "employer");
    if (destination) throw redirect({ to: destination, replace: true });
  },
  head: () => dashboardHead("Employer dashboard", "Your role-protected SmartRecruit workspace. Recruitment tools are coming in subsequent phases."),
  component: () => <DashboardShell role="employer" />,
});
