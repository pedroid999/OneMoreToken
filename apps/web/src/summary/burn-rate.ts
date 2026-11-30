// Pure burn-rate card logic: request URLs, period math, deltas and the Vega-Lite spec.
// No React and no fetch: every rule is unit-tested (pattern of explorer/state.ts).

import type { BurnRate } from "../../../cli/src/summary/contract";

export type { BurnRate } from "../../../cli/src/summary/contract";

const BUCKET_MS = 15 * 60_000;

export function burnRateRequest(period: { from: string; to: string }): string {
  return `/api/burn-rate?from=${encodeURIComponent(period.from)}&to=${encodeURIComponent(period.to)}`;
}

export function priorPeriod(period: {
  from: string;
  to: string;
}): { from: string; to: string } | null {
  const from = Date.parse(period.from);
  const to = Date.parse(period.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) return null;
  const duration = to - from;
  return { from: new Date(from - duration).toISOString(), to: new Date(from).toISOString() };
}

/** Minimal wire-shape guard for fetch validation; every rule the renderer reads is checked. */
export function isBurnRate(value: unknown): value is BurnRate {
  if (typeof value !== "object" || value === null) return false;
  const rate = value as BurnRate;
  return (
    rate.bucketMs === BUCKET_MS &&
    Array.isArray(rate.buckets) &&
    rate.buckets.every(
      (bucket) =>
        typeof bucket === "object" &&
        bucket !== null &&
        typeof bucket.ts === "string" &&
        typeof bucket.tokens === "number" &&
        Number.isSafeInteger(bucket.tokens) &&
        bucket.tokens >= 0 &&
        typeof bucket.usageTurns === "number",
    )
  );
}

export interface BurnRateDelta {
  /** Percent change of active-bucket mean vs prior; negative is burning slower. */
  pct: number | null;
  /** Explained states: the prior series returned no active buckets, so there is no comparison. */
  reason: "noPriorData" | null;
}

/** Mean tokens over active buckets (usageTurns > 0, tokens > 0) of each period; troughs never drag it. */
export function burnRateDelta(
  current: BurnRate | undefined,
  prior: BurnRate | undefined,
): BurnRateDelta {
  const mean = (rate: BurnRate | undefined): number | null => {
    if (!rate) return null;
    if (!isBurnRate(rate)) return null;
    const active = rate.buckets.filter((bucket) => bucket.usageTurns > 0 && bucket.tokens > 0);
    if (active.length === 0) return null;
    const tokens = active.reduce((sum, bucket) => sum + bucket.tokens, 0);
    return tokens / active.length;
  };
  const now = mean(current);
  if (now === null) return { pct: null, reason: null };
  if (!prior || !isBurnRate(prior)) return { pct: null, reason: null };
  const before = mean(prior);
  if (before === null || before === 0) return { pct: null, reason: "noPriorData" };
  return { pct: Math.round(((now - before) / before) * 100), reason: null };
}

const SCHEMA = "https://vega.github.io/schema/vega-lite/v6.json";
type Json = Record<string, unknown>;

const X = { field: "ts", type: "temporal", axis: { title: null, grid: false } };
const Y = { field: "tokens", type: "quantitative", axis: { title: null, grid: true } };

/** Data-free spec: one dataset "burn" of {ts, tokens, series}; prior dashed line, current area+line. */
export function burnRateSpec(labels: { current: string; prior: string }): Json {
  const tooltip = [
    { field: "ts", type: "temporal", title: null },
    { field: "tokens", type: "quantitative", format: "~s", title: null },
    { field: "series", type: "nominal", title: null },
  ];
  return {
    $schema: SCHEMA,
    data: { name: "burn" },
    layer: [
      {
        mark: { type: "line", strokeWidth: 1, opacity: 0.7, dash: [4, 3] },
        transform: [{ filter: { field: "series", oneOf: [labels.prior] } }],
        encoding: { x: X, y: Y },
      },
      {
        mark: { type: "area", opacity: 0.2, line: false },
        transform: [{ filter: { field: "series", oneOf: [labels.current] } }],
        encoding: { x: X, y: Y, tooltip },
      },
      {
        mark: { type: "line", point: false },
        transform: [{ filter: { field: "series", oneOf: [labels.current] } }],
        encoding: { x: X, y: Y },
      },
    ],
  };
}
