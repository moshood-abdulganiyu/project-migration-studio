import { createFileRoute, redirect, notFound, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { DashboardShell } from "@/components/DashboardShell";
import { VacancyEditor } from "@/components/VacancyEditor";
import { vacancyOptions } from "@/lib/phase-two.queries";
import { dashboardRedirect, dashboardHead } from "@/lib/dashboard-access";
export const Route = createFileRoute("/_authenticated/employer/jobs/$id/edit")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "employer");
    if (to) throw redirect({ to });
  },
  loader: ({ context, params }) => {
    if (!z.uuid().safeParse(params.id).success) throw notFound();
    return context.queryClient.ensureQueryData(vacancyOptions(params.id)).then(() => undefined);
  },
  head: () =>
    dashboardHead(
      "Edit vacancy",
      "Create and manage structured SmartRecruit vacancies with essential and preferred requirements.",
    ),
  component: Screen,
  errorComponent: ({ error }) => {
    const router = useRouter();
    return (
      <main className="p2-panel">
        <h1>Could not load vacancies</h1>
        <p>{error instanceof Error ? error.message : "Please try again."}</p>
        <button className="button button-secondary" onClick={() => router.invalidate()}>
          Try again
        </button>
      </main>
    );
  },
  notFoundComponent: () => <p>Vacancy not found.</p>,
});
function Screen() {
  const params = Route.useParams();
  return (
    <DashboardShell role="employer" activeItem="Job postings">
      <VacancyEditor key={params.id} id={params.id} />
    </DashboardShell>
  );
}
