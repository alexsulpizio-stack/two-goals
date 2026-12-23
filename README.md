# Two Goals

Two Goals is a local-first personal compass for two aims, held in this order:

1. **Live eternally with Jesus Christ**
2. **Live financially independent**

The first is a gift, not a score. The second is a stewardship problem that can be measured and acted on.

## Product flow

- **Today** — focused state of both goals, next actions, and AI Guide.
- **Walk** — today’s Word, prayer, gathered church, love of neighbor, prayer journal, and recent pattern.
- **Decision Engine** — retirement-age and strategy comparison, healthcare phases, Social Security timing, bridge-job economics, stress tests, AI Guide, and editable assumptions.

The former **Counsel** experience is the **Plan Assistant**, launched from Independence when help is needed turning an income gap into a practical week of work. The legacy **Steward** route redirects to Independence.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:43147`.

Validation:

```bash
npm run lint
npm test
npm run build
```

## Data and privacy

Two Goals is local-first. It tries browser local storage first, then session storage, then in-memory state. Existing `two-goals:v1` data remains compatible.

Use **Export backup** to download a JSON backup containing practices, prayers, financial values, snapshots, and Plan Assistant answers. Backups are not encrypted.

## Quicken Classic audit

Independence imports **QIF** and **CSV** exports from Quicken Classic for Windows. The raw file is parsed in the browser and is not uploaded.

Before applying an import, Two Goals exposes the evidence behind every headline value:

- every detected account, balance, classification, confidence, and reason
- every parsed transaction, classification, inclusion/exclusion decision, and confidence
- the exact months used for averages
- per-month income, living, giving, transfers, and row counts
- transaction/account classification coverage and items needing review
- warnings and unrecognized account types

Every suggested value can still be edited, unchecked, or approved before it changes Two Goals. QXF is not currently supported.

The optional **Ask Guide to audit** action sends only structured audit information. Transaction details are excluded unless the user explicitly checks the option to include up to 75 rows. The raw Quicken file is never sent to Guide.

## AI Guide

Guide is available on Today and Independence. It can explain calculations, challenge assumptions, identify the most important next action, and review a Quicken audit.

Guide runs through a server-only Next.js route, so no AI credential is exposed to browser code. It supports three provider paths, in this order:

1. `AI_GATEWAY_API_KEY` — explicitly configured Vercel AI Gateway access
2. `OPENAI_API_KEY` — direct OpenAI access; this deliberately overrides automatic Vercel OIDC
3. Vercel’s short-lived request-scoped OIDC credential — automatic AI Gateway authentication

### Private Guide access

Production Guide requests require a private access session. Configure this server-side environment variable before using Guide in production:

```bash
GUIDE_ACCESS_PASSWORD=choose-a-long-private-password
```

The password must be at least 12 characters. The browser exchanges it for an HttpOnly, Secure, SameSite=Strict session cookie that lasts 30 days. The password is not stored in browser state or local storage.

Production **fails closed**: if `GUIDE_ACCESS_PASSWORD` is missing or too short, Guide will not make AI requests. Local development remains unlocked unless a Guide password is explicitly configured.

Guide unlock attempts and Guide requests are both conservatively rate limited. The rate limits are process-local safeguards rather than a distributed abuse-control system, so the access password should still be long and unique.

Vercel OIDC removes the need to store a long-lived Gateway credential, but it does **not** remove AI Gateway billing requirements. The Vercel workspace must have AI Gateway billing enabled, including a valid payment method when Vercel requires one.

For local development or to select a provider explicitly, use one of these configurations:

```bash
# Vercel AI Gateway
AI_GATEWAY_API_KEY=...
# optional; provider/model format, defaults to openai/gpt-5-mini
AI_GATEWAY_MODEL=openai/gpt-5-mini
```

```bash
# Direct OpenAI; also bypasses automatic Vercel AI Gateway routing
OPENAI_API_KEY=...
# optional; defaults to gpt-5-mini
OPENAI_MODEL=gpt-5-mini
```

`GET /api/guide` reports whether Guide can resolve a credential, provider, and model only after the private Guide session is authorized. Guide POST requests are same-origin checked, authenticated, size limited, and rate limited. Gateway billing failures are translated into an actionable setup message in the interface.

When AI Gateway is used, requests explicitly disable prompt training. Guide sends structured financial state, recent snapshots, and today’s practice completion. Prayer-journal text is never sent. Plan Assistant answers are excluded by default and can be included explicitly by the user.

## Retirement decision engine

The Decision Engine replaces the former binary Independence calculation. It compares full retirement, an optional part-time healthcare bridge job, optional contract work, a combined D stress case, and the latest-stop-date fallback across six year-end stop dates (the saved `retirementAge` values 55 through 60).

Fresh sessions use clearly labeled synthetic example financial values, not household records. Existing saved financial inputs are preserved without replacement. This cleanup removes personal default figures from the current source; it does not rewrite earlier Git history.

The default main planning horizon is age 90, with retirement at 59. Each scenario still projects annual cash flows through age 100 by default; the main status, minimum balance, and maximum annual unfunded need use only years through the main horizon. Separate age-95/100 balances and later-life shortfalls remain visible. Changing the main horizon never shortens annual income or cash flows. Saved custom inputs and timing are preserved; nothing changes them automatically.

Older saved plans that lack price-base controls initially use their saved as-of year as a visibly provisional basis; confirm these years against the source amounts. Living and healthcare costs inflate from their explicit price-base years, while mortgage payments and bridge work costs stay fixed nominal. Social Security benefits, bridge-job pay, and contract income are entered in as-of-year dollars and rise with the selected scenario's inflation from the as-of year. The mortgage payoff year is the last year with payments and counts as a full year. Annual saving is added at each year end and earns returns until retirement; the conservative case accumulates at its own return, while base and sequence-stress cases accumulate at the base return. Optional net project income is fixed nominal with an inclusive end year; blank means the complete modeled horizon. Positive child support requires a confirmed inclusive end calendar year. Legacy age cutoffs remain in backups but are not guessed into dates; incomplete support cases are NOT TESTED. Strategy comparisons A/B/C use base assumptions; D is the combined stress case and E retires at 60.

The historical/provisional assumptions are not a current readiness assessment. The 25% margin is a retained heuristic on aggregate assets, not a validated or segregated liquid reserve. Taxes and access remain a pooled simplification; the partial income diagnostic is not ACA MAGI, subsidies are fixed placeholders, and positive income surplus is not reinvested.

Current medical costs already inside the spending run rate can be entered separately; they are removed from retirement spending so the healthcare phases do not count medical costs twice. Results lean conservative: each year's withdrawal is taken at the start of the year, so it earns no return, and 85% of Social Security (the maximum federally taxable share) is taxed. Taxes use either indexed 2027 federal joint brackets or a flat rate; state tax is not modeled. Healthcare can grow faster than general inflation. A Social Security cut is shown only as a separate stress test. The headline yearly gap compares planned spending with the most that lasts through the main planning age, in living-cost base-year dollars. Each scenario models spending inflation, the mortgage payoff, healthcare phases before and after Medicare, independently selected Social Security claim ages, after-tax earned income, pretax withdrawals, taxes, optional life-insurance contingency, and unfunded gaps.

The core case does not require speculative project income or a bridge job that has not been secured. The bridge-job comparison measures after-tax wages plus family healthcare cost avoided, less employee coverage, expected out-of-pocket costs, and work costs.

## Architecture

React state is the single source of truth. The former global DOM controller (`record-ledger.js`) is gone. Quicken parsing is client-side; AI calls are server-side.

This is a planning tool, not financial, tax, legal, or investment advice. Scripture quotations are from the World English Bible (public domain).
