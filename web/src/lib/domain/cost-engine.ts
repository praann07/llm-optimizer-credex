import {
  modelCatalog,
  type CatalogModel,
  type CatalogProvider,
  type ModelCatalog,
} from "@/lib/catalog/catalog";
import {
  workloadSchema,
  type QualityRequirement,
  type TaskType,
  type WorkloadLine,
} from "@/lib/domain/workload";

const qualityRank = {
  frontier: 3,
  mid: 2,
  small: 1,
} as const;

const minimumTierForRequirement: Record<QualityRequirement, number> = {
  must_stay_frontier: qualityRank.frontier,
  good_enough: qualityRank.mid,
  cheapest_that_works: qualityRank.small,
};

const routingTaskTypes: readonly TaskType[] = [
  "classification_extraction",
  "summarisation",
];

export const COST_ENGINE_ASSUMPTIONS = {
  leverOrder: [
    "model downgrade",
    "prompt caching",
    "batch",
    "easy-task routing",
    "Meterline committed-capacity scenario",
  ],
  routingShare: 0.2,
  routingShareBasis:
    "20% of non-batched requests for classification/extraction or summarisation, only when cheapest-that-works allows the small tier.",
  meterlineCommittedCapacityDiscount: 0.2,
  routingTaskTypes,
  cacheWarmup:
    "Assumes one initial cache write for each qualifying traffic stream, then all later repeated-prefix tokens hit; uses the least expensive listed write TTL, and does not model expiry or misses.",
  cacheBatchPolicy:
    "Batch-eligible requests and cache-priced requests are disjoint; no cache/batch discount stacking is assumed.",
} as const;

type EligibleTier = Exclude<CatalogModel["qualityTier"], null>;

type ModelSummary = {
  providerId: string;
  modelId: string;
  displayName: string;
  qualityTier: EligibleTier;
  evidenceUrl: string;
  priceTierLabel: string;
  priceSourceUrl: string;
  priceCheckedAt: string;
};

type ModelCandidate = {
  provider: CatalogProvider;
  model: CatalogModel;
};

type CostStages = {
  baseline: number;
  afterDowngrade: number;
  afterCaching: number;
  afterBatch: number;
  afterRouting: number;
};

export type CostEngineLeverSavings = {
  downgrade: number;
  caching: number;
  batch: number;
  routing: number;
  total: number;
};

export type CostEngineLineResult = {
  lineId: string;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
  baselineModel: ModelSummary;
  selectedModel: ModelSummary;
  routingModel: ModelSummary | null;
  topOptions: Array<ModelSummary & { monthlyCost: number }>;
  stages: CostStages;
  savings: CostEngineLeverSavings;
  routedShare: number;
  batchRequestedShare: number;
  batchAppliedShare: number;
  cacheApplied: boolean;
  providerRules: {
    cacheMode: CatalogModel["cache"]["mode"];
    cacheNote: string;
    cacheSourceUrl: string;
    cacheCheckedAt: string;
    cacheWriteTtl: string | null;
    cacheWriteMultiplier: number;
    batchStatus: CatalogModel["batch"]["status"];
    batchNote: string;
    batchSourceUrl: string;
    batchCheckedAt: string;
  };
};

export type CostEngineResult = {
  catalogVersion: number;
  catalogCheckedAt: string;
  lines: CostEngineLineResult[];
  totals: {
    baselineMonthlyCost: number;
    optimizedMonthlyCost: number;
    totalModeledSavings: number;
    annualizedModeledSavings: number;
    savingsByLever: CostEngineLeverSavings;
    committedCapacityMonthlyCost: number;
    committedCapacitySavings: number;
  };
  assumptions: {
    leverOrder: readonly string[];
    routingShare: number;
    routingShareBasis: string;
    meterlineCommittedCapacityDiscount: number;
    routingTaskTypes: readonly TaskType[];
    cacheWarmup: string;
    cacheBatchPolicy: string;
  };
};

