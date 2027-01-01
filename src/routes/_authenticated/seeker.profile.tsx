import { createFileRoute, redirect } from "@tanstack/react-router";
import { useRouter } from "@tanstack/react-router";
import { DashboardShell } from "@/components/DashboardShell";
import { ProfileEditor } from "@/components/ProfileEditor";
import { profileOptions, skillsOptions } from "@/lib/phase-two.queries";
import { dashboardRedirect, dashboardHead } from "@/lib/dashboard-access";
export const Route = createFileRoute("/_authenticated/seeker/profile")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "job_seeker");
    if (to) throw redirect({ to });
  },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(profileOptions()),
      context.queryClient.ensureQueryData(skillsOptions()),
    ]);
  },
  head: () =>
    dashboardHead(
      "Your professional profile",
      "Upload your CV privately, review extracted details and save your SmartRecruit profile.",
    ),
  component: ProfileScreen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load your profile</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
  notFoundComponent: () => <p>Profile not found.</p>,
});

function ProfileScreen() {
  const { account } = Route.useRouteContext();
  return (
    <DashboardShell role="job_seeker" activeItem="Profile">
      <ProfileEditor accountEmail={account.email} />
    </DashboardShell>
  );
}
