// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkloadForm } from "@/components/workload-form";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

describe("WorkloadForm", () => {
  let container: HTMLDivElement;
  let root: Root;
  let setItemSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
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
});