type TrafficCost = {
  cost: number;
  cacheApplied: boolean;
};

function tierRank(tier: CatalogModel["qualityTier"]): number {
  return tier === null ? 0 : qualityRank[tier];
}

function summarizeModel(
  candidate: ModelCandidate,
  line: WorkloadLine,
): ModelSummary {
  if (candidate.model.qualityTier === null) {
    throw new TypeError(
      `Model ${candidate.provider.id}/${candidate.model.id} has no verified quality tier.`,
    );
  }

  const price = getPriceTier(candidate.model, line.inputTokensPerRequest);

  return {
    providerId: candidate.provider.id,
    modelId: candidate.model.id,
    displayName: candidate.model.displayName,
    qualityTier: candidate.model.qualityTier,
    evidenceUrl: candidate.model.qualityEvidenceUrl,
    priceTierLabel: price.label,
    priceSourceUrl: price.sourceUrl,
    priceCheckedAt: price.checkedAt,
  };
}

function findCurrentModel(
  line: WorkloadLine,
  catalog: ModelCatalog,
): ModelCandidate {
  const provider = catalog.providers.find(
    (candidate) => candidate.id === line.providerId,
  );
  if (!provider) {
    throw new RangeError(`Unknown provider: ${line.providerId}.`);
  }

  const model = provider.models.find(
    (candidate) => candidate.id === line.modelId,
  );
  if (!model) {
    throw new RangeError(
      `Unknown model ${line.modelId} for provider ${line.providerId}.`,
    );
  }

  return { provider, model };
}

function getPriceTier(model: CatalogModel, inputTokens: number) {
  const tier = model.priceTiers.find(
    (candidate) =>
      inputTokens >= candidate.minInputTokens &&
      (candidate.maxInputTokens === null ||
        inputTokens <= candidate.maxInputTokens),
  );
  if (!tier) {
    throw new RangeError(
      `No verified price tier covers ${inputTokens} input tokens for ${model.id}.`,
    );
  }
  return tier;
}

function getCacheWriteTerms(model: CatalogModel) {
  const cheapestWrite = model.cache.writeMultipliers.reduce<
    (typeof model.cache.writeMultipliers)[number] | null
  >(
    (cheapest, candidate) =>
      cheapest === null || candidate.multiplier < cheapest.multiplier
        ? candidate
        : cheapest,
    null,
  );

  return {
    ttl: cheapestWrite?.ttl ?? null,
    multiplier: cheapestWrite?.multiplier ?? 1,
  };
}

function baseCostForRequests(
  model: CatalogModel,
  line: WorkloadLine,
  requests: number,
): number {
  const price = getPriceTier(model, line.inputTokensPerRequest);
  const inputCost =
    (requests * line.inputTokensPerRequest * price.inputUsdPerMillion) /
    1_000_000;
  const outputCost =
    (requests * line.outputTokensPerRequest * price.outputUsdPerMillion) /
    1_000_000;
  const cost = inputCost + outputCost;
  if (!Number.isFinite(cost)) {
    throw new RangeError(`Cost overflow while pricing model ${model.id}.`);
  }
  return cost;
}

