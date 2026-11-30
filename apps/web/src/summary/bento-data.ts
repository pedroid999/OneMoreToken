// Pure bento analytics data layer (T5/T6, S4/S6): periodized explorer query bodies, the
// POST /api/explorer/query helper and response-row adapters feeding data-free Vega-Lite specs.
// No React: every rule is unit-tested (pattern of explorer/state.ts and summary/burn-rate.ts).

import type { ExplorerDimension, ExplorerMetric, ExplorerResult, Row } from "../explorer/state";
import { buildChartSpec, localizeSpec, prepareData } from "../explorer/state";

const DAY_MS = 86_400_000;
/** The artboard heatmap always covers four weeks, whatever the selected Summary period is. */
export const HEATMAP_DAYS = 28;

export interface Period {
  from: string;
  to: string;
}

/** Strict POST /api/explorer/query body (packages/core ExplorerQuerySchema, no filters). */
export interface QueryBody {
  metrics: ExplorerMetric[];
  dimensions: ExplorerDimension[];
  from: string;
  to: string;
}

export const QUERY_URL = "/api/explorer/query";
/**
 * The local API write guard accepts loopback origins only. Browsers set Origin themselves on the
 * same-origin request; non-browser callers (and dev proxies that strip it) get this explicit one.
 */
export const LOOPBACK_ORIGIN = "http://localhost";

const SHAPES: Record<"models" | "agents" | "heat", Pick<QueryBody, "metrics" | "dimensions">> = {
  models: { metrics: ["computedCost", "reportedCost", "total"], dimensions: ["model"] },
  agents: { metrics: ["total", "sessions"], dimensions: ["day", "agent"] },
  heat: { metrics: ["total"], dimensions: ["day", "hourOfDay"] },
};

function bentoQuery(target: keyof typeof SHAPES, period: Period): QueryBody {
  const shape = SHAPES[target];
  // Both caps of the explorer hold by construction: one or two dimensions, one to three metrics.
  return {
    metrics: [...shape.metrics],
    dimensions: [...shape.dimensions],
    from: period.from,
    to: period.to,
  };
}

export function modelsQuery(period: Period): QueryBody {
  return bentoQuery("models", period);
}

export function agentsQuery(period: Period): QueryBody {
  return bentoQuery("agents", period);
}

/** Last 28 days ending at the period end; an unparsable end keeps the period it was given. */
export function heatmapPeriod(period: Period): Period {
  const to = Date.parse(period.to);
  if (!Number.isFinite(to)) return { from: period.from, to: period.to };
  return { from: new Date(to - HEATMAP_DAYS * DAY_MS).toISOString(), to: period.to };
}

export function heatQuery(period: Period): QueryBody {
  return bentoQuery("heat", heatmapPeriod(period));
}

export function queryInit(body: QueryBody): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json", origin: LOOPBACK_ORIGIN },
    body: JSON.stringify(body),
  };
}

/** Minimal wire-shape guard for fetch validation; every field the adapters read is checked. */
export function isExplorerResult(value: unknown): value is ExplorerResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as ExplorerResult;
  return (
    Array.isArray(result.columns) &&
    Array.isArray(result.rows) &&
    result.rows.every((row) => typeof row === "object" && row !== null) &&
    typeof result.overlapping === "boolean" &&
    typeof result.truncated === "boolean"
  );
}

/** POST the aggregate query and validate its shape; every failure is a rejected promise. */
export async function explorerQuery(
  body: QueryBody,
  signal?: AbortSignal,
): Promise<ExplorerResult> {
  const response = await fetch(QUERY_URL, { ...queryInit(body), ...(signal ? { signal } : {}) });
  if (!response.ok) throw new Error("explorer query failed");
  const data: unknown = await response.json();
  if (!isExplorerResult(data)) throw new Error("bad explorer shape");
  return data;
}

