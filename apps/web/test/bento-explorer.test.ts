// Pure bento analytics data layer (T5/T6, S4/S6): request bodies, row adapters, data-free specs
// and the POST /api/explorer/query helper. No React: every rule is unit-tested here.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExplorerResult, Row } from "../src/explorer/state";
import {
  agentsQuery,
  agentsTable,
  explorerQuery,
  heatmapPeriod,
  heatQuery,
  heatTable,
  isExplorerResult,
  LOOPBACK_ORIGIN,
  modelsCoverage,
  modelsQuery,
  modelsSpec,
  modelsTable,
  queryInit,
  topModels,
  unassignedSessions,
} from "../src/summary/bento-data";

const from = "2026-01-01T00:00:00.000Z";
const to = "2026-01-08T00:00:00.000Z";
const DAY = 86_400_000;

const modelRow = (patch: Partial<Row> = {}): Row => ({
  model: "claude-opus-4-1",
  computedCost: 12.5,
  reportedCost: null,
  total: 1_500_000,
  computedCostKnown: 2,
  computedCostUnknown: 0,
  ...patch,
});

const result = (rows: Row[]): ExplorerResult => ({
  columns: [],
  rows,
  overlapping: false,
  truncated: false,
});

describe("bento explorer request bodies (S6)", () => {
  it("asks for top models by cost with the period bounds and no invented filter", () => {
    expect(modelsQuery({ from, to })).toEqual({
      metrics: ["computedCost", "reportedCost", "total"],
      dimensions: ["model"],
      from,
      to,
    });
  });

  it("asks for sessions per day by agent", () => {
    expect(agentsQuery({ from, to })).toEqual({
      metrics: ["total", "sessions"],
      dimensions: ["day", "agent"],
      from,
      to,
    });
  });

  it("asks for the day × hour heatmap over the last 28 days ending at the period end", () => {
    const heat = heatQuery({ from, to });
    expect(heat).toEqual({
      metrics: ["total"],
      dimensions: ["day", "hourOfDay"],
      from: new Date(Date.parse(to) - 28 * DAY).toISOString(),
      to,
    });
    // The artboard always shows four weeks: a 7-day period does not shrink the heatmap.
    const week = { from: new Date(Date.parse(to) - 7 * DAY).toISOString(), to };
    expect(heatQuery(week).from).toBe(heat.from);
  });

  it("respects the explorer caps of two dimensions and four metrics", () => {
    for (const body of [
      modelsQuery({ from, to }),
      agentsQuery({ from, to }),
      heatQuery({ from, to }),
    ]) {
      expect(body.dimensions.length).toBeLessThanOrEqual(2);
      expect(body.metrics.length).toBeLessThanOrEqual(4);
    }
  });

  it("keeps an unusable period end untouched instead of inventing dates", () => {
    expect(heatmapPeriod({ from, to: "not a date" })).toEqual({ from, to: "not a date" });
  });
});

describe("topModels", () => {
  it("ranks known computed costs from highest to lowest", () => {
    const models = topModels([
      modelRow({ model: "haiku", computedCost: 2 }),
      modelRow({ model: "opus", computedCost: 218.4 }),
      modelRow({ model: "sonnet", computedCost: 83.1 }),
    ]);
    expect(models.map((model) => model.model)).toEqual(["opus", "sonnet", "haiku"]);
  });

  it("keeps unknown cost null instead of zero and ranks those groups last by tokens", () => {
    const models = topModels([
      modelRow({
        model: null,
        computedCost: null,
        total: 900,
        computedCostKnown: 0,
        computedCostUnknown: 2,
      }),
      modelRow({ model: "opus", computedCost: 12.5 }),
      modelRow({
        model: "unpriced",
        computedCost: null,
        total: 300,
        computedCostKnown: 0,
        computedCostUnknown: 1,
      }),
    ]);
    expect(models.map((model) => model.model)).toEqual(["opus", null, "unpriced"]);
    expect(models[1]?.computedCost).toBeNull();
    expect(models[2]?.computedCost).toBeNull();
    expect(models.map((model) => model.computedCost)).not.toContain(0);
  });

  it("sums the coverage counts the response reports", () => {
    const rows = [
      modelRow({ computedCostKnown: 3, computedCostUnknown: 1 }),
      modelRow({ computedCostKnown: 0, computedCostUnknown: 2 }),
    ];
    expect(modelsCoverage(rows)).toEqual({ known: 3, total: 6 });
  });
});

