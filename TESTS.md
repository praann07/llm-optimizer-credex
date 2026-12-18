# Automated Tests

The current suite covers workload validation, secret-safe environment checks,
catalog structure, official price-source metadata, provider-tier coverage,
price freshness, deterministic cost-engine invariants and savings aggregation,
workload-draft validation/version migration, strict intake output validation,
the mocked Gemini adapter, atomic rate-limit/daily-cap handling,
AI-to-manual fallback, and connected results rendering. Report-sharing and
public-PII-projection tests remain pending with those features.

## Required coverage before submission

- At least 12 deterministic cost-engine tests, including a no-double-count
  invariant.
- Intake tests for garbage input, prompt injection boundaries, invalid schema
  output, timeout, rate limit, daily-cap behavior, and AI-disabled manual
  fallback.
- Privacy projection and report-flow tests.

## Run

```bash
npm --prefix web test
npm --prefix web run check:prices
```

## Test inventory

| File | Coverage | Status |
| --- | --- | --- |
| [`web/src/lib/domain/workload.test.ts`](web/src/lib/domain/workload.test.ts) | Valid workload acceptance, negative counts, bounded shares, and empty workloads | Passing locally |
| [`web/scripts/check-env.test.mjs`](web/scripts/check-env.test.mjs) | Required/optional variables, format checks, no value disclosure, and ignoring inherited credentials | Passing locally |
| [`web/src/lib/catalog/catalog.test.ts`](web/src/lib/catalog/catalog.test.ts) | Six providers, official dated price sources, model-tier coverage, and paused Fireworks batch handling | Passing locally |
| [`web/scripts/check-pricing-freshness.test.mjs`](web/scripts/check-pricing-freshness.test.mjs) | Seven-day boundary, stale rows, future dates, and invalid dates | Passing locally |
| [`web/src/lib/domain/cost-engine.test.ts`](web/src/lib/domain/cost-engine.test.ts) | Baseline pricing, quality gating, length tiers, cache-write assumptions, batch segmentation, routing, capacity scenario, and reconciliation | Passing locally |
| [`web/src/lib/domain/workload-draft.test.ts`](web/src/lib/domain/workload-draft.test.ts) | Versioned local draft decoding, safe numeric conversion, percentages, and invalid input feedback | Passing locally |
| [`web/src/lib/domain/intake.test.ts`](web/src/lib/domain/intake.test.ts) | Strict response shape, catalog IDs, unknown values, and inferred-field consistency | Passing locally |
| [`web/src/lib/server/google-gemini.test.ts`](web/src/lib/server/google-gemini.test.ts) | Instruction/data separation, metered usage extraction, and timeout mapping with mocked fetch | Passing locally |
| [`web/src/lib/server/intake-handler.test.ts`](web/src/lib/server/intake-handler.test.ts) | Input caps, AI-off path, atomic rate/cap denial, settlement, invalid output, and fail-closed behavior | Passing locally |
| [`web/src/components/workload-form.test.tsx`](web/src/components/workload-form.test.tsx) | Storage failure, inferred badges, review-before-validation, manual fallback, and calculation-to-results flow | Passing locally |
| [`web/src/components/results-panel.test.tsx`](web/src/components/results-panel.test.tsx) | Under-$50 disclosure, inactive signup, accessible chart/table, top-three options, and over-$1,000 CTA state | Passing locally |

Manual browser check on 2026-12-16: entered the PDF's sample workload sentence,
validated a complete line, added an incomplete second line to confirm readable
validation feedback, then reloaded and confirmed the note and numeric fields
were restored from local storage.
