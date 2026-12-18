# Project Context

This is the single canonical working-notes file. The assignment PDF is the source of truth for submission requirements; this file is operational context, not a replacement for required deliverables.

## Assignment and product

- Project: LLM Cost Optimizer for Meterline, a fictional company.
- Start date: 2026-12-16. Hard deadline: 2026-12-21 23:59 IST; target ready-to-submit time: 18:00 IST.
- Goal: free, no-login analysis of multi-line LLM workloads, with sourced deterministic cost scenarios, optional plain-English intake, results before email, private lead storage, and a privacy-safe share URL.
- Product name is not selected. Use “LLM Cost Optimizer” in technical work until the candidate chooses a collision-checked name.
- The complete brief is in `ASSIGNEMTNT INPUT/Web Dev Assignment 2026 Credex.md`. It is Markdown in the repository; it was read in full.

## Submission files

The PDF requires these 13 Markdown files at repository root: `README.md`, `ARCHITECTURE.md`, `BUILD_LOG.md`, `RETRO.md`, `TESTS.md`, `PRICING_SOURCES.md`, `MODEL_TIERS.md`, `PROMPTS.md`, `GTM.md`, `UNIT_ECONOMICS.md`, `CUSTOMER_CONVERSATIONS.md`, `LANDING_COPY.md`, and `METRICS.md`. It separately requires `.github/workflows/ci.yml`. `DEVLOG.md` is an additional compatibility pointer to `BUILD_LOG.md`. Do not merge or rename these assignment deliverables.

Word limits and formats are in the PDF: `GTM.md` and `UNIT_ECONOMICS.md` 300–700 words each; `METRICS.md` 200–500; each of five `RETRO.md` answers 150–400; each of three real customer conversations 150–300; README requires 2–3 product sentences, at least three genuine screenshots, a demo-video link, quick start, deployment link, and five trade-offs.

## Non-negotiable rules

- Never invent customer conversations, quotes, hours, build-log entries, benchmark evidence, prices, screenshots, test results, deployment status, or user feedback.
- Mark prices that cannot be confirmed on an official page as **unverified** and exclude them from calculations.
- AI is only for plain-English intake. Cost math, quality eligibility, and recommendations are deterministic, typed, and tested.
- All provider calls and secrets are server-side. Enforce a hard $5/day intake spend limit in code, plus the 10-second timeout, input cap, and per-IP rate limit.
- Do not put credentials in the repository, client bundle, logs, chat, or notes. `web/.env.local` is gitignored; the root `.env.example` contains names with empty values.
- Results must be visible before email is requested. Public report data is an explicit allowlist with no email or company name.
- No real email is sent by this automation and no Google Form is submitted. The candidate handles human-only actions.
- Push/deploy standing approval was requested once but no answer was available. Treat push and Vercel deployment as unauthorized until the candidate explicitly approves.
- Never run destructive git operations or force-push without explicit approval.

## Locked stack and boundaries

- Next.js App Router, TypeScript strict, Tailwind CSS, Vitest, ESLint, GitHub Actions, Vercel, Supabase, and Resend.
- The intake LLM is behind one provider-adapter file. Manual mode must work without the provider key.
- The implemented intake uses Google Gemini behind that adapter. It validates no more than 2,000 description characters, hashes the validated client IP with an HMAC keyed by the server-side Supabase service key, limits each IP to five requests per 600-second window, and reserves $0.02 atomically against the $5 UTC-day cap before calling Gemini. The response is Zod-validated; unknown values remain blank and inferred values require explicit review before workload validation.
- If an intake call fails after spend reservation but before token usage can be verified and settled, the full reservation remains counted until the UTC day changes. The endpoint fails closed when Supabase protections are unavailable; AI errors leave manual entry available.
- Use a pure cost-engine module with no network, clock, or LLM dependency. Catalog data carries model IDs, prices, context-length bands, cache/batch rules, source URLs, dates, and task-tier evidence.
- Prefer a dependency-free accessible SVG/CSS lever chart with a data-table alternative.
- Supabase privileged access is server-only. Public reports and private lead/contact data are stored separately and protected with RLS.
- Resend requires a verified sending domain for recipients other than the account owner's address. Use only DNS values supplied by the Resend dashboard; do not guess them.
- `web/` is the Next.js application. Root Markdown files are submission artifacts; `docs/agent-notes/PROJECT_CONTEXT.md` is the only working-notes file; `docs/superpowers/specs/` contains the design; `docs/superpowers/plans/` contains the single implementation plan.

## Implementation conventions

