import { createFileRoute, redirect, notFound, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { DashboardShell } from "@/components/DashboardShell";
import { VacancyEditor } from "@/components/VacancyEditor";
import { vacancyOptions } from "@/lib/phase-two.queries";
import { dashboardRedirect, dashboardHead } from "@/lib/dashboard-access";
export const Route = createFileRoute("/_authenticated/employer/jobs/new")({
  beforeLoad: ({ context }) => {
    const to = dashboardRedirect(context.account, "employer");
    if (to) throw redirect({ to });
  },
  loader: ({ context, params }) => {
    return context.queryClient.ensureQueryData(vacancyOptions(null)).then(() => undefined);
  },
  head: () =>
    dashboardHead(
      "Create vacancy",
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
  return (
    <DashboardShell role="employer" activeItem="Job postings">
      <VacancyEditor id={null} />
    </DashboardShell>
  );
}
