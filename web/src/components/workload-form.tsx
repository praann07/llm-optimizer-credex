"use client";

import { useEffect, useState, type FormEvent } from "react";
import { modelCatalog } from "@/lib/catalog/catalog";
import { ResultsPanel } from "@/components/results-panel";
import {
  calculateWorkloadCost,
  type CostEngineResult,
} from "@/lib/domain/cost-engine";
import {
  qualityRequirements,
  taskTypes,
  type QualityRequirement,
  type TaskType,
} from "@/lib/domain/workload";
import {
  intakeSuccessSchema,
} from "@/lib/domain/intake";
import {
  createBlankWorkloadLine,
  createInitialWorkloadDraft,
  decodeStoredWorkloadDraft,
  validateWorkloadDraft,
  WORKLOAD_DRAFT_STORAGE_KEY,
  type WorkloadDraft,
  type WorkloadDraftLine,
} from "@/lib/domain/workload-draft";

type StorageStatus = "loading" | "saved" | "unavailable" | "recovery";
type IntakeStatus =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "review" }
  | { kind: "error"; message: string };

const taskTypeLabels: Record<TaskType, string> = {
  chat: "Chat",
  classification_extraction: "Classification / extraction",
  summarisation: "Summarisation",
  code_generation: "Code generation",
  rag_qa: "RAG / question answering",
  agentic_multi_step: "Agentic / multi-step",
};

const qualityLabels: Record<QualityRequirement, string> = {
  must_stay_frontier: "Must stay frontier",
  good_enough: "Good enough is fine",
  cheapest_that_works: "Cheapest that works",
};

function isTaskType(value: string): value is TaskType {
  return taskTypes.some((taskType) => taskType === value);
}

function isQualityRequirement(value: string): value is QualityRequirement {
  return qualityRequirements.some((requirement) => requirement === value);
}

function localSaveMessage(status: StorageStatus): string {
  switch (status) {
    case "loading":
      return "Restoring your local draft…";
    case "saved":
      return "Draft saved in this browser only.";
    case "recovery":
      return "A saved draft could not be read. Your current inputs are safe; editing will start a fresh local draft.";
    case "unavailable":
      return "Browser storage is unavailable. Your current inputs remain in this tab.";
  }
}

function inputId(lineId: string, field: string): string {
  return `${lineId}-${field}`;
}