- Keep application code under `web/src/`; use the `@/` import alias and colocate focused tests with the modules they cover.
- Use strict TypeScript without `any` or unexplained suppression comments. Keep cost-engine functions pure and intake parsing protected by Zod schemas.
- Use semantic HTML, visible keyboard focus, accessible names, and at least 4.5:1 text contrast.
- Run `npm --prefix web run lint`, `npm --prefix web run typecheck`, `npm --prefix web test`, and `npm --prefix web run build` for applicable changes.
- Use small Conventional Commits on `main`; never push or deploy without the candidate's explicit approval.

## Cost and model rules

- Support OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, and at least one hosted open-weight model; include flagship, mid-tier, and small options per provider.
- Record official prices per 1M tokens with context-length tiers where applicable, plus each provider's actual prompt-cache and batch rules (or explicit N/A).
- Record a public benchmark, leaderboard, or provider-documentation source for every quality-tier placement and task type; label judgment and limits.
- Workload lines include monthly requests, average input/output tokens, task type, quality requirement, repeated-prefix share, and batch-eligible share.
- Apply downgrade, caching, batch, and routing in a documented sequence using non-overlapping request/token segments. Never apply cache savings to a model already replaced. Attribute each lever incrementally and reconcile baseline minus optimized cost.
- Route only the stated easy-task share; show the assumption. Keep the hypothetical flat 20% Meterline committed-capacity scenario separate from ordinary savings.
- Expose the top three eligible model options, assumptions, and an accessible data-table alternative to the chart.

## Environment variables

The committed `.env.example` has empty assignments only. Local app settings belong in ignored `web/.env.local`; the checker ignores inherited shell credentials and reads only this file. Supabase URL/key are required for database operations; Resend, sender address, app URL, and the optional intake key may be absent until their features are enabled.

| Variable | Use | Handling |
| --- | --- | --- |
| `GOOGLE_AI_STUDIO_API_KEY` | Optional key for the single intake adapter | Server-only; absent means manual mode |
| `SUPABASE_URL` | Supabase project endpoint | Server-side |
| `SUPABASE_SERVICE_ROLE_KEY` | Migrations/server-side privileged operations | Server-only |
| `RESEND_API_KEY` | Transactional report-link email | Server-only |
| `RESEND_FROM_EMAIL` | Verified sender identity | Never claim verified before checking |
| `APP_URL` | Public origin for links and social metadata | Non-secret configuration |

The $5/day cap, $0.02 per-call reservation, 10-second provider timeout, 2,000-character input maximum, 16 KiB request-body cap, and five-per-600-second per-IP limit are enforced in server code, not public environment overrides. The API accepts client IP only from platform proxy headers and validates it before hashing; raw IPs are not stored or intentionally logged. An environment-check script must report `present`, `looks valid`, or `missing` without printing values.

Only the Supabase URL and server key are required for database operations. Resend credentials and sender address, `APP_URL`, and the optional intake key stay optional until their corresponding features are enabled. Resend format checks do not prove that a sender domain is verified.

## Human-only work and blocked inputs

- Candidate selects one of five original app names after GitHub and domain checks.
- Candidate supplies the domain and follows Resend's dashboard-provided DNS setup before using a verified sender.
- Candidate supplies the Supabase project/reference and enters credentials directly in `.env.local` or provider dashboards, never chat.
- Candidate conducts three real 10–15 minute interviews, gives permission/consent as needed, and supplies raw notes. Outreach drafts, script, and notes template are in the “Interview outreach drafts” section below; no interview has been conducted by this automation.
- Candidate confirms hours in daily build-log drafts and writes their own five self-ratings.
- Candidate records a demo video, captures genuine deployed screenshots, tests the live URL in incognito, and submits the Google Form.
- The milestone asks for a real email test, but the hard rule forbids this automation from sending real email. Use mocked tests here; any real delivery verification is a candidate-only action after domain verification.

### Interview outreach drafts

No outreach has been sent. Candidate sends these drafts and conducts the calls; never record a planned question as an answer.

**Warm contact:** “Hi [name] — I’m building a small tool for engineers who pay for LLM APIs, as part of a take-home project. Could I ask you five questions about how your team tracks model/API spend in a 10–15 minute call? I’m interested in your actual workflow, not trying to sell anything. I’ll only quote you with your permission and can keep your notes anonymous. Would [two time options] work?”

**Community contact:** “Hi [name] — your work on [specific public project/post] caught my eye. I’m researching how teams decide whether to change LLM models or use caching/batch pricing. Would you be open to a 10–15 minute research chat? No product pitch; I’m looking for what you actually do today. I’ll ask permission before recording or quoting anything.”

