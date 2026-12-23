import { createFileRoute, redirect } from "@tanstack/react-router";
import { DashboardShell } from "@/components/DashboardShell";
import { VacancyEditorPage } from "@/components/phase-two/EmployerVacanciesPage";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";
import { getVacancyWorkspace } from "@/lib/vacancy.functions";

export const Route = createFileRoute("/_authenticated/employer/jobs/new")({
  beforeLoad: ({ context }) => {
    const destination = dashboardRedirect(context.account, "employer");
    if (destination) throw redirect({ to: destination, replace: true });
  },
  loader: () => getVacancyWorkspace({ data: { id: null } }),
  head: () =>
    dashboardHead(
      "Create a vacancy",
      "Write a clear job description and set essential and preferred requirements.",
    ),
  component: NewVacancyRoute,
});

function NewVacancyRoute() {
  const workspace = Route.useLoaderData();
  return (
    <DashboardShell role="employer" activeItem="Job postings">
      <VacancyEditorPage initialWorkspace={workspace} jobId={null} />
    </DashboardShell>
  );
}
