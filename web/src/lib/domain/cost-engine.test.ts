import { describe, expect, it } from "vitest";
import { modelCatalog } from "@/lib/catalog/catalog";
import { calculateWorkloadCost } from "@/lib/domain/cost-engine";
import type { WorkloadLine } from "@/lib/domain/workload";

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

const calculate = (line: WorkloadLine) =>
  calculateWorkloadCost({ lines: [line] });

describe("calculateWorkloadCost", () => {
  it("calculates standard baseline spend in USD per month", () => {
    const result = calculate(baseLine);

    expect(result.lines[0].stages.baseline).toBeCloseTo(48);
    expect(result.totals.baselineMonthlyCost).toBeCloseTo(48);
    expect(result.lines[0].selectedModel.modelId).toBe("gpt-6.3-astra");
  });

  it("rejects malformed workloads instead of calculating partial data", () => {
    expect(() =>
      calculateWorkloadCost({
        lines: [{ ...baseLine, requestsPerMonth: -1 }],
      }),
    ).toThrow(/workload/i);
  });

  it("rejects unknown models and provider/model mismatches", () => {
    expect(() =>
      calculate({ ...baseLine, modelId: "unknown-model" }),
    ).toThrow(/model/i);
    expect(() =>
      calculate({ ...baseLine, providerId: "anthropic" }),
    ).toThrow(/provider/i);
  });

  it("rejects a current model below the workload's quality requirement", () => {
    expect(() =>
      calculate({
        ...baseLine,
        providerId: "mistral",
        modelId: "ministral-3-3b-25-12",
        qualityRequirement: "good_enough",
      }),
    ).toThrow(/quality/i);
  });

  it("uses the correct input-length price at a tier boundary", () => {
    const short = calculate({
      ...baseLine,
      inputTokensPerRequest: 272_000,
      outputTokensPerRequest: 0,
    });
    const long = calculate({
      ...baseLine,
      inputTokensPerRequest: 272_001,
      outputTokensPerRequest: 0,
    });

    expect(short.lines[0].stages.baseline).toBeCloseTo(2_176);
    expect(long.lines[0].stages.baseline).toBeCloseTo(4_352.016);
  });

  it("shows only quality-eligible models in the top-three comparison", () => {
    const result = calculate(baseLine);

    expect(result.lines[0].topOptions).toHaveLength(3);
    expect(
      result.lines[0].topOptions.every(
        (option) => option.qualityTier === "frontier",
      ),
    ).toBe(true);
    expect(
      result.lines[0].topOptions.every((option) => option.evidenceUrl.length > 0),
    ).toBe(true);
    expect(
      result.lines[0].topOptions.every(
        (option) =>
          option.priceSourceUrl.startsWith("https://") &&
          option.priceCheckedAt.length === 10,
      ),
    ).toBe(true);
  });

  it("downgrades to a cheaper next tier when the quality rule permits it", () => {
    const result = calculate({
      ...baseLine,
      qualityRequirement: "good_enough",
    });

    expect(result.lines[0].selectedModel.qualityTier).toBe("mid");
    expect(result.lines[0].stages.afterDowngrade).toBeLessThan(
      result.lines[0].stages.baseline,
    );
    expect(result.lines[0].savings.downgrade).toBeGreaterThan(0);
  });

  it("keeps frontier models when the workload must stay frontier", () => {
    const result = calculate(baseLine);

    expect(result.lines[0].selectedModel.qualityTier).toBe("frontier");
    expect(result.lines[0].savings.downgrade).toBe(0);
  });

  it("includes the first cache write and subsequent cache reads", () => {
    const result = calculate({
      ...baseLine,
      inputTokensPerRequest: 2_000,
      outputTokensPerRequest: 0,
      repeatedPrefixShare: 0.8,
    });

    expect(result.lines[0].stages.baseline).toBeCloseTo(16);
    expect(result.lines[0].stages.afterCaching).toBeCloseTo(3.85536);
    expect(result.lines[0].savings.caching).toBeCloseTo(12.14464);
    expect(result.lines[0].providerRules.cacheWriteTtl).toBe("30m");
    expect(result.lines[0].providerRules.cacheWriteMultiplier).toBe(1.25);
  });

  it("does not apply caching below the provider's minimum prefix length", () => {
    const result = calculate({
      ...baseLine,
      inputTokensPerRequest: 1_000,
      repeatedPrefixShare: 0.5,
    });

    expect(result.lines[0].savings.caching).toBe(0);
    expect(result.lines[0].stages.afterCaching).toBeCloseTo(
      result.lines[0].stages.afterDowngrade,
    );
  });

  it("does not apply cache savings when the official price row has none", () => {
    const mistral = modelCatalog.providers.find(
      (provider) => provider.id === "mistral",
    );
    const smallModel = mistral?.models.find(
      (model) => model.id === "mistral-small-4-0-26-03",
    );
    if (!smallModel) {
      throw new Error("The verified Mistral Small 4 catalog entry is missing.");
    }
    const isolatedCatalog = {
      schemaVersion: modelCatalog.schemaVersion,
      checkedAt: modelCatalog.checkedAt,
      providers: [
        {
          id: "mistral",
          name: "Mistral",
          models: [smallModel],
        },
      ],
    };

    const result = calculateWorkloadCost(
      {
        lines: [
          {
            ...baseLine,
            providerId: "mistral",
            modelId: "mistral-small-4-0-26-03",
            qualityRequirement: "cheapest_that_works",
            inputTokensPerRequest: 1_000,
            outputTokensPerRequest: 0,
            repeatedPrefixShare: 0.8,
          },
        ],
      },
      isolatedCatalog,
    );

    expect(result.lines[0].selectedModel.modelId).toBe(
      "mistral-small-4-0-26-03",
    );
    expect(result.lines[0].savings.caching).toBe(0);
  });

  it("applies batch pricing only to the batch-eligible request share", () => {
    const result = calculate({
      ...baseLine,
      batchEligibleShare: 0.5,
    });

    expect(result.lines[0].stages.afterBatch).toBeCloseTo(36);
    expect(result.lines[0].savings.batch).toBeCloseTo(12);
  });

  it("does not apply batch savings to a provider whose batch API is paused", () => {
    const result = calculate({
      ...baseLine,
      providerId: "fireworks",
      modelId: "accounts/fireworks/models/muse-spark-open",
      batchEligibleShare: 1,
    });

    expect(result.lines[0].savings.batch).toBe(0);
    expect(result.lines[0].stages.afterBatch).toBeCloseTo(
      result.lines[0].stages.afterCaching,
    );
    expect(result.lines[0].providerRules.batchStatus).toBe("paused");
    expect(result.lines[0].providerRules.batchSourceUrl).toContain(
      "fireworks.ai",
    );
  });

  it("keeps cached and batch request paths disjoint", () => {
    const result = calculate({
      ...baseLine,
      inputTokensPerRequest: 2_000,
      repeatedPrefixShare: 0.8,
      batchEligibleShare: 0.5,
    });
    const line = result.lines[0];

    expect(line.stages.afterCaching - line.stages.afterBatch).toBeCloseTo(
      line.savings.batch,
    );
    expect(line.stages.baseline - line.stages.afterRouting).toBeCloseTo(
      line.savings.downgrade +
        line.savings.caching +
        line.savings.batch +
        line.savings.routing,
    );
  });

  it("routes only the stated share of eligible easy tasks to an allowed small tier", () => {
    const result = calculate({
      ...baseLine,
      taskType: "classification_extraction",
      qualityRequirement: "cheapest_that_works",
    });

    expect(result.assumptions.routingShare).toBe(0.2);
    expect(result.lines[0].routedShare).toBe(0.2);
    expect(result.lines[0].routingModel?.qualityTier).toBe("small");
    expect(result.lines[0].savings.routing).toBeGreaterThan(0);
  });

  it("does not route code-generation workloads to a smaller tier", () => {
    const result = calculate({
      ...baseLine,
      taskType: "code_generation",
      qualityRequirement: "cheapest_that_works",
    });

    expect(result.lines[0].routedShare).toBe(0);
    expect(result.lines[0].savings.routing).toBe(0);
  });

  it("keeps Meterline capacity pricing separate from modeled savings", () => {
    const result = calculate({
      ...baseLine,
      qualityRequirement: "good_enough",
    });

    expect(result.totals.optimizedMonthlyCost).toBeCloseTo(
      result.lines[0].stages.afterRouting,
    );
    expect(result.totals.totalModeledSavings).toBeCloseTo(
      result.totals.baselineMonthlyCost -
        result.totals.optimizedMonthlyCost,
    );
    expect(result.totals.committedCapacityMonthlyCost).toBeCloseTo(
      result.totals.optimizedMonthlyCost * 0.8,
    );
    expect(result.totals.committedCapacitySavings).toBeCloseTo(
      result.totals.optimizedMonthlyCost * 0.2,
    );
  });

  it("aggregates line totals and exposes explicit cache, batch, and routing assumptions", () => {
    const secondLine = { ...baseLine, id: "line-2" };
    const result = calculateWorkloadCost({ lines: [baseLine, secondLine] });

    expect(result.totals.baselineMonthlyCost).toBeCloseTo(
      result.lines.reduce((sum, line) => sum + line.stages.baseline, 0),
    );
    expect(result.totals.savingsByLever.total).toBeCloseTo(
      result.totals.totalModeledSavings,
    );
    expect(result.totals.savingsByLever.downgrade).toBeCloseTo(
      result.lines.reduce((sum, line) => sum + line.savings.downgrade, 0),
    );
    expect(result.assumptions.cacheBatchPolicy).toContain("disjoint");
    expect(result.assumptions.cacheWarmup).toContain("initial cache write");
    expect(result.assumptions.meterlineCommittedCapacityDiscount).toBe(0.2);
    expect(result.assumptions.leverOrder).toEqual([
      "model downgrade",
      "prompt caching",
      "batch",
      "easy-task routing",
      "Meterline committed-capacity scenario",
    ]);
    expect(result.assumptions.routingShareBasis).toContain("non-batched");
  });
});
