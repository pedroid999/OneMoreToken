import type { Stats } from "node:fs";
import {
  createSource,
  type Database,
  hashContent,
  loadPricing,
  migrate,
  openDatabase,
} from "@omt/core";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { readBurnRate } from "../src/summary/service";

let db: Database;
const from = "2026-01-01T12:00:00.000Z";
const to = "2026-01-01T13:00:00.000Z";

beforeEach(async () => {
  db = await openDatabase(":memory:");
  await migrate(db);
});

/** Mirrors the summary.test.ts turn fixture: one turn, optional usage row. */
async function turn(id: string, session: string, ts: string, usage = true) {
  const source = createSource({
    agent: "pi",
    path: `/synthetic/${session}.jsonl`,
    adapterVersion: "test",
    ingestedAt: from,
    pricing: loadPricing(),
  });
  const sessionId = hashContent(`session:${session}`);
  await db.run("INSERT INTO turns VALUES ($1, $2, 0, $3, $4, NULL, NULL, NULL, NULL, false)", [
    id,
    sessionId,
    usage ? "assistant" : "user",
    ts,
  ]);
  if (usage)
    await db.run("INSERT INTO usage VALUES ($1, 1000000, 200000, 300000, 400000, NULL, NULL)", [
      id,
    ]);
}

describe("readBurnRate", () => {
  it("buckets tokens into 15-minute UTC-aligned slots, zero-filled", async () => {
    await turn("t1", "s", "2026-01-01T12:05:00.000Z");
    await turn("t2", "s", "2026-01-01T12:07:00.000Z");
    await turn("t3", "s", "2026-01-01T12:44:00.000Z");
    await turn("t4", "s", "2026-01-01T12:50:00.000Z", false);
    const rate = await readBurnRate(db, { from, to });
    expect(rate.bucketMs).toBe(15 * 60_000);
    expect(rate.period).toEqual({ from, to });
    expect(rate.buckets).toHaveLength(4);
    expect(rate.buckets.map((b) => b.ts)).toEqual([
      "2026-01-01T12:00:00.000Z",
      "2026-01-01T12:15:00.000Z",
      "2026-01-01T12:30:00.000Z",
      "2026-01-01T12:45:00.000Z",
    ]);
    // 1.9M tokens per usage turn; the user turn adds usage but no tokens.
    expect(rate.buckets[0]).toEqual({
      ts: "2026-01-01T12:00:00.000Z",
      tokens: 3_800_000,
      usageTurns: 2,
    });
    expect(rate.buckets[1]).toEqual({ ts: "2026-01-01T12:15:00.000Z", tokens: 0, usageTurns: 0 });
    expect(rate.buckets[2]).toEqual({
      ts: "2026-01-01T12:30:00.000Z",
      tokens: 1_900_000,
      usageTurns: 1,
    });
    expect(rate.buckets[3]).toEqual({ ts: "2026-01-01T12:45:00.000Z", tokens: 0, usageTurns: 0 });
  });

  it("returns an empty bucket list for an empty period", async () => {
    const rate = await readBurnRate(db, { from, to });
    expect(rate.buckets).toHaveLength(4);
    for (const bucket of rate.buckets) {
      expect(bucket.tokens).toBe(0);
      expect(bucket.usageTurns).toBe(0);
    }
  });

  it("rejects periods that would exceed the zero-fill cap", async () => {
    const far = "2026-01-20T00:00:00.000Z";
    await expect(readBurnRate(db, { from: "2026-01-01T00:00:00.000Z", to: far })).rejects.toThrow(
      /too long/,
    );
  });

  it("exposes no per-session or per-turn identity (aggregate-only)", async () => {
    await turn("t1", "s", "2026-01-01T12:05:00.000Z");
    const rate = await readBurnRate(db, { from, to });
    expect(Object.keys(rate)).toEqual(["period", "bucketMs", "buckets"]);
    for (const bucket of rate.buckets) {
      expect(Object.keys(bucket).sort()).toEqual(["tokens", "ts", "usageTurns"]);
    }
  });
});

describe("GET /api/burn-rate", () => {
  it("serves the aggregate and rejects invalid periods", async () => {
    const ok = await createApp(db).request(`/api/burn-rate?from=${from}&to=${to}`);
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { buckets: unknown[] };
    expect(body.buckets).toHaveLength(4);

    const invalid = await createApp(db).request(`/api/burn-rate?from=${from}`);
    expect(invalid.status).toBe(400);

    const long = await createApp(db).request(
      `/api/burn-rate?from=2026-01-01T00:00:00.000Z&to=2026-01-20T00:00:00.000Z`,
    );
    expect(long.status).toBe(400);
  });
});
