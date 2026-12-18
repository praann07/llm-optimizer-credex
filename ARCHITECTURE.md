# Architecture

**Status:** The manual multi-line form, versioned local draft, sourced catalog, pure cost engine, optional server-side Gemini intake, and deterministic results panel are implemented. The live provider call is unverified because credentials are unavailable; sharing and lead capture are still pending.

## System diagram

```mermaid
flowchart LR
  Visitor[Visitor browser] --> Manual[Manual multi-line form]
  Visitor --> IntakeText[Optional plain-English intake]
  IntakeText --> IntakeRoute[Server-only intake route]
  IntakeRoute --> Adapter[Single provider adapter]
  Adapter --> IntakeRoute
  IntakeRoute --> Review[Validated draft with inferred badges]
  Manual --> Review
  Review --> Engine[Pure deterministic cost engine]
  Catalog[Official dated price + tier catalog] --> Engine
  Engine --> Results[Results, lever chart + data table]
  Results -->|Explicit save/share| ReportRoute[Server report route]
  ReportRoute --> Reports[(Supabase public-safe reports)]
  Results -->|Optional consent after results| LeadRoute[Server lead route]
  LeadRoute --> Leads[(Supabase private leads)]
  LeadRoute --> Resend[Resend transactional email]
  Reports --> PublicReport[/r/[id] public page + dynamic OG]
  Draft[Versioned localStorage draft] <--> Manual
```

## Data flow

1. A visitor creates workload lines manually or explicitly asks for optional AI intake. Drafts remain in versioned browser storage.
2. The intake route accepts at most 2,000 description characters and a 16 KiB request body. It requires a valid client IP, applies an atomic per-IP limit (five requests per ten-minute window), and reserves up to $0.02 against the database-enforced $5 UTC-day cap before calling Gemini. The adapter has a 10-second timeout and returns only metered text and usage counts.
3. Zod validates the provider output against catalog IDs, supported enums, bounded values, and an exact response shape. Unknown values stay blank; inferred values carry field-level badges. The visitor must confirm review before validating the workload. No cost is calculated until all required inputs are complete and valid.
4. A pure engine reads the selected workload and versioned, officially sourced catalog. It calculates baseline and eligible alternatives, then applies non-overlapping downgrade, cache, batch, and routing scenarios in a documented order.
5. The results panel presents headline spend/savings, per-line cost progression, three eligible model choices, source links, assumptions, and an accessible lever chart with a data-table alternative. Under-$50 and over-$1,000 states are explicit; their signup/contact controls remain inactive until lead capture is implemented.
6. Once connected, only after results are visible may the visitor explicitly save/share a report or submit optional contact information. The public report projection excludes email and company data.

## Stack and boundaries

| Area | Choice | Responsibility |
| --- | --- | --- |
| Web | Next.js App Router, React, TypeScript strict | Form, results, server routes, share pages, and metadata |
| Styling | Tailwind CSS | Responsive, accessible presentation |
| Validation | Zod | User input and untrusted intake output at runtime boundaries |
| Cost logic | Pure TypeScript | Deterministic calculations only; no LLM, clock, or network dependency |
| Tests | Vitest | Unit and integration tests with external services mocked |
| Persistence | Supabase Postgres | Public report projection, private leads, and atomic daily-cap/rate-limit state |
| Email | Resend | Report link after explicit user consent |
| Hosting / CI | Vercel / GitHub Actions | Hosting and lint/typecheck/test verification |

## Cost and abuse controls

- The only LLM use is optional plain-English intake through the single adapter in `web/src/lib/server/google-gemini.ts`. Missing credentials, malformed output, timeouts, rate limits, or the daily cap leave manual entry available.
- Supabase RPCs atomically enforce the $5 UTC-day maximum and the per-IP window limit. If a provider call times out or fails before token usage can be verified, the reservation is conservatively retained until the UTC day changes; the user sees an error and can continue manually.
- The browser warns that the description is sent to Google only after the visitor selects Parse, and warns against including secrets, private prompts, or customer data. API keys and raw IP addresses are never returned to the browser or intentionally logged.
- Model prices, context-length tiers, cache behavior, batch behavior, and quality placements are recorded with official sources and check dates.
- Savings are reconciled from sequential, non-overlapping stages. The hypothetical Meterline 20% committed-capacity scenario is labeled separately.

## Scale path

The first release targets a small take-home workload. Before 10,000 reports/day, move spend reservations and rate limits to a strongly consistent shared service, queue email, add retention controls and operational alerts, then load-test the report path. Scaling must preserve the engine's deterministic semantics and privacy boundary.
