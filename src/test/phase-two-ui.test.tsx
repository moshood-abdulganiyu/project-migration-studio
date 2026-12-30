import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ProfileEditor } from "@/components/ProfileEditor";
import { VacancyEditor } from "@/components/VacancyEditor";
import { emptyProfile } from "@/lib/phase-two";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
}));
vi.mock("@/lib/profile.functions", () => ({
  getProfile: vi.fn(),
  getSkills: vi.fn(),
  uploadCv: vi.fn(),
  extractCv: vi.fn(),
  saveProfile: vi.fn(),
  updateSeekerVisibility: vi.fn(),
  updateSeekerContactPrefs: vi.fn(),
}));
vi.mock("@/lib/vacancy.functions", () => ({
  getVacancyWorkspace: vi.fn(),
  saveVacancy: vi.fn(),
  setVacancyStatus: vi.fn(),
  deleteDraftVacancy: vi.fn(),
  extractJobDescriptionFile: vi.fn(),
}));

const renderProfile = (
  skills = [{ id: "s1", name: "Excel", synonyms: ["MS Excel", "Spreadsheets"] }],
) => {
  const qc = new QueryClient();
  qc.setQueryData(["profile"], {
    profile: emptyProfile(),
    version: "2026-12-23T00:00:00Z",
    resume: null,
  });
  qc.setQueryData(["skills"], skills);
  return render(
    <QueryClientProvider client={qc}>
      <ProfileEditor />
    </QueryClientProvider>,
  );
};

describe("Phase 2 UI rules", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires confirmation and invalidates it after editing", () => {
    renderProfile();
    const save = screen.getByRole("button", { name: "Save reviewed profile" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByLabelText("I have reviewed and corrected all my profile details."));
    expect(save).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Professional headline"), {
      target: { value: "Financial analyst" },
    });
    expect(save).toBeDisabled();
  });

  it("resolves skill synonyms case-insensitively and prevents duplicates", () => {
    renderProfile();
    const input = screen.getByLabelText("Add a skill");
    const add = screen.getByRole("button", { name: "Add skill" });

    fireEvent.change(input, { target: { value: "  ms excel  " } });
    fireEvent.click(add);
    expect(screen.getByText("Excel")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "Excel" } });
    fireEvent.click(add);
    expect(screen.getByRole("alert")).toHaveTextContent("Excel is already on your profile.");
  });

  it("allows adding custom unlisted skills with a Custom badge", () => {
    renderProfile();
    const input = screen.getByLabelText("Add a skill");
    const add = screen.getByRole("button", { name: "Add skill" });

    fireEvent.change(input, { target: { value: "Power BI" } });
    fireEvent.click(add);

    expect(screen.getByText("Power BI")).toBeInTheDocument();
    expect(screen.getByText("Custom")).toBeInTheDocument();
  });

  it("supports the current workplace checkbox in work experience and disables end date", () => {
    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: "Add work experience" }));

    const endDate = screen.getByLabelText("End date 1") as HTMLInputElement;
    const currentCheckbox = screen.getByLabelText(/I currently work here/i);

    fireEvent.change(screen.getByLabelText("Start date 1"), { target: { value: "2023-01-01" } });
    fireEvent.change(endDate, { target: { value: "2024-01-01" } });
    expect(endDate).not.toBeDisabled();

    fireEvent.click(currentCheckbox);
    expect(endDate).toBeDisabled();
    expect(endDate.value).toBe("");
  });

  it("shows a readable error when end date precedes start date", () => {
    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: "Add work experience" }));
    fireEvent.change(screen.getByLabelText("Job title 1"), { target: { value: "Analyst" } });
    fireEvent.change(screen.getByLabelText("Start date 1"), { target: { value: "2024-06-01" } });
    fireEvent.change(screen.getByLabelText("End date 1"), { target: { value: "2023-01-01" } });

    expect(screen.getByRole("alert")).toHaveTextContent(
      /End date must be on or after start date/i,
    );
  });

  it("restricts unverified companies to drafts only in VacancyEditor", () => {
    const qc = new QueryClient();
    qc.setQueryData(["vacancies", null], {
      company: { id: "c1", name: "Kestrel Draft Ltd", verified: false },
      jobs: [],
      job: null,
      requirements: [],
    });

    render(
      <QueryClientProvider client={qc}>
        <VacancyEditor id={null} />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/Awaiting verification — drafts only/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeInTheDocument();
  });
});
