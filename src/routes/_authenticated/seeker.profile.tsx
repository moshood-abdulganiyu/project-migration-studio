import { createFileRoute, redirect } from "@tanstack/react-router";
import { DashboardShell } from "@/components/DashboardShell";
import { SeekerProfilePage } from "@/components/phase-two/SeekerProfilePage";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";
import { getProfile, getSkills } from "@/lib/profile.functions";

export const Route = createFileRoute("/_authenticated/seeker/profile")({
  beforeLoad: ({ context }) => {
    const destination = dashboardRedirect(context.account, "job_seeker");
    if (destination) throw redirect({ to: destination, replace: true });
  },
  loader: async () => {
    const [profile, skills] = await Promise.all([getProfile(), getSkills()]);
    return { profile, skills };
  },
  head: () =>
    dashboardHead("Your profile", "Review and manage your SmartRecruit profile and private CV."),
  component: SeekerProfileRoute,
});

function SeekerProfileRoute() {
  const initialData = Route.useLoaderData();
  return (
    <DashboardShell role="job_seeker" activeItem="Profile">
      <SeekerProfilePage initialData={initialData} />
    </DashboardShell>
  );
}
