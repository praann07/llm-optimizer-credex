import { z } from "zod";
import { modelCatalog } from "@/lib/catalog/catalog";
import { INFERRED_FIELD_NAMES } from "@/lib/domain/intake";
import {
  qualityRequirements,
  taskTypes,
  workloadSchema,
  type Workload,
} from "@/lib/domain/workload";

const draftLineSchema = z
  .object({
    id: z.string().min(1).max(100),
    providerId: z.string().max(100),
    modelId: z.string().max(150),
    requestsPerMonth: z.string().max(20),
    inputTokensPerRequest: z.string().max(20),
    outputTokensPerRequest: z.string().max(20),
    taskType: z.union([z.enum(taskTypes), z.literal("")]),
    qualityRequirement: z.union([
      z.enum(qualityRequirements),
      z.literal(""),
    ]),
    repeatedPrefixPercent: z.string().max(6),
    batchEligiblePercent: z.string().max(6),
    inferredFields: z.array(z.enum(INFERRED_FIELD_NAMES)).max(9),
  })
  .strict()
  .superRefine((line, context) => {
    for (const field of line.inferredFields) {
      if (line[field] === "") {
        context.addIssue({
          code: "custom",
          message: "Blank values cannot be marked as inferred.",
          path: ["inferredFields"],
        });
      }
    }
    if (new Set(line.inferredFields).size !== line.inferredFields.length) {
      context.addIssue({
        code: "custom",
        message: "Inferred field names must be unique.",
        path: ["inferredFields"],
      });
    }
  });

export const workloadDraftSchema = z
  .object({
    version: z.literal(2),
    description: z.string().max(2_000),
    lines: z.array(draftLineSchema).min(1).max(10),
    reviewStatus: z.enum(["none", "pending", "reviewed"]).default("none"),
  })
  .strict();

const legacyDraftLineSchema = z
  .object({
    id: z.string().min(1).max(100),
    providerId: z.string().min(1).max(100),
    modelId: z.string().min(1).max(150),
    requestsPerMonth: z.string().max(20),
    inputTokensPerRequest: z.string().max(20),
    outputTokensPerRequest: z.string().max(20),
    taskType: z.enum(taskTypes),
    qualityRequirement: z.enum(qualityRequirements),
    repeatedPrefixPercent: z.string().max(6),
    batchEligiblePercent: z.string().max(6),
  })
  .strict();

const legacyWorkloadDraftSchema = z
  .object({
    version: z.literal(1),
    description: z.string().max(2_000),
    lines: z.array(legacyDraftLineSchema).min(1).max(10),
  })
  .strict();

export type WorkloadDraftLine = z.infer<typeof draftLineSchema>;
export type WorkloadDraft = z.infer<typeof workloadDraftSchema>;

export const WORKLOAD_DRAFT_STORAGE_KEY = "meterline-workload-draft-v1";

export function createBlankWorkloadLine(id: string): WorkloadDraftLine {
  const provider = modelCatalog.providers[0];
  const model =
    provider.models.find((candidate) => candidate.qualityTier !== null) ??
    provider.models[0];

  return {
    id,
    providerId: provider.id,
    modelId: model.id,
    requestsPerMonth: "",
    inputTokensPerRequest: "",
    outputTokensPerRequest: "",
    taskType: "",
    qualityRequirement: "",
    repeatedPrefixPercent: "0",
    batchEligiblePercent: "0",
    inferredFields: [],
  };
}

export function createInitialWorkloadDraft(): WorkloadDraft {
  return {
    version: 2,
    description: "",
    reviewStatus: "none",
    lines: [createBlankWorkloadLine("line-1")],
  };
}

export type StoredDraftResult =
  | { status: "valid"; draft: WorkloadDraft }
  | { status: "invalid-json" }
  | { status: "invalid-shape" };

export function decodeStoredWorkloadDraft(serialized: string): StoredDraftResult {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    return { status: "invalid-json" };
  }

  const legacy = legacyWorkloadDraftSchema.safeParse(value);
  if (legacy.success) {
    return {
      status: "valid",
      draft: {
        version: 2,
        description: legacy.data.description,
        reviewStatus: "none",
        lines: legacy.data.lines.map((line) => ({
          ...line,
          inferredFields: [],
        })),
      },
    };
  }

  const result = workloadDraftSchema.safeParse(value);
  if (!result.success) {
    return { status: "invalid-shape" };
  }
  const hasInferredValues = result.data.lines.some(
    (line) => line.inferredFields.length > 0,
  );
  return {
    status: "valid",
    draft: {
      ...result.data,
      reviewStatus:
        result.data.reviewStatus === "none" && hasInferredValues
          ? "pending"
          : result.data.reviewStatus,
    },
  };
}

