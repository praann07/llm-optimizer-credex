// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkloadForm } from "@/components/workload-form";
import { modelCatalog } from "@/lib/catalog/catalog";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

const openai = modelCatalog.providers.find(
  (provider) => provider.id === "openai",
);
const openaiModel = openai?.models.find(
  (model) => model.qualityTier !== null,
);
if (!openai || !openaiModel) {
  throw new Error("The test catalog must include a tiered OpenAI model.");
}

describe("WorkloadForm", () => {
  let container: HTMLDivElement;
  let root: Root;
  let setItemSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    setItemSpy = vi
      .spyOn(Object.getPrototypeOf(window.localStorage), "setItem")
      .mockImplementation(() => {
        throw new DOMException("Storage quota exceeded", "QuotaExceededError");
      });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    setItemSpy.mockRestore();
    vi.restoreAllMocks();
    container.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  });

  it("keeps edited input available when local storage writes fail", async () => {
    await act(async () => root.render(<WorkloadForm />));
    const textarea = container.querySelector<HTMLTextAreaElement>(
      "#workload-description",
    );
    if (!textarea) {
      throw new Error("The workload description field is missing.");
    }

    const sample =
      "We run a support bot on GPT-4-class models, about 40k chats a month.";
    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    if (!valueSetter) {
      throw new Error("The browser textarea value setter is unavailable.");
    }

    await act(async () => {
      valueSetter.call(textarea, sample);
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(textarea.value).toBe(sample);
    expect(container.textContent).toContain(
      "Browser storage is unavailable. Your current inputs remain in this tab.",
    );
  });

  it("shows inferred values for review and removes a badge when edited", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        draft: {
          lines: [
            {
              providerId: openai.id,
              modelId: openaiModel.id,
              requestsPerMonth: 40_000,
              inputTokensPerRequest: 1_200,
              outputTokensPerRequest: 300,
              taskType: "chat",
              qualityRequirement: "good_enough",
              repeatedPrefixPercent: 25,
              batchEligiblePercent: 0,
              inferredFields: ["requestsPerMonth"],
            },
          ],
        },
      }),
    );
    await act(async () => root.render(<WorkloadForm />));

    const textarea = container.querySelector<HTMLTextAreaElement>(
      "#workload-description",
    );
    if (!textarea) {
      throw new Error("The workload description field is missing.");
    }
    const textareaSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    if (!textareaSetter) {
      throw new Error("The browser textarea value setter is unavailable.");
    }

    await act(async () => {
      textareaSetter.call(textarea, "We run 40,000 chats each month.");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const parseButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Parse with AI",
    );
    if (!parseButton) {
      throw new Error("The AI intake button is missing.");
    }
    await act(async () => parseButton.click());

    expect(container.querySelectorAll(".inferred-badge")).toHaveLength(1);
    expect(container.textContent).toContain("Review the AI-filled fields");

    const validateButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Validate workload",
    );
    if (!validateButton) {
      throw new Error("The manual validation button is missing.");
    }
    await act(async () => validateButton.click());
    expect(container.textContent).toContain(
      "Review the AI-filled values before validating the workload.",
    );

    const reviewButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "I reviewed these values",
    );
    if (!reviewButton) {
      throw new Error("The intake review button is missing.");
    }
    await act(async () => reviewButton.click());

    const requestInput = container.querySelector<HTMLInputElement>(
      'input[id$="-requests"]',
    );
    if (!requestInput) {
      throw new Error("The requests-per-month field is missing.");
    }
    const inputSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    if (!inputSetter) {
      throw new Error("The browser input value setter is unavailable.");
    }
    await act(async () => {
      inputSetter.call(requestInput, "50000");
      requestInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(container.querySelectorAll(".inferred-badge")).toHaveLength(0);
    expect(container.textContent).not.toContain("Review confirmed.");
  });

  it("keeps the manual form available when AI intake is disabled", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ code: "AI_DISABLED" }, { status: 503 }),
    );
    await act(async () => root.render(<WorkloadForm />));

    const textarea = container.querySelector<HTMLTextAreaElement>(
      "#workload-description",
    );
    if (!textarea) {
      throw new Error("The workload description field is missing.");
    }
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    if (!setter) {
      throw new Error("The browser textarea value setter is unavailable.");
    }
    await act(async () => {
      setter.call(textarea, "We run 40,000 chats each month.");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const parseButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Parse with AI",
    );
    if (!parseButton) {
      throw new Error("The AI intake button is missing.");
    }
    await act(async () => parseButton.click());

    expect(container.textContent).toContain(
      "AI intake is not configured. You can still complete the manual form.",
    );
    const manualButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Validate workload",
    );
    expect(manualButton?.disabled).toBe(false);
  });

  it("calculates a valid manual workload and renders its results", async () => {
    await act(async () => root.render(<WorkloadForm />));

    const inputSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    const selectSetter = Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      "value",
    )?.set;
    if (!inputSetter || !selectSetter) {
      throw new Error("Browser form value setters are unavailable.");
    }

    for (const [selector, value] of [
      ['#line-1-requests', "1000"],
      ['#line-1-input-tokens', "1000"],
      ['#line-1-output-tokens', "1000"],
    ]) {
      const input = container.querySelector<HTMLInputElement>(selector);
      if (!input) {
        throw new Error(`The workload field ${selector} is missing.`);
      }
      await act(async () => {
        inputSetter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }

    for (const [selector, value] of [
      ["#line-1-task", "chat"],
      ["#line-1-quality", "must_stay_frontier"],
    ]) {
      const select = container.querySelector<HTMLSelectElement>(selector);
      if (!select) {
        throw new Error(`The workload field ${selector} is missing.`);
      }
      await act(async () => {
        selectSetter.call(select, value);
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }

    const validateButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Validate workload",
    );
    if (!validateButton) {
      throw new Error("The manual validation button is missing.");
    }
    await act(async () => validateButton.click());

    expect(container.querySelector(".results-panel")).not.toBeNull();
    expect(container.textContent).toContain("$48.00");
    expect(container.textContent).toContain("under $50 per month");
  });
});
