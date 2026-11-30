// Pure insight logic for the Summary bento view (T7, S7): deterministic, locally computed
// narrative from burn-rate and quota data. No external service, no invented numbers.

import type { Quotas } from "../quotas/contract";
import { type BurnRate, type BurnRateDelta, isBurnRate } from "./burn-rate";

export interface InsightKind {
  kind: "pace" | "projection" | "quiet";
  /** i18n key suffix under "bento.insight." for this finding. */
  key: string;
  values?: Record<string, unknown>;
}

/** First deterministic finding, in priority order: pacing, then projection, then quiet. */
export function insightFindings(
  current: BurnRate | undefined,
  delta: BurnRateDelta,
  quotas: Quotas | undefined,
): InsightKind[] {
  const out: InsightKind[] = [];
  if (delta.pct !== null && Math.abs(delta.pct) >= 15 && isBurnRate(current)) {
    out.push({
      kind: "pace",
      key: delta.pct > 0 ? "paceFaster" : "paceSlower",
      values: { count: Math.abs(delta.pct), formatted: `${Math.abs(delta.pct)}%` },
    });
  }
  const reset = quotas?.subscriptions
    .flatMap((subscription) => subscription.windows)
    .map((window) =>
      window.projection && !window.projection.reached ? window.projection.projectedLimitAt : null,
    )
    .filter((value): value is string => value !== null)
    .sort()[0];
  if (reset) out.push({ kind: "projection", key: "limitProjection", values: { date: reset } });
  if (out.length === 0) out.push({ kind: "quiet", key: "quiet" });
  return out;
}