**Five-question script:**

1. What LLM-powered feature or workflow does your team run, and what is your role in it?
2. How do you currently understand the monthly LLM bill and which workloads drive it?
3. Tell me about the last time the bill, model choice, or latency caused a problem. What did you do?
4. How do you decide whether a cheaper model, prompt caching, or batch processing is acceptable? What evidence do you need?
5. If you could change one thing about that process, what would it be? May I quote this answer anonymously in my project write-up?

Use neutral follow-ups (“what happened next?” / “how do you know?”). Do not ask for confidential prompts, keys, or customer data. Ask consent before recording or quoting.

**Private notes template:** date/duration; participant initials, role, and company stage; approximate monthly spend only if volunteered; recording consent; notes in the participant's words; three verbatim quotes only with permission; surprising finding; product implication; candidate-sent follow-up. Candidate keeps raw notes private until sharing them for structuring.

## Verification commands

```bash
npm --prefix web run lint
npm --prefix web run typecheck
npm --prefix web test
npm --prefix web run build
npm --prefix web run check:prices
npm --prefix web audit
```

The required test bar is more than eight total, with at least twelve engine tests, a no-double-count case, intake garbage/prompt-injection/schema/cap tests, and privacy projection coverage. CI runs lint, type-check, and tests for pushes to `main`.

Before calling a feature done: run its targeted tests, full lint/typecheck/test/build as appropriate, verify no secret values in changes, inspect `git diff --check`, and update the directly related deliverables. Before submission: validate exact filenames/word counts, fresh price checks, latest CI, five distinct commit dates, live URL, mobile Lighthouse targets (Performance ≥85, Accessibility ≥90, Best Practices ≥90), and actual artifacts.

## Current state and handoff

- The initial repository was documentation-only. `web/` is now scaffolded with Next.js 15.5, React, TypeScript strict, Tailwind, Vitest, ESLint, Zod, and a PostCSS security override.
- The accessible manual multi-line form uses a versioned localStorage draft and explicit validation. M7 adds the optional `/api/intake` flow: the UI discloses the Google handoff, the server applies Supabase atomic rate/spend guards, a single Gemini adapter has a 10-second timeout, strict Zod validation rejects unsupported output, and inferred values are reviewed before form validation. The Gemini and Supabase calls are covered by mocked tests only; the candidate's `.env.local` still lacks required Supabase settings and the optional Gemini key, so live calls are unverified. The landing shell replaces the generated starter page, and `.github/workflows/ci.yml` runs lint, type-check, and tests for pushes to `main` and pull requests; no GitHub run or live deployment is claimed. The initial Supabase migration defines private report/lead storage, hashed per-IP rate-limit buckets, and atomic daily spend reservations capped at $5. The environment checker validates only `web/.env.local` and never prints values.
- The environment checker reports the two required Supabase settings missing from `web/.env.local`; Resend and other nonessential settings remain optional. The Supabase CLI config is initialized, but migration execution could not be verified because the Docker daemon is unavailable. The typed runtime catalog has 21 official price rows checked on 2026-12-16, cache/batch rules, coarse provider-sourced tiers, and a seven-day freshness check. DeepSeek's direct API currently lists only two active model IDs, so its small tier is explicitly unavailable rather than fabricated. Task-specific cross-provider quality equivalence is not established. The pure deterministic cost engine has 18 focused tests and produces reconciled baseline/optimized stages, aggregate savings by lever, a top-three comparison, and the separate 20% committed-capacity scenario. M8 connects the validated form to a results panel with per-line breakdowns, source links, an accessible chart/table, and threshold states; price-alert/contact controls are intentionally inactive until lead capture is implemented. M7 route and UI tests use mocked provider/database responses; no live Gemini call has occurred. Deployment, interviews, real email, and deployed screenshots remain unavailable/unclaimed.
- Keep all work on `main`; commit small, meaningful Conventional Commits with the required Copilot co-author trailer. Do not push without approval.

## Safe recovery and record keeping

- Prefer `git revert <hash>` for undoing a committed change. Confirm the target before recovery; do not reset, force-push, or delete branches.
- Preserve the assignment source file and its encoding. Use patch/editor tools for non-ASCII Markdown and re-read after edits.
- Keep real event notes for `RETRO.md` private and candidate-authored. The final retro must disclose actual AI-tool use and one observed error, if one occurred.
- Maintain one canonical change/history note here instead of separate BUGS, CHECKLIST, DECISIONS, DEPENDENCIES, DIFFS, FLOW, HANDOVER, MODELS, ROADMAP, and ROLLBACK files.