function costWithPossibleCache(
  model: CatalogModel,
  line: WorkloadLine,
  requests: number,
): TrafficCost {
  const baseCost = baseCostForRequests(model, line, requests);
  const price = getPriceTier(model, line.inputTokensPerRequest);
  const repeatedTokensPerRequest =
    line.inputTokensPerRequest * line.repeatedPrefixShare;

  if (
    model.cache.mode === "unsupported" ||
    price.cachedInputUsdPerMillion === null ||
    repeatedTokensPerRequest <= 0 ||
    requests <= 1 ||
    (model.cache.minimumPrefixTokens !== null &&
      repeatedTokensPerRequest < model.cache.minimumPrefixTokens)
  ) {
    return { cost: baseCost, cacheApplied: false };
  }

  const nonRepeatedInputTokens =
    (line.inputTokensPerRequest - repeatedTokensPerRequest) * requests;
  const firstWriteMultiplier = getCacheWriteTerms(model).multiplier;
  const firstWriteCost =
    (repeatedTokensPerRequest *
      price.inputUsdPerMillion *
      firstWriteMultiplier) /
    1_000_000;
  const readCost =
    (repeatedTokensPerRequest *
      (requests - 1) *
      price.cachedInputUsdPerMillion) /
    1_000_000;
  const cachedInputCost =
    (nonRepeatedInputTokens * price.inputUsdPerMillion) / 1_000_000 +
    firstWriteCost +
    readCost;
  const outputCost =
    (requests * line.outputTokensPerRequest * price.outputUsdPerMillion) /
    1_000_000;
  const cachedCost = cachedInputCost + outputCost;
  if (!Number.isFinite(cachedCost)) {
    throw new RangeError(`Cached cost overflow while pricing model ${model.id}.`);
  }

  if (cachedCost >= baseCost) {
    return { cost: baseCost, cacheApplied: false };
  }

  return { cost: cachedCost, cacheApplied: true };
}

function allCandidates(catalog: ModelCatalog): ModelCandidate[] {
  return catalog.providers.flatMap((provider) =>
    provider.models.map((model) => ({ provider, model })),
  );
}

function compareCandidates(
  left: ModelCandidate,
  right: ModelCandidate,
  line: WorkloadLine,
): number {
  const costDifference =
    baseCostForRequests(left.model, line, line.requestsPerMonth) -
    baseCostForRequests(right.model, line, line.requestsPerMonth);
  if (costDifference !== 0) {
    return costDifference;
  }
  if (left.provider.id !== right.provider.id) {
    return left.provider.id < right.provider.id ? -1 : 1;
  }
  if (left.model.id === right.model.id) {
    return 0;
  }
  return left.model.id < right.model.id ? -1 : 1;
}

function eligibleCandidates(
  line: WorkloadLine,
  catalog: ModelCatalog,
): ModelCandidate[] {
  const minimumRank = minimumTierForRequirement[line.qualityRequirement];
  return allCandidates(catalog).filter(
    (candidate) =>
      candidate.model.qualityTier !== null &&
      tierRank(candidate.model.qualityTier) >= minimumRank,
  );
}

function selectDowngrade(
  current: ModelCandidate,
  line: WorkloadLine,
  catalog: ModelCatalog,
): ModelCandidate {
  const currentRank = tierRank(current.model.qualityTier);
  const requiredRank = minimumTierForRequirement[line.qualityRequirement];
  const nextTier =
    currentRank === qualityRank.frontier
      ? "mid"
      : currentRank === qualityRank.mid
        ? "small"
        : null;

  if (!nextTier || qualityRank[nextTier] < requiredRank) {
    return current;
  }

  const candidate = eligibleCandidates(line, catalog)
    .filter((model) => model.model.qualityTier === nextTier)
    .sort((left, right) => compareCandidates(left, right, line))[0];

  if (
    !candidate ||
    baseCostForRequests(candidate.model, line, line.requestsPerMonth) >=
      baseCostForRequests(current.model, line, line.requestsPerMonth)
  ) {
    return current;
  }

  return candidate;
}

function getTopOptions(
  line: WorkloadLine,
  catalog: ModelCatalog,
): Array<ModelSummary & { monthlyCost: number }> {
  return eligibleCandidates(line, catalog)
    .sort((left, right) => compareCandidates(left, right, line))
    .slice(0, 3)
    .map((candidate) => ({
      ...summarizeModel(candidate, line),
      monthlyCost: baseCostForRequests(
        candidate.model,
        line,
        line.requestsPerMonth,
      ),
    }));
}

function shouldRoute(line: WorkloadLine): boolean {
  return (
    line.qualityRequirement === "cheapest_that_works" &&
    routingTaskTypes.includes(line.taskType)
  );
}

