# LLM Cost Optimizer

This project is building a free web app that estimates LLM workload costs and compares defensible ways to reduce them. It is for engineers and founders who pay for LLM APIs and want an auditable estimate before they change models or routing.

**Status:** The local foundation, source-dated catalog, deterministic cost engine, and accessible manual workload form are ready. The form saves a versioned draft in this browser only; it is not yet connected to the results UI. Plain-English intake, GitHub CI confirmation, a connected backend, real email, and deployment are not yet claimed.

**Live URL:** Not deployed. Deployment requires the candidate's standing approval and Vercel access.

## Quick start

Requires Node.js 22.22, 24.15, or newer and npm.

```bash
npm --prefix web ci
npm --prefix web run dev
```

The app must support manual analysis without service credentials. Add local settings to ignored `web/.env.local`, using the root `.env.example` as the names-only template. See [environment configuration](docs/agent-notes/PROJECT_CONTEXT.md#environment-variables); never put credentials in the client or commit them.

Run `npm --prefix web run check:env` to check required settings without printing their values, and `npm --prefix web run check:prices` to detect stale price rows. Apply the Supabase schema from [`supabase/migrations/20261216000000_initial_schema.sql`](supabase/migrations/20261216000000_initial_schema.sql) in the Supabase SQL Editor when a project is available.

## Screenshots and demo

No product screenshots or demo video exist yet. Add three genuine screenshots from the deployed app and a recorded demo link here after they are captured; do not use mockups as shipped-product evidence.

## Decisions

1. **Next.js App Router:** one deployable application can serve the interactive form, server-only integrations, public report pages, and Open Graph images.
2. **Strict TypeScript:** runtime validation and explicit domain types make model, workload, and report boundaries reviewable.
3. **Deterministic cost math:** only the plain-English intake may use an LLM; pricing, eligibility, and savings remain typed code with tests.
4. **Manual-first fallback:** a missing, failed, or disabled AI service must not prevent a visitor from entering a workload and calculating results.
5. **Explicit, separated storage:** public report data is allowlisted separately from private contact data; results appear before any email request.

## Project documents

The assignment deliverables stay at the repository root. The single working context is [`PROJECT_CONTEXT.md`](docs/agent-notes/PROJECT_CONTEXT.md); the approved design and one implementation plan are under [`docs/superpowers/`](docs/superpowers/).

## Verification

Run `npm --prefix web run lint`, `npm --prefix web run typecheck`, `npm --prefix web test`, `npm --prefix web run build`, and `npm --prefix web run check:prices`. See [`TESTS.md`](TESTS.md) for the current test inventory.
