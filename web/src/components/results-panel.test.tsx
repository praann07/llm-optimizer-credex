// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ResultsPanel } from "@/components/results-panel";
import { calculateWorkloadCost } from "@/lib/domain/cost-engine";
import type { WorkloadLine } from "@/lib/domain/workload";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

const baseLine: WorkloadLine = {
  id: "line-1",
  providerId: "openai",
  modelId: "gpt-6.3-astra",
  requestsPerMonth: 1_000,
  inputTokensPerRequest: 1_000,
  outputTokensPerRequest: 1_000,
  taskType: "chat",
  qualityRequirement: "must_stay_frontier",
  repeatedPrefixShare: 0,
  batchEligibleShare: 0,
};

describe("ResultsPanel", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  });

  it("shows a transparent under-$50 state and an accessible chart alternative", async () => {
    const result = calculateWorkloadCost({ lines: [baseLine] });
    await act(async () => root.render(<ResultsPanel result={result} />));

    expect(container.textContent).toContain("under $50 per month");
    expect(container.textContent).toContain(
      "No email is collected or saved.",
    );
    expect(
      container.querySelector<HTMLInputElement>("#price-alert-email")?.disabled,
    ).toBe(true);
    expect(container.querySelector('svg[role="img"]')).not.toBeNull();
    expect(
      Array.from(container.querySelectorAll("table caption")).some((caption) =>
        caption.textContent?.includes("table alternative to the chart"),
      ),
    ).toBe(true);
    expect(
      container.querySelectorAll(".comparison-table tbody tr"),
    ).toHaveLength(3);
    expect(container.textContent).toContain("Illustrative committed-capacity pricing");
  });

  it("prominently flags a baseline estimate above $1,000 per month", async () => {
    const result = calculateWorkloadCost({
      lines: [{ ...baseLine, requestsPerMonth: 100_000 }],
    });
    await act(async () => root.render(<ResultsPanel result={result} />));

    expect(container.textContent).toContain("over $1,000 per month");
    expect(
      container.querySelector<HTMLButtonElement>(".threshold-high button")
        ?.disabled,
    ).toBe(true);
    expect(container.textContent).not.toContain("under $50 per month");
  });
});
