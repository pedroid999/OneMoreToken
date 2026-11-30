import { describe, expect, it } from "vitest";
import type { Quotas } from "../src/quotas/contract";
import type { BurnRate } from "../src/summary/burn-rate";
import { burnRateDelta } from "../src/summary/burn-rate";
import { type InsightKind, insightFindings } from "../src/summary/insight";

const rate = (tokens: number): BurnRate => ({
  period: { from: "2026-01-01T00:00:00.000Z", to: "2026-01-02T00:00:00.000Z" },
  bucketMs: 900_000,
  buckets: [{ ts: "2026-01-01T00:00:00.000Z", tokens, usageTurns: tokens > 0 ? 1 : 0 }],
});

const quotas = (projectedLimitAt: string | null, reached = false): Quotas =>
  ({
    config: { status: "ok" },
    calibrations: { status: "ok" },
    subscriptions: [
      {
        id: "sub",
        planId: "plan",
        label: "Plan",
        provider: "anthropic",
        startedAt: null,
        endedAt: null,
        monthlyPriceUsd: null,
        windows: [
          {
            kind: "five_hours",
            unit: "usd",
            limitSource: "plan",
            limitUsd: 12,
            limitTokens: null,
            windows: [],
            current: null,
            resetsAt: null,
            projection: projectedLimitAt ? { projectedLimitAt, reached, estimated: true } : null,
            overLimitUsd: 0,
            calibration: { readings: [], meanAbsoluteDeviationPct: null },
          },
        ],
        extractedValue: { apiEquivalentUsd: 0, unpricedTurns: 0, paidUsd: null, ratio: null },
      },
    ],
  }) as unknown as Quotas;

describe("insightFindings", () => {
  it("reports a large pace change with its percent", () => {
    const delta = burnRateDelta(rate(4_000_000), rate(2_000_000));
    expect(insightFindings(rate(4_000_000), delta, undefined)).toEqual([
      {
        kind: "pace",
        key: "paceFaster",
        values: { count: 100, formatted: "100%" },
      } satisfies InsightKind,
    ]);
  });
  it("reports a slower burn symmetrically", () => {
    const delta = burnRateDelta(rate(1_000_000), rate(4_000_000));
    expect(insightFindings(rate(1_000_000), delta, undefined)[0]).toMatchObject({
      kind: "pace",
      key: "paceSlower",
      values: { count: 75 },
    });
  });
  it("ignores small pace changes below the 15% significance threshold", () => {
    const now = rate(1_100_000);
    const prior = rate(1_000_000);
    const delta = burnRateDelta(now, prior);
    expect(delta.pct).toBe(10);
    expect(insightFindings(now, delta, undefined)).toEqual([{ kind: "quiet", key: "quiet" }]);
  });
  it("surfaces the earliest unreached quota projection", () => {
    const now = rate(1_000_000);
    const prior = rate(1_000_000);
    const delta = burnRateDelta(now, prior);
    expect(insightFindings(now, delta, quotas("2026-01-01T18:00:00.000Z"))).toEqual([
      { kind: "projection", key: "limitProjection", values: { date: "2026-01-01T18:00:00.000Z" } },
    ]);
  });
  it("keeps both findings in priority order when both apply", () => {
    const delta = burnRateDelta(rate(4_000_000), rate(1_000_000));
    const found = insightFindings(rate(4_000_000), delta, quotas("2026-01-01T18:00:00.000Z"));
    expect(found.map((f) => f.kind)).toEqual(["pace", "projection"]);
  });
  it("stays quiet when nothing is significant", () => {
    const delta = burnRateDelta(undefined, undefined);
    expect(insightFindings(undefined, delta, undefined)).toEqual([{ kind: "quiet", key: "quiet" }]);
  });
});