function parseNumericInput(
  value: string,
  label: string,
  lineNumber: number,
  errors: string[],
  percentage = false,
): number {
  const trimmed = value.trim();
  const number = trimmed === "" ? Number.NaN : Number(trimmed);

  if (!Number.isFinite(number)) {
    errors.push(`Line ${lineNumber}: enter a valid ${label}.`);
    return Number.NaN;
  }
  if (percentage) {
    if (number < 0 || number > 100) {
      errors.push(`Line ${lineNumber}: ${label} must be from 0% to 100%.`);
      return Number.NaN;
    }
    return number;
  }
  if (!Number.isSafeInteger(number) || number < 0) {
    errors.push(
      `Line ${lineNumber}: ${label} must be a non-negative whole number within the supported range.`,
    );
    return Number.NaN;
  }

  return number;
}

export type WorkloadValidationResult =
  | { success: true; workload: Workload }
  | { success: false; errors: string[] };

export function validateWorkloadDraft(
  draft: WorkloadDraft,
): WorkloadValidationResult {
  const choiceErrors: string[] = [];
  draft.lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const provider = modelCatalog.providers.find(
      (candidate) => candidate.id === line.providerId,
    );
    if (!provider) {
      choiceErrors.push(`Line ${lineNumber}: choose a supported provider.`);
    }
    if (
      !provider?.models.some(
        (candidate) =>
          candidate.id === line.modelId && candidate.qualityTier !== null,
      )
    ) {
      choiceErrors.push(
        `Line ${lineNumber}: choose a supported model for that provider.`,
      );
    }
    if (!line.taskType) {
      choiceErrors.push(`Line ${lineNumber}: choose a task type.`);
    }
    if (!line.qualityRequirement) {
      choiceErrors.push(`Line ${lineNumber}: choose a quality requirement.`);
    }
  });

  const numericValues = draft.lines.map((line, index) => {
    const lineNumber = index + 1;
    const errors: string[] = [];
    const values = {
      requestsPerMonth: parseNumericInput(
        line.requestsPerMonth,
        "requests per month",
        lineNumber,
        errors,
      ),
      inputTokensPerRequest: parseNumericInput(
        line.inputTokensPerRequest,
        "average input tokens per request",
        lineNumber,
        errors,
      ),
      outputTokensPerRequest: parseNumericInput(
        line.outputTokensPerRequest,
        "average output tokens per request",
        lineNumber,
        errors,
      ),
      repeatedPrefixPercent: parseNumericInput(
        line.repeatedPrefixPercent,
        "repeated input prefix",
        lineNumber,
        errors,
        true,
      ),
      batchEligiblePercent: parseNumericInput(
        line.batchEligiblePercent,
        "requests that can wait up to 24 hours",
        lineNumber,
        errors,
        true,
      ),
    };
    return { errors, values };
  });
  const inputErrors = numericValues.flatMap((entry) => entry.errors);
  if (choiceErrors.length > 0 || inputErrors.length > 0) {
    return { success: false, errors: [...choiceErrors, ...inputErrors] };
  }

  const result = workloadSchema.safeParse({
    lines: draft.lines.map((line, index) => ({
      id: line.id,
      providerId: line.providerId,
      modelId: line.modelId,
      requestsPerMonth: numericValues[index].values.requestsPerMonth,
      inputTokensPerRequest: numericValues[index].values.inputTokensPerRequest,
      outputTokensPerRequest: numericValues[index].values.outputTokensPerRequest,
      taskType: line.taskType,
      qualityRequirement: line.qualityRequirement,
      repeatedPrefixShare:
        numericValues[index].values.repeatedPrefixPercent / 100,
      batchEligibleShare:
        numericValues[index].values.batchEligiblePercent / 100,
    })),
  });

  if (!result.success) {
    return {
      success: false,
      errors: result.error.issues.map((issue) => {
        const path = issue.path
          .map((part) =>
            typeof part === "number" ? `line ${part + 1}` : String(part),
          )
          .join(", ");
        return `${path}: ${issue.message}`;
      }),
    };
  }

  return { success: true, workload: result.data };
}