describe("row adapters", () => {
  it("relabels a null model with the translated label and keeps its cost unknown", () => {
    const models = topModels([
      modelRow({ model: null, computedCost: null, computedCostKnown: 0, computedCostUnknown: 1 }),
    ]);
    expect(modelsTable(models, "Unknown model")).toEqual([
      { model: "Unknown model", computedCost: null },
    ]);
  });

  it("relabels null day and agent groups of the sessions dataset", () => {
    const rows = [
      { day: "2026-01-01", agent: "pi", sessions: 2, total: 1000 },
      { day: null, agent: null, sessions: 1, total: 500 },
    ];
    expect(agentsTable(rows, "Unknown")).toEqual([
      { day: "2026-01-01", agent: "pi", sessions: 2, total: 1000 },
      { day: "Unknown", agent: "Unknown", sessions: 1, total: 500 },
    ]);
  });

  it("counts the sessions the response could not attribute to an agent", () => {
    expect(
      unassignedSessions([
        { day: "2026-01-01", agent: "pi", sessions: 2, total: 1000 },
        { day: "2026-01-02", agent: null, sessions: 3, total: 500 },
        { day: "2026-01-03", agent: null, sessions: 1, total: 100 },
      ]),
    ).toBe(4);
  });

  it("relabels null day and hour groups of the heatmap dataset", () => {
    const rows = [
      { day: "2026-01-01", hourOfDay: 9, total: 12000 },
      { day: null, hourOfDay: null, total: 300 },
    ];
    expect(heatTable(rows, "(no value)")).toEqual([
      { day: "2026-01-01", hourOfDay: 9, total: 12000 },
      { day: "(no value)", hourOfDay: "(no value)", total: 300 },
    ]);
  });
});

describe("models spec", () => {
  it("reuses the explorer bar spec over one named dataset with localized labels", () => {
    const spec = modelsSpec({ model: "Model", cost: "Computed cost" }) as {
      data: { name: string };
      mark: { type: string };
      encoding: Record<string, { field?: string; title?: string; axis?: { format?: string } }>;
      transform?: unknown;
    };
    expect(spec.data).toEqual({ name: "table" });
    expect(spec.mark.type).toBe("bar");
    expect(spec.encoding.x?.field).toBe("model");
    expect(spec.encoding.x?.title).toBe("Model");
    expect(spec.encoding.y?.field).toBe("computedCost");
    expect(spec.encoding.y?.title).toBe("Computed cost");
    // The cost axis reads in USD, like the Summary costs panel.
    expect(spec.encoding.y?.axis?.format).toBe("$,.2f");
    expect(JSON.stringify(spec.encoding.tooltip)).toContain("Computed cost");
    expect(spec.transform).toBeUndefined();
  });
});

describe("POST /api/explorer/query helper", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds a JSON POST carrying the loopback Origin the write guard expects", () => {
    const body = modelsQuery({ from, to });
    const init = queryInit(body);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "content-type": "application/json", origin: LOOPBACK_ORIGIN });
    expect(JSON.parse(String(init.body))).toEqual(body);
  });

  it("resolves the aggregate rows and rejects a failed or malformed response", async () => {
    const rows = [modelRow()];
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    fetcher.mockResolvedValueOnce(
      new Response(JSON.stringify(result(rows)), {
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(explorerQuery(modelsQuery({ from, to }))).resolves.toEqual(result(rows));
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("/api/explorer/query");
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe("POST");

    fetcher.mockResolvedValueOnce(new Response("PRIVATE", { status: 500 }));
    await expect(explorerQuery(modelsQuery({ from, to }))).rejects.toThrow();

    fetcher.mockResolvedValueOnce(
      new Response(JSON.stringify({ rows: "nope" }), {
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(explorerQuery(modelsQuery({ from, to }))).rejects.toThrow();
  });
});

describe("isExplorerResult", () => {
  it("accepts the aggregate contract and rejects malformed payloads", () => {
    expect(isExplorerResult(result([modelRow()]))).toBe(true);
    expect(isExplorerResult({ ...result([]), rows: null })).toBe(false);
    expect(isExplorerResult({ ...result([]), truncated: "no" })).toBe(false);
    expect(isExplorerResult({ columns: [], rows: [] })).toBe(false);
    expect(isExplorerResult(null)).toBe(false);
    expect(isExplorerResult("rows")).toBe(false);
  });
});
