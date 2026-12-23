import { createFileRoute, redirect } from "@tanstack/react-router";
import { DashboardShell } from "@/components/DashboardShell";
import { VacancyEditorPage } from "@/components/phase-two/EmployerVacanciesPage";
import { dashboardHead, dashboardRedirect } from "@/lib/dashboard-access";
import { getVacancyWorkspace } from "@/lib/vacancy.functions";

export const Route = createFileRoute("/_authenticated/employer/jobs/$id/edit")({
  beforeLoad: ({ context }) => {
    const destination = dashboardRedirect(context.account, "employer");
    if (destination) throw redirect({ to: destination, replace: true });
  },
  loader: ({ params }) => getVacancyWorkspace({ data: { id: params.id } }),
  head: () =>
    dashboardHead(
      "Edit a vacancy",
      "Update your SmartRecruit job description and structured requirements.",
    ),
  component: EditVacancyRoute,
});

function EditVacancyRoute() {
  const { id } = Route.useParams();
  const workspace = Route.useLoaderData();
  return (
    <DashboardShell role="employer" activeItem="Job postings">
      <VacancyEditorPage initialWorkspace={workspace} jobId={id} />
    </DashboardShell>
  );
}
