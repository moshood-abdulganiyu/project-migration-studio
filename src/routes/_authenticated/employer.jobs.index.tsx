import { createFileRoute, redirect } from "@tanstack/react-router";
import { DashboardShell } from "@/components/DashboardShell";
import { VacancyListPage } from "@/components/phase-two/EmployerVacanciesPage";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";
import { getVacancyWorkspace } from "@/lib/vacancy.functions";

export const Route = createFileRoute("/_authenticated/employer/jobs/")({
  beforeLoad: ({ context }) => {
    const destination = dashboardRedirect(context.account, "employer");
    if (destination) throw redirect({ to: destination, replace: true });
  },
  loader: () => getVacancyWorkspace({ data: { id: null } }),
  head: () =>
    dashboardHead("Job postings", "Create and manage your company’s SmartRecruit vacancies."),
  component: EmployerJobsRoute,
});

function EmployerJobsRoute() {
  const workspace = Route.useLoaderData();
  return (
    <DashboardShell role="employer" activeItem="Job postings">
      <VacancyListPage workspace={workspace} />
    </DashboardShell>
  );
}
