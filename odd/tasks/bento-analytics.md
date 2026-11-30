# Feature: Bento analytics dashboard (redesign of Summary view)

Implement design artboard `design/omt-dashboard-redesign/02-bento-analytics.html` in the real stack
(React + Vega-Lite + tokens from `data/theme/`). Canvas handoff recorded for artboard
`omt-dashboard-redesign/02-bento-analytics.html`.

## Specs

S1. User request (verbatim): «Me gustaria renovar totalmente el design y system design de OneMoreToken, queremos un aspecto mas cool que siga las últimas tendencias de diseño, quye sea mas funcional y mas Ai first developer, además queremos que todos los gráficos de consumo que se usan sean muchos mas atractivos, funcionales útiles design SOTA»

S2. Handoff (verbatim): "Implement the design artboard design/omt-dashboard-redesign/02-bento-analytics.html ... Implement it in the project's real stack. Use the artboard as the visual spec: map its parts to the project's existing components and styles, and do not copy the artboard HTML verbatim. Take colors, typography, spacing, radius and shadows from design/system.md, the project's token source."

S3. The Summary view (`/`, route id `summary`, `apps/web/src/views/SummaryView.tsx`) becomes a 12-column bento grid of panels mirroring the artboard's card structure: burn-rate hero, runway, spend, tokens, activity heatmap (4 weeks, day × hour), top models by cost, sessions per day by agent, quota windows, insight card. Period toolbar (7/30/custom) and all existing summary semantics (period bounds, cost coverage, stale pricing, issues warnings, empty/error/loading states) are preserved.

S4. Charts use the existing `Chart` component (Vega-Lite, `apps/web/src/explorer/Chart.tsx`) with data-free specs + `injectData`; theme colors come from `buildVegaConfig` / `THEME_TOKENS`; chart titles, axes, legends and tooltips use i18n keys (spec §8.5). No hand-drawn SVG in app code.

S5. CSS is token-only (`design/system.md`; `data/theme/base.json`, `data/theme/themes.json`): no hex colors, no color functions, no px/rem literals in `apps/web/src/styles` (enforced by `test/css-tokens.test.ts`). The bento grid (`--layout-*`, `--space-*`, `--radius-*`, `--border-*`) is a new layer that does not break the stacked `.panel` flow used by other views (per-view overrides in `quotas.css`, `explorer.css`, `session.css` keep working).

S6. Data sources, no new UI-invented numbers:
- Burn-rate series: NEW aggregate `GET /api/burn-rate?from&to` in `apps/cli/src` (aggregate-only, spec §7.1): `{ period, bucketMs, buckets: [{ ts, tokens, usageTurns }] }`, 15-minute UTC-aligned buckets over `turns.ts` (ms precision exists), reusing the summary period parser and pricing-checkpoint join conventions where applicable. Delta "vs prior period" is computed client-side from a second request.
- Top models: `POST /api/explorer/query` with `dimensions:["model"]`, metrics `["computedCost","reportedCost","total"]` (2-dim/4-metric caps respected); render coverage honestly (null cost ≠ 0, `summary.estimatedApiEquivalent` wording rules).
- Sessions/day by agent: `POST /api/explorer/query` with `dimensions:["day","agent"]`, metrics `["total","sessions"]`.
- Heatmap: `POST /api/explorer/query` with `dimensions:["day","hourOfDay"]`, metric `["total"]`, last 28 days.
- Quota windows + runway: existing `GET /api/quotas` (`apps/web/src/quotas/*`), reuse `QuotaStatus` data shape; subscription-level windows (not per-model); `resetsAt` formatted per locale.

S7. Insight card: deterministic, locally computed narrative from the burn-rate series and quota projection (pacing vs prior period, projected limit, suggested headroom). Honest copy: it does not claim an external AI service (spec §9 privacy, no telemetry). i18n key naming avoids the word "AI" unless it is qualified as local.

S8. Every new visible string gets an i18n key present in BOTH `es.json` and `en.json` with correct plurals (spec §8.5); `pnpm check` enforces parity.

S9. Every new behavior gets test-first coverage where a runnable test applies: backend aggregate (buckets, empty period, period bounds, aggregate-only shape), frontend contract rendering, i18n parity (already enforced), CSS token test (already enforced). Existing summary semantics keep their tests green.

S10. Risk line per change unit: backend touches a new read-only endpoint (no schema change, no writer contention) — `Risk: item 6` applies until tests prove the shape; frontend is presentation-only — `Risk: none` expected unless shared CSS is touched (then item 3 differential check).

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S3, S5, S6 | Backend: `GET /api/burn-rate` aggregate (service, contract, route, tests) | `6f7f160` |
| T2 | S3, S5, S6 | Frontend: bento grid CSS layer (tokens only) + SummaryView shell (toolbar, spend/tokens cards) | `558fece` |
| T3 | S4, S6 | Frontend: burn-rate hero card with Vega-Lite series + prior-period delta | `77255f8` |
| T4 | S4, S6 | Frontend: quota runway + windows cards from /api/quotas | `9742e32` |
| T5 | S4, S6 | Frontend: top models by cost card (explorer query, coverage) | `6601d34` |
| T6 | S4, S6 | Frontend: sessions/day by agent + day×hour heatmap cards | `6601d34` |
| T7 | S7, S8 | Frontend: local insight card + i18n es/en keys | `3a33fdf` |
| T8 | S9, S10 | Verify: pnpm check green, differential check on shared CSS, work-unit commits sliced | `86642bf` |

## Log

L1 (user, verbatim): «Me gustaria renovar totalmente el design y system design de OneMoreToken, queremos un aspecto mas cool que siga las últimas tendencias de diseño, quye sea mas funcional y mas Ai first developer, además queremos que todos los gráficos de consumo que se usan sean muchos mas atractivos, funcionales útiles design SOTA»

L2 (user): Eligió el artboard 02 "Bento analytics" mediante el canvas de diseño; encargo de implementación recibido vía handoff del canvas: "Implement the design artboard design/omt-dashboard-redesign/02-bento-analytics.html" (ver S2).

L3 (decision, agent): La serie horaria de burn rate requiere un nuevo agregado backend (T1); se congela su contrato en S6 para que frontend y backend se desarrollen en paralelo con superficies de edición disjuntas (`apps/cli/src` vs `apps/web/src`).

L4 (decision, agent): La "AI note" del artboard se implementa como insight determinista calculado localmente (S7); el proyecto es privacy-first y no tiene backend de LLM, así que el texto nunca sugerirá un servicio externo.

L5 (evidence): T8 verification — full `pnpm check` green: typecheck (5 projects), lint exit 0 (design/ excluded from biome as standalone design deliverables), 1133 tests across 73 files. Feature commits on feat/bento-analytics: 6f7f160, 558fece, 77255f8, 9742e32, 6601d34, 3a33fdf, 86642bf, bdf6772 (design artifacts). Slice tally tracked by commit slices ≥ ~400 lines each; publishing (push/PR) remains the user's decision.
