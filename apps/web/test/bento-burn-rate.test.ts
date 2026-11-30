import { describe, expect, it } from "vitest";
import type { BurnRate } from "../src/summary/burn-rate";
import {
  burnRateDelta,
  burnRateRequest,
  burnRateSpec,
  isBurnRate,
  priorPeriod,
} from "../src/summary/burn-rate";

const bucket = (ts: string, tokens: number, usageTurns = tokens > 0 ? 1 : 0) => ({
  ts,
  tokens,
  usageTurns,
});

describe("burnRateRequest", () => {
  it("builds an aggregate-only GET with URL-encoded period", () => {
    expect(
      burnRateRequest({ from: "2026-01-01T00:00:00.000Z", to: "2026-01-02T00:00:00.000Z" }),
    ).toBe("/api/burn-rate?from=2026-01-01T00%3A00%3A00.000Z&to=2026-01-02T00%3A00%3A00.000Z");
  });
});

describe("priorPeriod", () => {
  it("mirrors the same duration immediately before the period", () => {
    expect(
      priorPeriod({ from: "2026-01-02T00:00:00.000Z", to: "2026-01-03T00:00:00.000Z" }),
    ).toEqual({
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-02T00:00:00.000Z",
    });
  });
  it("is null for invalid or empty periods", () => {
    expect(priorPeriod({ from: "nope", to: "2026-01-01T00:00:00.000Z" })).toBeNull();
    expect(
      priorPeriod({ from: "2026-01-01T00:00:00.000Z", to: "2026-01-01T00:00:00.000Z" }),
    ).toBeNull();
  });
});

describe("isBurnRate", () => {
  it("accepts a valid aggregate and rejects malformed shapes", () => {
    const ok: BurnRate = {
      period: { from: "2026-01-01T00:00:00.000Z", to: "2026-01-02T00:00:00.000Z" },
      bucketMs: 900_000,
      buckets: [bucket("2026-01-01T00:00:00.000Z", 12)],
    };
    expect(isBurnRate(ok)).toBe(true);
    expect(isBurnRate({ ...ok, bucketMs: 60_000 })).toBe(false);
    expect(isBurnRate({ ...ok, buckets: [{ ...ok.buckets[0], tokens: -1 }] })).toBe(false);
    expect(isBurnRate(null)).toBe(false);
    expect(isBurnRate({ buckets: [] })).toBe(false);
  });
});

describe("burnRateDelta", () => {
  const current: BurnRate = {
    period: { from: "2026-01-02T00:00:00.000Z", to: "2026-01-03T00:00:00.000Z" },
    bucketMs: 900_000,
    buckets: [bucket("2026-01-02T10:00:00.000Z", 2000), bucket("2026-01-02T11:00:00.000Z", 0)],
  };
  it("compares active-bucket means and rounds the percent positive", () => {
    const prior: BurnRate = {
      period: { from: "2026-01-01T00:00:00.000Z", to: "2026-01-02T00:00:00.000Z" },
      bucketMs: 900_000,
      buckets: [bucket("2026-01-01T10:00:00.000Z", 1000)],
    };
    expect(burnRateDelta(current, prior)).toEqual({ pct: 100, reason: null });
  });
  it("reports slower burn with a negative percent", () => {
    const prior: BurnRate = {
      ...current,
      buckets: [bucket("2026-01-01T10:00:00.000Z", 4000)],
    };
    expect(burnRateDelta(current, prior)).toEqual({ pct: -50, reason: null });
  });
  it("never invents a comparison when the prior period has no active buckets", () => {
    const prior: BurnRate = {
      ...current,
      buckets: [bucket("2026-01-01T10:00:00.000Z", 0)],
    };
    expect(burnRateDelta(current, prior)).toEqual({ pct: null, reason: "noPriorData" });
    expect(burnRateDelta(current, undefined)).toEqual({ pct: null, reason: null });
  });
});

describe("burnRateSpec", () => {
  it("is data-free, layered over one named dataset, with series filters", () => {
    const spec = burnRateSpec({ current: "current", prior: "prior" }) as {
      data: { name: string };
      layer: Array<{ transform: unknown; encoding: unknown; mark: unknown }>;
    };
    expect(spec.data).toEqual({ name: "burn" });
    expect(spec.layer).toHaveLength(3);
    for (const layer of spec.layer) {
      expect(JSON.stringify(layer.transform)).toMatch(/"oneOf"/);
      expect((layer.encoding as { x: { field: string } }).x.field).toBe("ts");
      expect((layer.encoding as { y: { field: string } }).y.field).toBe("tokens");
    }
  });
});
