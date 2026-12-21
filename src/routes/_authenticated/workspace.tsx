import { createFileRoute, redirect } from "@tanstack/react-router";
import { Brand } from "@/components/Brand";
import { DashboardSignOut } from "@/components/DashboardShell";
import { accountDestination, dashboardHead } from "@/lib/dashboard-access";

export const Route = createFileRoute("/_authenticated/workspace")({
  beforeLoad: ({ context }) => {
    const destination = accountDestination(context.account);
    if (destination !== "/workspace") throw redirect({ to: destination, replace: true });
  },
  head: () => dashboardHead("Your workspace", "Access your role-specific SmartRecruit dashboard."),
  component: WorkspacePage,
});

function WorkspacePage() {
  const { account } = Route.useRouteContext();
  return <main className="workspace-message"><Brand />
    <h1>{account.suspended ? "Your account is unavailable." : "Your account role could not be loaded."}</h1>
    <p>Ask an administrator to verify your account, then try again.</p>
    <DashboardSignOut />
  </main>;
}
