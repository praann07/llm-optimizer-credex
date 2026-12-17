import { z } from "zod";
import { modelCatalog } from "@/lib/catalog/catalog";
import {
  qualityRequirements,
  taskTypes,
} from "@/lib/domain/workload";

export const INFERRED_FIELD_NAMES = [
  "providerId",
  "modelId",
  "requestsPerMonth",
  "inputTokensPerRequest",
  "outputTokensPerRequest",
  "taskType",
  "qualityRequirement",
  "repeatedPrefixPercent",
  "batchEligiblePercent",
] as const;

const nullableNonNegativeInteger = z.number().int().nonnegative().nullable();
const nullablePercent = z.number().min(0).max(100).nullable();

const intakeLineSchema = z
  .strictObject({
    providerId: z.string().nullable(),
    modelId: z.string().nullable(),
    requestsPerMonth: nullableNonNegativeInteger,
    inputTokensPerRequest: nullableNonNegativeInteger,
    outputTokensPerRequest: nullableNonNegativeInteger,
    taskType: z.enum(taskTypes).nullable(),
    qualityRequirement: z.enum(qualityRequirements).nullable(),
    repeatedPrefixPercent: nullablePercent,
    batchEligiblePercent: nullablePercent,
    inferredFields: z.array(z.enum(INFERRED_FIELD_NAMES)).max(9),
  })
  .superRefine((line, context) => {
    const provider = line.providerId
      ? modelCatalog.providers.find(
          (candidate) => candidate.id === line.providerId,
        )
      : undefined;

    if (line.providerId !== null && !provider) {
      context.addIssue({
        code: "custom",
        message: "Provider must match a supported catalog ID.",
        path: ["providerId"],
      });
    }

    if (line.modelId !== null) {
      const model = provider?.models.find(
        (candidate) => candidate.id === line.modelId,
      );
      if (!model || model.qualityTier === null) {
        context.addIssue({
          code: "custom",
          message: "Model must match a supported, tiered catalog entry.",
          path: ["modelId"],
        });
      }
    }

    for (const field of line.inferredFields) {
      if (line[field] === null) {
        context.addIssue({
          code: "custom",
          message: "Unknown values cannot be marked as inferred.",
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

export const intakeDraftSchema = z.strictObject({
  lines: z.array(intakeLineSchema).min(1).max(10),
});

export const intakeSuccessSchema = z.strictObject({
  draft: intakeDraftSchema,
});

export type IntakeDraft = z.infer<typeof intakeDraftSchema>;
export type IntakeDraftLine = IntakeDraft["lines"][number];
export type InferredFieldName = (typeof INFERRED_FIELD_NAMES)[number];