function findRoutingModel(
  line: WorkloadLine,
  selected: ModelCandidate,
  catalog: ModelCatalog,
): ModelCandidate | null {
  if (!shouldRoute(line) || tierRank(selected.model.qualityTier) <= 1) {
    return null;
  }

  return (
    eligibleCandidates(line, catalog)
      .filter((candidate) => candidate.model.qualityTier === "small")
      .sort((left, right) => compareCandidates(left, right, line))[0] ?? null
  );
}

function calculateLine(
  line: WorkloadLine,
  catalog: ModelCatalog,
): CostEngineLineResult {
  const baseline = findCurrentModel(line, catalog);
  const requiredRank = minimumTierForRequirement[line.qualityRequirement];
  if (
    baseline.model.qualityTier === null ||
    tierRank(baseline.model.qualityTier) < requiredRank
  ) {
    throw new RangeError(
      `Current model ${line.providerId}/${line.modelId} does not meet the ${line.qualityRequirement} quality requirement.`,
    );
  }

  const selected = selectDowngrade(baseline, line, catalog);
  const baselineCost = baseCostForRequests(
    baseline.model,
    line,
    line.requestsPerMonth,
  );
  const afterDowngrade = baseCostForRequests(
    selected.model,
    line,
    line.requestsPerMonth,
  );
  const batchAppliedShare =
    selected.model.batch.status === "supported"
      ? line.batchEligibleShare
      : 0;
  const batchRequests = line.requestsPerMonth * batchAppliedShare;
  const regularRequests = line.requestsPerMonth - batchRequests;
  const regularWithCache = costWithPossibleCache(
    selected.model,
    line,
    regularRequests,
  );
  const batchBaseCost = baseCostForRequests(
    selected.model,
    line,
    batchRequests,
  );
  const afterCaching = regularWithCache.cost + batchBaseCost;
  const afterBatch =
    regularWithCache.cost +
    batchBaseCost * (selected.model.batch.discountMultiplier ?? 1);
  const routeCandidate = findRoutingModel(line, selected, catalog);

  let routingModel: ModelCandidate | null = null;
  let routedRequests = 0;
  let afterRouting = afterBatch;
  let afterRoutingCacheApplied = regularWithCache.cacheApplied;

  if (routeCandidate && regularRequests > 0) {
    const proposedRoutedRequests =
      regularRequests * COST_ENGINE_ASSUMPTIONS.routingShare;
    const retainedRequests = regularRequests - proposedRoutedRequests;
    const retainedWithCache = costWithPossibleCache(
      selected.model,
      line,
      retainedRequests,
    );
    const routedWithCache = costWithPossibleCache(
      routeCandidate.model,
      line,
      proposedRoutedRequests,
    );
    const proposedAfterRouting =
      retainedWithCache.cost +
      routedWithCache.cost +
      batchBaseCost * (selected.model.batch.discountMultiplier ?? 1);

    if (proposedAfterRouting < afterBatch) {
      routingModel = routeCandidate;
      routedRequests = proposedRoutedRequests;
      afterRouting = proposedAfterRouting;
      afterRoutingCacheApplied =
        retainedWithCache.cacheApplied || routedWithCache.cacheApplied;
    }
  }

  const savings: CostEngineLeverSavings = {
    downgrade: baselineCost - afterDowngrade,
    caching: afterDowngrade - afterCaching,
    batch: afterCaching - afterBatch,
    routing: afterBatch - afterRouting,
    total: baselineCost - afterRouting,
  };

  if (
    Math.abs(
      savings.total -
        (savings.downgrade +
          savings.caching +
          savings.batch +
          savings.routing),
    ) > 1e-8
  ) {
    throw new Error(`Cost stages do not reconcile for workload line ${line.id}.`);
  }

  const result: CostEngineLineResult = {
    lineId: line.id,
    taskType: line.taskType,
    qualityRequirement: line.qualityRequirement,
    baselineModel: summarizeModel(baseline, line),
    selectedModel: summarizeModel(selected, line),
    routingModel: routingModel ? summarizeModel(routingModel, line) : null,
    topOptions: getTopOptions(line, catalog),
    stages: {
      baseline: baselineCost,
      afterDowngrade,
      afterCaching,
      afterBatch,
      afterRouting,
    },
    savings,
    routedShare:
      line.requestsPerMonth === 0
        ? 0
        : routedRequests / line.requestsPerMonth,
    batchRequestedShare: line.batchEligibleShare,
    batchAppliedShare,
    cacheApplied: afterRoutingCacheApplied,
    providerRules: {
      cacheMode: selected.model.cache.mode,
      cacheNote: selected.model.cache.note,
      cacheSourceUrl: selected.model.cache.sourceUrl,
      cacheCheckedAt: selected.model.cache.checkedAt,
      cacheWriteTtl: getCacheWriteTerms(selected.model).ttl,
      cacheWriteMultiplier: getCacheWriteTerms(selected.model).multiplier,
      batchStatus: selected.model.batch.status,
      batchNote: selected.model.batch.note,
      batchSourceUrl: selected.model.batch.sourceUrl,
      batchCheckedAt: selected.model.batch.checkedAt,
    },
  };

  if (Math.abs(result.stages.afterRouting + result.savings.total - baselineCost) > 1e-8) {
    throw new Error(`Final cost does not reconcile for workload line ${line.id}.`);
  }

  return result;
}