function number(row: Row, field: string): number | null {
  const value = row[field];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export interface TopModel {
  model: string | null;
  /** Null when no usage turn of this group was priced: never coerced to zero. */
  computedCost: number | null;
  reportedCost: number | null;
  total: number;
  known: number;
  unknown: number;
}

/**
 * Rows ranked by computed cost. Groups the catalogue could not price stay last (ordered by
 * tokens) and keep a null cost, so the ranking never claims they are free.
 */
export function topModels(rows: Row[]): TopModel[] {
  return rows
    .map((row) => ({
      model: typeof row.model === "string" && row.model !== "" ? row.model : null,
      computedCost: number(row, "computedCost"),
      reportedCost: number(row, "reportedCost"),
      total: number(row, "total") ?? 0,
      known: number(row, "computedCostKnown") ?? 0,
      unknown: number(row, "computedCostUnknown") ?? 0,
    }))
    .sort((a, b) => {
      if (a.computedCost !== null && b.computedCost !== null)
        return b.computedCost - a.computedCost;
      if (a.computedCost !== null) return -1;
      if (b.computedCost !== null) return 1;
      return b.total - a.total;
    });
}

/** Priced and unpriced usage turns of the whole response, for the Summary coverage wording. */
export function modelsCoverage(rows: Row[]): { known: number; total: number } {
  return rows.reduce<{ known: number; total: number }>(
    (sum, row) => {
      const known = number(row, "computedCostKnown") ?? 0;
      const unknown = number(row, "computedCostUnknown") ?? 0;
      return { known: sum.known + known, total: sum.total + known + unknown };
    },
    { known: 0, total: 0 },
  );
}

export function modelsTable(models: TopModel[], nullLabel: string): Row[] {
  const rows: Row[] = models.map(({ model, computedCost }) => ({ model, computedCost }));
  return prepareData("bar", ["model"], "computedCost", rows, nullLabel).table;
}

export function agentsTable(rows: Row[], nullLabel: string): Row[] {
  return prepareData("barGrouped", ["day", "agent"], "sessions", rows, nullLabel).table;
}

export function heatTable(rows: Row[], nullLabel: string): Row[] {
  return prepareData("heatmap", ["day", "hourOfDay"], "total", rows, nullLabel).table;
}

/** Sessions the response grouped without an agent: named honestly instead of hidden. */
export function unassignedSessions(rows: Row[]): number {
  return rows.reduce((sum, row) => {
    if (row.agent !== null && row.agent !== undefined) return sum;
    return sum + (number(row, "sessions") ?? 0);
  }, 0);
}

type Json = Record<string, unknown>;

/** Bento specs plot one metric each: nothing is folded, so these labels are never read. */
const NO_FOLD = { key: "", value: "" };

function withTooltip(spec: Json, tooltip: Json[]): Json {
  const clone = structuredClone(spec);
  const encoding = clone.encoding as Json;
  encoding.tooltip = tooltip;
  return clone;
}

/**
 * Bar ranking by computed cost. The spec is the explorer's own bar spec (S4: no reinvented
 * specs), localized, with a tooltip whose titles are translated.
 */
export function modelsSpec(labels: { model: string; cost: string }): Json {
  const spec = buildChartSpec({ chart: "bar", dimensions: ["model"], metrics: ["computedCost"] });
  const localized = localizeSpec(spec, { model: labels.model, computedCost: labels.cost }, NO_FOLD);
  return withTooltip(localized, [
    { field: "model", type: "nominal", title: labels.model },
    { field: "computedCost", type: "quantitative", title: labels.cost, format: "$,.2f" },
  ]);
}

/** Grouped bars: one bar per agent within each day, as in the artboard. */
export function agentsSpec(labels: { day: string; agent: string; sessions: string }): Json {
  const spec = buildChartSpec({
    chart: "barGrouped",
    dimensions: ["day", "agent"],
    metrics: ["sessions"],
  });
  const localized = localizeSpec(
    spec,
    { day: labels.day, agent: labels.agent, sessions: labels.sessions },
    NO_FOLD,
  );
  return withTooltip(localized, [
    { field: "day", type: "temporal", title: labels.day },
    { field: "agent", type: "nominal", title: labels.agent },
    { field: "sessions", type: "quantitative", title: labels.sessions },
  ]);
}

/** Day × hour matrix: the explorer heatmap spec over the last four weeks. */
export function heatSpec(labels: { day: string; hour: string; total: string }): Json {
  const spec = buildChartSpec({
    chart: "heatmap",
    dimensions: ["day", "hourOfDay"],
    metrics: ["total"],
  });
  const localized = localizeSpec(
    spec,
    { day: labels.day, hourOfDay: labels.hour, total: labels.total },
    NO_FOLD,
  );
  return withTooltip(localized, [
    { field: "day", type: "temporal", title: labels.day },
    { field: "hourOfDay", type: "ordinal", title: labels.hour },
    { field: "total", type: "quantitative", title: labels.total, format: "~s" },
  ]);
}