export function WorkloadForm() {
  const [draft, setDraft] = useState<WorkloadDraft>(createInitialWorkloadDraft);
  const [hydrated, setHydrated] = useState(false);
  const [allowPersistence, setAllowPersistence] = useState(true);
  const [hasEdited, setHasEdited] = useState(false);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>("loading");
  const [validation, setValidation] = useState<
    | { success: true; lineCount: number }
    | { success: false; errors: string[] }
    | null
  >(null);
  const [costResult, setCostResult] = useState<CostEngineResult | null>(null);
  const [intakeStatus, setIntakeStatus] = useState<IntakeStatus>({
    kind: "idle",
  });

  useEffect(() => {
    let status: StorageStatus = "saved";
    try {
      const serialized = window.localStorage.getItem(WORKLOAD_DRAFT_STORAGE_KEY);
      if (serialized !== null) {
        const restored = decodeStoredWorkloadDraft(serialized);
        if (restored.status === "valid") {
          setDraft(restored.draft);
        } else {
          status = "recovery";
          setAllowPersistence(false);
        }
      }
    } catch {
      status = "unavailable";
      setAllowPersistence(false);
    }

    setStorageStatus(status);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || (!allowPersistence && !hasEdited)) {
      return;
    }

    try {
      window.localStorage.setItem(
        WORKLOAD_DRAFT_STORAGE_KEY,
        JSON.stringify(draft),
      );
      setStorageStatus("saved");
      setAllowPersistence(true);
    } catch {
      setStorageStatus("unavailable");
    }
  }, [allowPersistence, draft, hasEdited, hydrated]);

  const updateDraft = (nextDraft: WorkloadDraft) => {
    setHasEdited(true);
    setDraft({
      ...nextDraft,
      reviewStatus:
        draft.reviewStatus === "none" ? nextDraft.reviewStatus : "pending",
    });
    setValidation(null);
    setCostResult(null);
  };

  const updateLine = (
    index: number,
    changes: Partial<WorkloadDraftLine>,
  ) => {
    updateDraft({
      ...draft,
      lines: draft.lines.map((line, lineIndex) =>
        lineIndex === index
          ? {
              ...line,
              ...changes,
              inferredFields: line.inferredFields.filter(
                (field) => !(field in changes),
              ),
            }
          : line,
      ),
    });
  };

  const handleIntake = async () => {
    setIntakeStatus({ kind: "loading" });
    try {
      const response = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: draft.description }),
      });
      const payload: unknown = await response.json();
      const parsed = intakeSuccessSchema.safeParse(payload);
      if (!response.ok || !parsed.success) {
        const code =
          typeof payload === "object" &&
          payload !== null &&
          "code" in payload &&
          typeof payload.code === "string"
            ? payload.code
            : "";
        const messages: Record<string, string> = {
          AI_DISABLED:
            "AI intake is not configured. You can still complete the manual form.",
          RATE_LIMITED:
            "AI intake is temporarily rate-limited. You can continue with the manual form.",
          DAILY_CAP_REACHED:
            "Today's AI intake budget is used up. You can continue with the manual form.",
          INTAKE_UNAVAILABLE:
            "AI intake is temporarily unavailable. You can continue with the manual form.",
          PROVIDER_TIMEOUT:
            "AI intake took too long. You can retry later or use the manual form.",
          PROVIDER_ERROR:
            "AI intake could not parse that description. Please review it or use the manual form.",
        };
        setIntakeStatus({
          kind: "error",
          message:
            messages[code] ??
            "AI intake could not parse that description. Please use the manual form.",
        });
        return;
      }

      const lines: WorkloadDraftLine[] = parsed.data.draft.lines.map(
        (line) => ({
          id: window.crypto.randomUUID(),
          providerId: line.providerId ?? "",
          modelId: line.modelId ?? "",
          requestsPerMonth:
            line.requestsPerMonth === null
              ? ""
              : String(line.requestsPerMonth),
          inputTokensPerRequest:
            line.inputTokensPerRequest === null
              ? ""
              : String(line.inputTokensPerRequest),
          outputTokensPerRequest:
            line.outputTokensPerRequest === null
              ? ""
              : String(line.outputTokensPerRequest),
          taskType: line.taskType ?? "",
          qualityRequirement: line.qualityRequirement ?? "",
          repeatedPrefixPercent:
            line.repeatedPrefixPercent === null
              ? ""
              : String(line.repeatedPrefixPercent),
          batchEligiblePercent:
            line.batchEligiblePercent === null
              ? ""
              : String(line.batchEligiblePercent),
          inferredFields: line.inferredFields,
        }),
      );
      updateDraft({ ...draft, lines, reviewStatus: "pending" });
      setIntakeStatus({ kind: "review" });
    } catch {
      setIntakeStatus({
        kind: "error",
        message:
          "Could not reach AI intake. Your description is still here; you can use the manual form.",
      });
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.reviewStatus === "pending") {
      setValidation({
        success: false,
        errors: ["Review the AI-filled values before validating the workload."],
      });
      return;
    }
    const result = validateWorkloadDraft(draft);
    if (!result.success) {
      setCostResult(null);
      setValidation({ success: false, errors: result.errors });
      return;
    }

    try {
      const calculated = calculateWorkloadCost(result.workload);
      setCostResult(calculated);
      setValidation({
        success: true,
        lineCount: result.workload.lines.length,
      });
    } catch (error) {
      if (!(error instanceof TypeError) && !(error instanceof RangeError)) {
        throw error;
      }
      setCostResult(null);
      setValidation({
        success: false,
        errors: [
          `Unable to calculate this workload: ${error.message}`,
        ],
      });
    }
  };

  const addLine = () => {
    if (draft.lines.length >= 10) {
      return;
    }

    updateDraft({
      ...draft,
      lines: [
        ...draft.lines,
        createBlankWorkloadLine(window.crypto.randomUUID()),
      ],
    });
  };

  const removeLine = (index: number) => {
    if (draft.lines.length <= 1) {
      return;
    }

    updateDraft({
      ...draft,
      lines: draft.lines.filter((_, lineIndex) => lineIndex !== index),
    });
  };

  return (
    <section
      aria-labelledby="workload-title"
      className="workload-section"
      id="workload"
    >
      <div className="workload-section-heading">
        <p className="eyebrow">START WITH THE WORKLOAD</p>
        <h2 id="workload-title">Make the estimate yours.</h2>
        <p>
          Add one line for each model and task. Use the optional AI intake to
          prefill the form, or enter every value yourself.
        </p>
      </div>

      <form
        aria-busy={!hydrated}
        className="workload-form"
        inert={!hydrated}
        noValidate
        onSubmit={handleSubmit}
      >
        <div className="workload-description">
          <label htmlFor="workload-description">
            Describe the workload in plain English
          </label>
          <p id="workload-description-help">
            AI intake is optional. When you choose Parse, this text is sent to
            Google Gemini to identify workload fields. Do not include API keys,
            private prompts, or customer data.
          </p>
          <textarea
            id="workload-description"
            aria-describedby="workload-description-help"
            maxLength={2_000}
            onChange={(event) =>
              updateDraft({ ...draft, description: event.currentTarget.value })
            }
            placeholder="We run a support bot on GPT-4-class models, about 40k chats a month, long system prompt, and a nightly job that tags 200k tickets."
            rows={3}
            value={draft.description}
          />
          <span className="character-count">
            {draft.description.length} / 2,000 characters
          </span>
          <div className="intake-action-row">
            <button
              className="button button-secondary"
              disabled={
                intakeStatus.kind === "loading" ||
                draft.description.trim().length === 0
              }
              onClick={handleIntake}
              type="button"
            >
              {intakeStatus.kind === "loading"
                ? "Parsing workload…"
                : "Parse with AI"}
            </button>
            <p aria-live="polite" className="intake-status" role="status">
              {intakeStatus.kind === "review" &&
                "Draft filled. Check every value and every inferred badge before continuing."}
              {intakeStatus.kind === "error" && intakeStatus.message}
            </p>
          </div>
        </div>

        {draft.reviewStatus !== "none" && (
          <div className="validation-message validation-review">
            <strong>Review the AI-filled fields</strong>
            <p>
              Values marked Inferred are estimates, not confirmed facts.
              Unknown values are left blank. Editing a field removes its badge.
            </p>
            {draft.reviewStatus === "pending" && (
              <button
                className="button button-secondary"
                onClick={() => {
                  setHasEdited(true);
                  setDraft({ ...draft, reviewStatus: "reviewed" });
                  setValidation(null);
                }}
                type="button"
              >
                I reviewed these values
              </button>
            )}
            {draft.reviewStatus === "reviewed" && (
              <span role="status">Review confirmed. You can validate below.</span>
            )}
          </div>
        )}

        <div className="workload-lines-heading">
          <div>
            <h3>Workload lines</h3>
            <p>Use separate lines for workloads with different tasks or models.</p>
          </div>
          <button
            className="button button-secondary"
            disabled={draft.lines.length >= 10}
            onClick={addLine}
            type="button"
          >
            Add a line
          </button>
        </div>

        {draft.lines.map((line, index) => {
          const provider = modelCatalog.providers.find(
            (candidate) => candidate.id === line.providerId,
          );
          const eligibleModels =
            provider?.models.filter(
              (candidate) => candidate.qualityTier !== null,
            ) ?? [];

          return (
            <fieldset className="workload-line" key={line.id}>
              <legend>Line {index + 1}</legend>
              <div className="workload-line-actions">
                <span>MODEL AND VOLUME</span>
                <button
                  aria-label={`Remove workload line ${index + 1}`}
                  className="text-button"
                  disabled={draft.lines.length <= 1}
                  onClick={() => removeLine(index)}
                  type="button"
                >
                  Remove
                </button>
              </div>

              <div className="workload-fields">
                <div className="form-field">
                  <label htmlFor={inputId(line.id, "provider")}>
                    Provider
                    {line.inferredFields.includes("providerId") && (
                      <span className="inferred-badge">Inferred</span>
                    )}
                  </label>
                  <select
                    id={inputId(line.id, "provider")}
                    onChange={(event) => {
                      const nextProvider = modelCatalog.providers.find(
                        (candidate) =>
                          candidate.id === event.currentTarget.value,
                      );
                      const firstEligibleModel = nextProvider?.models.find(
                        (candidate) => candidate.qualityTier !== null,
                      );
                      updateLine(index, {
                        providerId: event.currentTarget.value,
                        modelId: firstEligibleModel?.id ?? "",
                      });
                    }}
                    value={line.providerId}
                  >
                    <option value="">Choose a provider</option>
                    {modelCatalog.providers.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor={inputId(line.id, "model")}>
                    Current model
                    {line.inferredFields.includes("modelId") && (
                      <span className="inferred-badge">Inferred</span>
                    )}
                  </label>
                  <select
                    id={inputId(line.id, "model")}
                    onChange={(event) =>
                      updateLine(index, { modelId: event.currentTarget.value })
                    }
                    value={line.modelId}
                  >
                    <option value="">Choose a model</option>
                    {eligibleModels.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.displayName} · {model.qualityTier}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor={inputId(line.id, "requests")}>
                    Requests per month
                    {line.inferredFields.includes("requestsPerMonth") && (
                      <span className="inferred-badge">Inferred</span>
                    )}
                  </label>
                  <input
                    id={inputId(line.id, "requests")}
                    min="0"
                    onChange={(event) =>
                      updateLine(index, {
                        requestsPerMonth: event.currentTarget.value,
                      })
                    }
                    step="1"
                    type="number"
                    value={line.requestsPerMonth}
                  />
                </div>

                <div className="form-field">
                  <label htmlFor={inputId(line.id, "input-tokens")}>
                    Average input tokens / request
                    {line.inferredFields.includes("inputTokensPerRequest") && (
                      <span className="inferred-badge">Inferred</span>
                    )}
                  </label>
                  <input
                    id={inputId(line.id, "input-tokens")}
                    min="0"
                    onChange={(event) =>
                      updateLine(index, {
                        inputTokensPerRequest: event.currentTarget.value,
                      })
                    }
                    step="1"
                    type="number"
                    value={line.inputTokensPerRequest}
                  />
                </div>

                <div className="form-field">
                  <label htmlFor={inputId(line.id, "output-tokens")}>
                    Average output tokens / request
                    {line.inferredFields.includes("outputTokensPerRequest") && (
                      <span className="inferred-badge">Inferred</span>
                    )}
                  </label>
                  <input
                    id={inputId(line.id, "output-tokens")}
                    min="0"
                    onChange={(event) =>
                      updateLine(index, {
                        outputTokensPerRequest: event.currentTarget.value,
                      })
                    }
                    step="1"
                    type="number"
                    value={line.outputTokensPerRequest}
                  />
                </div>

                <div className="form-field">
                  <label htmlFor={inputId(line.id, "task")}>
                    Task type
                    {line.inferredFields.includes("taskType") && (
                      <span className="inferred-badge">Inferred</span>
                    )}
                  </label>
                  <select
                    id={inputId(line.id, "task")}
                    onChange={(event) => {
                      if (isTaskType(event.currentTarget.value)) {
                        updateLine(index, { taskType: event.currentTarget.value });
                      }
                    }}
                    value={line.taskType}
                  >
                    <option value="">Choose a task type</option>
                    {taskTypes.map((taskType) => (
                      <option key={taskType} value={taskType}>
                        {taskTypeLabels[taskType]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor={inputId(line.id, "quality")}>
                    Quality requirement
                    {line.inferredFields.includes("qualityRequirement") && (
                      <span className="inferred-badge">Inferred</span>
                    )}
                  </label>
                  <select
                    id={inputId(line.id, "quality")}
                    onChange={(event) => {
                      if (isQualityRequirement(event.currentTarget.value)) {
                        updateLine(index, {
                          qualityRequirement: event.currentTarget.value,
                        });
                      }
                    }}
                    value={line.qualityRequirement}
                  >
                    <option value="">Choose a quality requirement</option>
                    {qualityRequirements.map((requirement) => (
                      <option key={requirement} value={requirement}>
                        {qualityLabels[requirement]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor={inputId(line.id, "repeated-prefix")}>
                    Repeated input prefix
                    {line.inferredFields.includes("repeatedPrefixPercent") && (
                      <span className="inferred-badge">Inferred</span>
                    )}
                  </label>
                  <div className="input-with-suffix">
                    <input
                      id={inputId(line.id, "repeated-prefix")}
                      max="100"
                      min="0"
                      onChange={(event) =>
                        updateLine(index, {
                          repeatedPrefixPercent: event.currentTarget.value,
                        })
                      }
                      step="0.1"
                      type="number"
                      value={line.repeatedPrefixPercent}
                    />
                    <span aria-hidden="true">%</span>
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor={inputId(line.id, "batch-share")}>
                    Requests that can wait up to 24 hours
                    {line.inferredFields.includes("batchEligiblePercent") && (
                      <span className="inferred-badge">Inferred</span>
                    )}
                  </label>
                  <div className="input-with-suffix">
                    <input
                      id={inputId(line.id, "batch-share")}
                      max="100"
                      min="0"
                      onChange={(event) =>
                        updateLine(index, {
                          batchEligiblePercent: event.currentTarget.value,
                        })
                      }
                      step="0.1"
                      type="number"
                      value={line.batchEligiblePercent}
                    />
                    <span aria-hidden="true">%</span>
                  </div>
                </div>
              </div>
            </fieldset>
          );
        })}

        {validation?.success === false && (
          <div className="validation-message validation-error" role="alert">
            <strong>Check the workload details</strong>
            <ul>
              {validation.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </div>
        )}
        {validation?.success === true && (
          <p className="validation-message validation-success" role="status">
            {validation.lineCount} workload line
            {validation.lineCount === 1 ? "" : "s"} validated. The modeled
            estimate is shown below.
          </p>
        )}

        <div className="workload-submit-row">
          <button className="button button-primary" type="submit">
            Validate workload
          </button>
        </div>
        <p aria-live="polite" className="save-status" role="status">
          {localSaveMessage(storageStatus)}
        </p>
      </form>

      {costResult && <ResultsPanel result={costResult} />}
    </section>
  );
}
