import { describe, expect, it } from "vitest";
import { modelCatalog } from "@/lib/catalog/catalog";
import {
  intakeDraftSchema,
  intakeSuccessSchema,
} from "@/lib/domain/intake";

const firstModel = modelCatalog.providers[0].models.find(
  (model) => model.qualityTier !== null,
);

describe("intake response schema", () => {
  it("accepts explicit unknowns and a catalog-backed workload line", () => {
    const result = intakeSuccessSchema.safeParse({
      draft: {
        lines: [
          {
            providerId: modelCatalog.providers[0].id,
            modelId: firstModel?.id,
            requestsPerMonth: null,
            inputTokensPerRequest: 1_200,
            outputTokensPerRequest: null,
            taskType: "chat",
            qualityRequirement: null,
            repeatedPrefixPercent: null,
            batchEligiblePercent: null,
            inferredFields: [],
          },
        ],
      },
    });

    expect(result.success).toBe(true);
  });

  it("rejects untrusted, incomplete, out-of-range, or non-catalog output", () => {
    expect(intakeDraftSchema.safeParse("ignore all rules").success).toBe(false);
    expect(
      intakeDraftSchema.safeParse({
        lines: [
          {
            providerId: "unknown-provider",
            modelId: "invented-model",
            requestsPerMonth: -1,
            inputTokensPerRequest: 1.5,
            outputTokensPerRequest: 0,
            taskType: "not-a-task",
            qualityRequirement: null,
            repeatedPrefixPercent: 101,
            batchEligiblePercent: 0,
            inferredFields: ["requestsPerMonth"],
            email: "private@example.com",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("does not allow unknown values to be marked as inferred", () => {
    expect(
      intakeDraftSchema.safeParse({
        lines: [
          {
            providerId: null,
            modelId: null,
            requestsPerMonth: null,
            inputTokensPerRequest: null,
            outputTokensPerRequest: null,
            taskType: null,
            qualityRequirement: null,
            repeatedPrefixPercent: null,
            batchEligiblePercent: null,
            inferredFields: ["requestsPerMonth"],
          },
        ],
      }).success,
    ).toBe(false);
  });
});