export function calculateWorkloadCost(
  input: unknown,
  catalog: ModelCatalog = modelCatalog,
): CostEngineResult {
  const parsed = workloadSchema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new TypeError(`Invalid workload: ${details}`);
  }

  const lines = parsed.data.lines.map((line) => calculateLine(line, catalog));
  const baselineMonthlyCost = lines.reduce(
    (total, line) => total + line.stages.baseline,
    0,
  );
  const optimizedMonthlyCost = lines.reduce(
    (total, line) => total + line.stages.afterRouting,
    0,
  );
  const totalModeledSavings = baselineMonthlyCost - optimizedMonthlyCost;
  const savingsByLever = lines.reduce<CostEngineLeverSavings>(
    (total, line) => ({
      downgrade: total.downgrade + line.savings.downgrade,
      caching: total.caching + line.savings.caching,
      batch: total.batch + line.savings.batch,
      routing: total.routing + line.savings.routing,
      total: total.total + line.savings.total,
    }),
    {
      downgrade: 0,
      caching: 0,
      batch: 0,
      routing: 0,
      total: 0,
    },
  );
  const committedCapacityDiscount =
    COST_ENGINE_ASSUMPTIONS.meterlineCommittedCapacityDiscount;
  const annualizedModeledSavings = totalModeledSavings * 12;
  const committedCapacityMonthlyCost =
    optimizedMonthlyCost * (1 - committedCapacityDiscount);
  const committedCapacitySavings =
    optimizedMonthlyCost * committedCapacityDiscount;
  if (
    !Number.isFinite(baselineMonthlyCost) ||
    !Number.isFinite(optimizedMonthlyCost) ||
    !Number.isFinite(totalModeledSavings) ||
    !Number.isFinite(annualizedModeledSavings) ||
    Object.values(savingsByLever).some((amount) => !Number.isFinite(amount)) ||
    !Number.isFinite(committedCapacityMonthlyCost) ||
    !Number.isFinite(committedCapacitySavings)
  ) {
    throw new RangeError(
      "Workload cost totals exceed the supported numeric range.",
    );
  }

  return {
    catalogVersion: catalog.schemaVersion,
    catalogCheckedAt: catalog.checkedAt,
    lines,
    totals: {
      baselineMonthlyCost,
      optimizedMonthlyCost,
      totalModeledSavings,
      annualizedModeledSavings,
      savingsByLever,
      committedCapacityMonthlyCost,
      committedCapacitySavings,
    },
    assumptions: COST_ENGINE_ASSUMPTIONS,
  };
}
