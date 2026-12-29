import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MatchExplanation } from "@/components/MatchExplanation";
import type { MatchResult } from "@/lib/matching";

const MISSING_ESSENTIAL_HIGH_SCORE: MatchResult = {
  score: 82,
  band: "strong",
  essentials_met: false,
  essentials_total: 3,
  essentials_matched: 1,
  preferred_total: 1,
  preferred_matched: 1,
  breakdown: [
    {
      requirement_id: "e1",
      label: "Excel",
      type: "essential",
      category: "skill",
      status: "match",
      points: 30,
      max_points: 30,
      note: "Matched via synonym 'MS Excel' → 'Excel'.",
    },
    {
      requirement_id: "e2",
      label: "Financial Modeling",
      type: "essential",
      category: "skill",
      status: "partial",
      points: 15,
      max_points: 30,
      note: "Mentioned in experience or projects, not listed under skills.",
    },
    {
      requirement_id: "e3",
      label: "ICAN",
      type: "essential",
      category: "certification",
      status: "missing",
      points: 0,
      max_points: 20,
      note: "Required credential 'ICAN' not found in certifications.",
    },
    {
      requirement_id: "p1",
      label: "Stakeholder reporting",
      type: "preferred",
      category: "other",
      status: "match",
      points: 20,
      max_points: 20,
      note: "Supported by profile details (2/2 key terms).",
    },
  ],
  categories: [
    {
      category: "skill",
      configured_weight: 0.4,
      effective_weight: 0.57,
      earned_points: 45,
      max_points: 60,
      percentage: 75,
      requirement_count: 2,
    },
  ],
};

describe("MatchExplanation component", () => {
  it("displays score ring, warning banner for missing essentials, non-colour indicators, and disclaimer footer", () => {
    render(
      <MatchExplanation
        result={MISSING_ESSENTIAL_HIGH_SCORE}
        title="Investment Analyst"
        subtitle="Kestrel Capital · Lagos"
      />,
    );

    expect(screen.getByRole("img", { name: /82 percent/i })).toBeInTheDocument();
    expect(screen.getByText("Strong match")).toBeInTheDocument();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/2 essential requirements are not fully met/i);
    expect(alert).toHaveTextContent(/Financial Modeling/i);
    expect(alert).toHaveTextContent(/ICAN/i);

    expect(screen.getByText("Essential requirements")).toBeInTheDocument();
    expect(screen.getByText("Preferred requirements")).toBeInTheDocument();

    expect(screen.getAllByText("Match").length).toBe(2);
    expect(screen.getByText("Partial")).toBeInTheDocument();
    expect(screen.getByText("Missing")).toBeInTheDocument();

    expect(screen.getByText(/guide, not a guarantee/i)).toBeInTheDocument();
  });

  it("omits warning banner when all essential requirements are met", () => {
    const met: MatchResult = {
      ...MISSING_ESSENTIAL_HIGH_SCORE,
      score: 100,
      essentials_met: true,
      essentials_matched: 3,
      breakdown: MISSING_ESSENTIAL_HIGH_SCORE.breakdown.map((item) => ({
        ...item,
        status: "match",
      })),
    };

    render(<MatchExplanation result={met} />);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(/Essentials met \(3\/3\)/i)).toBeInTheDocument();
  });
});
