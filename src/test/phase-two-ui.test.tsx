import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SeekerProfilePage } from "@/components/phase-two/SeekerProfilePage";
import { emptyProfile } from "@/lib/phase-two";
import { getProfile, saveProfile } from "@/lib/profile.functions";

vi.mock("@/lib/profile.functions", () => ({
  extractCv: vi.fn(),
  getProfile: vi.fn(),
  getSkills: vi.fn(),
  saveProfile: vi.fn(),
  uploadCv: vi.fn(),
}));

const initialData = {
  profile: {
    profile: emptyProfile(),
    version: "2026-12-23T00:00:00.000Z",
    resume: null,
  },
  skills: [],
};

describe("Seeker profile review flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveProfile).mockResolvedValue({ saved: true });
    vi.mocked(getProfile).mockResolvedValue({
      profile: emptyProfile(),
      version: "2026-12-23T00:01:00.000Z",
      resume: null,
    });
  });

  it("requires a final review confirmation and invalidates it after edits", async () => {
    render(<SeekerProfilePage initialData={initialData} />);

    const saveButton = screen.getByRole("button", {
      name: "Save reviewed profile",
    });
    const headline = screen.getByLabelText("Professional headline");
    const confirmation = screen.getByLabelText(/I have reviewed and corrected these details/);

    expect(saveButton).toBeDisabled();
    fireEvent.change(headline, { target: { value: "Senior analyst" } });
    fireEvent.click(confirmation);
    expect(saveButton).toBeEnabled();

    fireEvent.change(headline, { target: { value: "Finance analyst" } });
    expect(saveButton).toBeDisabled();

    fireEvent.click(confirmation);
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(saveProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reviewed: true,
            profile: expect.objectContaining({ headline: "Finance analyst" }),
          }),
        }),
      );
    });
  });

  it("preserves typed profile values and selected skills when loader data refreshes", () => {
    const data = {
      ...initialData,
      skills: [{ id: "skill-1", name: "Data analysis", synonyms: [] }],
    };
    const { rerender } = render(<SeekerProfilePage initialData={data} />);

    fireEvent.change(screen.getByLabelText("Professional headline"), {
      target: { value: "Senior analyst" },
    });
    fireEvent.change(screen.getByLabelText("Location"), {
      target: { value: "Lagos, Nigeria" },
    });
    fireEvent.change(screen.getByLabelText("Professional summary"), {
      target: { value: "Experienced in reporting and forecasting." },
    });

    rerender(
      <SeekerProfilePage
        initialData={{
          ...data,
          profile: { ...data.profile, profile: { ...emptyProfile() } },
        }}
      />,
    );

    fireEvent.change(screen.getByLabelText("Add a skill"), {
      target: { value: "Data analysis" },
    });

    expect(screen.getByLabelText("Professional headline")).toHaveValue("Senior analyst");
    expect(screen.getByLabelText("Location")).toHaveValue("Lagos, Nigeria");
    expect(screen.getByLabelText("Professional summary")).toHaveValue(
      "Experienced in reporting and forecasting.",
    );
    expect(screen.getByRole("list", { name: "Selected skills" })).toHaveTextContent(
      "Data analysis",
    );
  });
});
