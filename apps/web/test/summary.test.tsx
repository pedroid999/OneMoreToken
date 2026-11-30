// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BurnRate, Summary } from "../../cli/src/summary/contract";
import en from "../src/i18n/en.json";
import es from "../src/i18n/es.json";
import { createI18n } from "../src/i18n/i18n";
import { PreferencesProvider } from "../src/prefs/usePreferences";
import type { Quotas } from "../src/quotas/contract";
import { quotaTimeFormat } from "../src/quotas/state";
import { SummaryView } from "../src/views/SummaryView";
import { type DownloadSeam, fakeColorScheme, installDownloadSeam, memoryStorage } from "./helpers";

const from = "2026-01-01T00:00:00.000Z";
const to = "2026-01-08T00:00:00.000Z";
const empty = (): Summary => ({
  period: { from, to },
  sessions: 0,
  turns: 0,
  usageTurns: 0,
  tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  pricing: { basis: "historical", observedAt: null, staleUsageTurns: 0 },
  costs: {
    reported: { usd: null, known: 0, unknown: 0 },
    computed: { usd: null, known: 0, unknown: 0 },
  },
  days: [{ date: "2026-01-01", tokens: 0 }],
  issues: { warning: 0, error: 0, critical: 0 },
  quota: { status: "unavailable" },
});
const success = (): Summary => ({
  ...empty(),
  sessions: 2,
  turns: 3,
  usageTurns: 2,
  tokens: { input: 1000000, output: 100000, cacheRead: 300000, cacheWrite: 100000, total: 1500000 },
  costs: {
    reported: { usd: 0, known: 1, unknown: 1 },
    computed: { usd: 12, known: 1, unknown: 1 },
  },
  days: [{ date: "2026-01-01", tokens: 1500000 }],
});
/** Summary requests; the quota block's GET /api/quotas is routed apart (L8), so is GET /api/burn-rate. */
const fetcher = vi.fn<typeof fetch>();
/** An empty burn-rate series; tests that need buckets reassign burnBody and this restores it. */
const burnEmpty = () => respond({ period: { from: to, to }, bucketMs: 900_000, buckets: [] });
let burnBody: (url: string) => Response = burnEmpty;
let quotasBody: () => Response;
let quotaRequests: string[] = [];
let burnRequests: string[] = [];
let seam: DownloadSeam;
const router: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith("/api/quotas?")) {
    quotaRequests.push(url);
    return quotasBody();
  }
  if (url.startsWith("/api/burn-rate?")) {
    burnRequests.push(url);
    return burnBody(url);
  }
  // Bento analytics cards query the explorer; this suite only cares about the Summary request.
  if (url === "/api/explorer/query")
    return respond({ columns: [], rows: [], overlapping: false, truncated: false });
  return fetcher(input, init);
};
const quotaWindow = (pct: number | null, endsAt: string) => ({
  startsAt: "2026-01-07T20:00:00.000Z",
  endsAt,
  usedUsd: 3,
  usedTokens: 10,
  limitUsd: pct === null ? null : 12,
  limitTokens: null,
  estimatedPct: pct,
  overLimitUsd: 0,
  limitSource: pct === null ? ("unknown" as const) : ("plan" as const),
  estimated: true as const,
});
const quotaKind = (
  kind: "five_hours" | "weekly",
  current: ReturnType<typeof quotaWindow> | null,
  projection: Quotas["subscriptions"][number]["windows"][number]["projection"] = null,
) => ({
  kind,
  unit: "usd" as const,
  limitSource: "plan" as const,
  limitUsd: 12,
  limitTokens: null,
  windows: current ? [current] : [],
  current,
  resetsAt: current?.endsAt ?? null,
  projection,
  overLimitUsd: 0,
  calibration: { readings: [], meanAbsoluteDeviationPct: null },
});
const quotas = (patch: Partial<Quotas> = {}): Quotas => ({
  config: { status: "ok" },
  calibrations: { status: "ok" },
  subscriptions: [
    {
      id: "opencode-go",
      planId: "opencode-go",
      label: "OpenCode Go",
      provider: "opencode",
      startedAt: null,
      endedAt: null,
      monthlyPriceUsd: null,
      windows: [
        quotaKind("five_hours", quotaWindow(42.5, "2026-01-08T01:00:00.000Z"), {
          projectedLimitAt: null,
          reached: false,
          estimated: true,
        }),
        quotaKind("weekly", null),
      ],
      extractedValue: { apiEquivalentUsd: 1, unpricedTurns: 0, paidUsd: null, ratio: null },
    },
  ],
  ...patch,
});
beforeEach(() => {
  window.history.replaceState(null, "", `/?agent=pi&from=${from}&to=${to}`);
  vi.stubGlobal("fetch", router);
  fetcher.mockReset();
  quotasBody = () => respond(quotas());
  burnBody = burnEmpty;
  quotaRequests = [];
  burnRequests = [];
  seam = installDownloadSeam();
});
afterEach(() => {
  cleanup();
  seam.restore();
  vi.unstubAllGlobals();
});
async function view() {
  const i18n = await createI18n({ storage: memoryStorage(), browserLanguages: ["en"] });
  const scheme = fakeColorScheme(false);
  render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider
        env={{
          storage: memoryStorage(),
          root: document.documentElement,
          matchMedia: scheme.matchMedia,
        }}
      >
        <SummaryView />
      </PreferencesProvider>
    </I18nextProvider>,
  );
  return i18n;
}
function respond(body: unknown = empty()) {
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}

describe("Summary", () => {
  it("burn rate card never invents a comparison without prior-period usage", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    const priorUrl = new Date(Date.parse(from) - (Date.parse(to) - Date.parse(from))).toISOString();
    const rate = (tokens: number): BurnRate => ({
      period: { from, to },
      bucketMs: 900_000,
      buckets: [{ ts: from, tokens, usageTurns: tokens > 0 ? 1 : 0 }],
    });
    burnBody = (url) =>
      respond(url.includes(encodeURIComponent(priorUrl)) ? rate(0) : rate(4_000_000));
    await view();
    const card = await screen.findByRole("region", { name: en.bento.burn.title });
    await within(card).findByText(/tok\/h mean burn/, { exact: false });
    expect(within(card).getByText(en.bento.delta.noPrior)).toBeTruthy();
  });

  it("loads without ingesting, then retains first-ingest guidance and honest quota state", async () => {
    let resolve!: (response: Response) => void;
    fetcher.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    await view();
    const activity = screen.getByRole("region", { name: en.summary.activity });
    expect(within(activity).getByRole("status").textContent).toContain(en.common.loading);
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `/api/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    );
    await act(async () => {
      resolve(respond());
    });
    expect(screen.getByText(en.summary.empty.title)).toBeTruthy();
    expect(screen.getByText("pnpm omt ingest").tagName).toBe("CODE");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("lays activity, costs and trend panels out in the bento grid", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    await view();
    await screen.findByText("2 sessions");
    const grid = document.querySelector(".bento");
    expect(grid).toBeTruthy();
    const cells = grid ? Array.from(grid.children) : [];
    expect(cells.map((cell) => cell.className)).toEqual([
      "bento__span-5 bento__r2",
      "bento__span-4 bento__r2",
      "bento__span-4 bento__r2",
      "bento__span-4 bento__r2",
      "bento__span-4 bento__r2",
      "bento__span-4 bento__r2",
      "bento__span-3 bento__r2",
      "bento__span-12 bento__r2",
    ]);
    // Costs, models, agents and trend keep their cells; the heatmap closes the grid.
    expect(screen.getByRole("region", { name: en.summary.costs }).closest(".bento")).toBe(grid);
    expect(screen.getByRole("region", { name: en.bento.models.title }).closest(".bento")).toBe(
      grid,
    );
    expect(screen.getByRole("region", { name: en.bento.agents.title }).closest(".bento")).toBe(
      grid,
    );
    expect(screen.getByRole("region", { name: en.bento.heat.title }).closest(".bento")).toBe(grid);
    expect(screen.getByRole("region", { name: en.summary.activity }).closest(".bento")).toBe(grid);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("renders split tokens, distinct USD costs, coverage and UTC trend; hot locale switch retains metrics and range", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    const i18n = await view();
    await screen.findByText("2 sessions");
    expect(screen.getAllByText("1.5 M").length).toBeGreaterThan(0);
    expect(screen.getByText("2 sessions")).toBeTruthy();
    expect(screen.getByText("3 turns")).toBeTruthy();
    expect(
      within(screen.getByRole("region", { name: en.summary.costs })).getByText("$0.00"),
    ).toBeTruthy();
    expect(screen.getByText("$12.00")).toBeTruthy();
    expect(screen.getAllByText("1 of 2 usage turns; remaining cost unknown")).toHaveLength(2);
    expect(screen.getByText(en.summary.missingPricing)).toBeTruthy();
    expect(screen.getByRole("table", { name: en.summary.trend })).toBeTruthy();
    const search = window.location.search;
    await act(async () => {
      await i18n.changeLanguage("es");
    });
    expect(screen.getAllByText("1,5 M").length).toBeGreaterThan(0);
    expect(screen.getByText(es.bento.quota.title)).toBeTruthy();
    expect(window.location.search).toBe(search);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("labels past usage as a reference-date API estimate, distinct from reported zero, in both locales", async () => {
    fetcher.mockImplementation(async () =>
      respond({
        ...success(),
        pricing: { basis: "current-reference", observedAt: "2026-10-21", staleUsageTurns: 1 },
      }),
    );
    const i18n = await view();
    await screen.findByText("2 sessions");
    const search = window.location.search;
    for (const language of ["en", "es", "en"] as const) {
      await act(async () => {
        await i18n.changeLanguage(language);
      });
      const catalog = language === "en" ? en : es;
      const locale = language === "en" ? "en-US" : "es-ES";
      const costs = screen.getByRole("region", { name: catalog.summary.costs });
      expect(within(costs).getByText(catalog.summary.estimatedApiEquivalent).tagName).toBe("DT");
      expect(within(costs).getByText(catalog.summary.reported).tagName).toBe("DT");
      expect(within(costs).queryByText(catalog.summary.computed)).toBeNull();
      for (const amount of [0, 12]) {
        const expected = new Intl.NumberFormat(locale, {
          style: "currency",
          currency: "USD",
        }).format(amount);
        expect(within(costs).getByText(expected.replace(/\s+/g, " "))).toBeTruthy();
      }
      expect(
        within(costs).getByText(
          i18n.t("summary.referenceDate", {
            date: new Intl.DateTimeFormat(locale, {
              dateStyle: "medium",
              timeZone: "UTC",
            }).format(new Date("2026-10-21T00:00:00Z")),
          }),
        ),
      ).toBeTruthy();
      expect(within(costs).getByText(catalog.summary.referenceNote)).toBeTruthy();
      expect(within(costs).getByText(catalog.summary.referenceAssumptions)).toBeTruthy();
      expect(
        within(costs).getByText(i18n.t("summary.stalePricing", { count: 1, formatted: "1" })),
      ).toBeTruthy();
      expect(within(costs).getByText("pnpm omt ingest").tagName).toBe("CODE");
      expect(within(costs).getByText(catalog.summary.missingPricing)).toBeTruthy();
      expect(window.location.search).toBe(search);
    }
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("retains the historical computed label without current-reference assumptions", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    await view();
    await screen.findByText("2 sessions");
    expect(screen.getByText(en.summary.computed)).toBeTruthy();
    expect(screen.queryByText(en.summary.estimatedApiEquivalent)).toBeNull();
    expect(screen.queryByText(en.summary.referenceNote)).toBeNull();
  });

  it("uses safe catalog errors, retry, and labels unknown costs rather than zero", async () => {
    fetcher.mockResolvedValueOnce(new Response("PRIVATE_ERROR", { status: 500 }));
    fetcher.mockResolvedValueOnce(
      respond({
        ...success(),
        costs: {
          reported: { usd: null, known: 0, unknown: 2 },
          computed: { usd: null, known: 0, unknown: 2 },
        },
      }),
    );
    await view();
    expect((await screen.findByRole("alert")).textContent).toContain(en.summary.error);
    expect(document.body.textContent).not.toContain("PRIVATE_ERROR");
    fireEvent.click(screen.getByRole("button", { name: en.common.retry }));
    await screen.findByText("2 sessions");
    expect(screen.getAllByText(en.summary.unknown)).toHaveLength(2);
    expect(screen.queryByText("$0.00")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("syncs selectable ranges to URL, preserves other parameters, and refreshes on back/forward", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    await view();
    await screen.findByText("2 sessions");
    const initial = window.location.href;
    fireEvent.click(screen.getByRole("radio", { name: en.summary.last30Days }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const selected = window.location.href;
    const params = new URLSearchParams(window.location.search);
    expect(params.get("agent")).toBe("pi");
    expect(Date.parse(params.get("to") ?? "") - Date.parse(params.get("from") ?? "")).toBe(
      30 * 86400000,
    );
    act(() => {
      window.history.replaceState(null, "", initial);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(
      screen.getByRole("radio", { name: en.summary.last7Days }).getAttribute("aria-checked"),
    ).toBe("true");
    act(() => {
      window.history.replaceState(null, "", selected);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
    expect(
      screen.getByRole("radio", { name: en.summary.last30Days }).getAttribute("aria-checked"),
    ).toBe("true");
  });
});

describe('Summary quota runway (S9: "estado de cuotas")', () => {
  const quotaRegion = () => screen.findByRole("region", { name: en.bento.quota.title });

  it("requests the period's quotas once and shows each current window as estimated", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    const i18n = await view();
    const region = await quotaRegion();
    await within(region).findByText("OpenCode Go");
    expect(quotaRequests).toEqual([
      `/api/quotas?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ]);
    const figure = within(region).getByText("42.5%");
    expect(figure.closest('[data-estimated="true"]')?.textContent).toContain(en.quota.estimated);
    expect(
      within(region).getByText(
        `Resets ${quotaTimeFormat("en").format(new Date("2026-01-08T01:00:00.000Z"))}`,
        { exact: false },
      ),
    ).toBeTruthy();
    expect(within(region).getByText(en.burnRate.pace.notBeforeReset)).toBeTruthy();
    expect(within(region).getByText(en.burnRate.windows.noCurrent)).toBeTruthy();
    const link = within(region).getByRole("link", { name: en.bento.quota.open });
    expect(link.getAttribute("href")).toContain("/burn-rate");
    await act(async () => {
      await i18n.changeLanguage("es");
    });
    expect(within(region).getByText("42,5 %")).toBeTruthy();
    expect(quotaRequests).toHaveLength(1);
  });

  it("explains a missing config and points to Burn rate", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    quotasBody = () => respond(quotas({ config: { status: "missing" }, subscriptions: [] }));
    await view();
    const region = await quotaRegion();
    expect(await within(region).findByText(en.bento.quota.missing)).toBeTruthy();
    expect(within(region).getByRole("link", { name: en.bento.quota.open })).toBeTruthy();
  });

  it("flags an invalid config and a failed request without hiding the summary", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    quotasBody = () => respond(quotas({ config: { status: "invalid" }, subscriptions: [] }));
    await view();
    const region = await quotaRegion();
    expect(await within(region).findByText(en.bento.quota.invalid)).toBeTruthy();
    cleanup();
    quotasBody = () => new Response("PRIVATE", { status: 500 });
    await view();
    const failed = await quotaRegion();
    expect((await within(failed).findByRole("alert")).textContent).toContain(en.bento.quota.error);
    expect(document.body.textContent).not.toContain("PRIVATE");
    expect(await screen.findByText("2 sessions")).toBeTruthy();
  });
});

describe("Summary exports (S7, Phase 4 L30)", () => {
  it("downloads the daily tokens table as CSV with raw counts", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    await view();
    await screen.findByText("2 sessions");
    fireEvent.click(
      screen.getByRole("button", {
        name: en.export.csvAria.replace("{{name}}", en.summary.trend),
      }),
    );
    await waitFor(() => expect(seam.downloads).toHaveLength(1));
    expect(seam.downloads[0]?.name).toBe("summary-tokens-per-day-2026-01-01-2026-01-08.csv");
    expect(await seam.text(seam.downloads[0])).toBe(
      `${[en.summary.dayUtc, en.summary.totalTokens].join(",")}\r\n2026-01-01,1500000\r\n`,
    );
  });
});

/** The default subscription with one five-hour window carrying an unreached projection. */
const projectionBody = (projectedLimitAt: string): Quotas => {
  const base = quotas();
  return {
    ...base,
    subscriptions: base.subscriptions.map((subscription) => ({
      ...subscription,
      windows: subscription.windows.map((window) =>
        window.kind === "five_hours"
          ? {
              ...window,
              projection: { projectedLimitAt, reached: false as const, estimated: true as const },
            }
          : window,
      ),
    })),
  };
};

describe("Summary > insight strip (T7, S7/S8)", () => {
  const rate = (tokens: number): BurnRate => ({
    period: { from, to },
    bucketMs: 900_000,
    buckets: [{ ts: from, tokens, usageTurns: tokens > 0 ? 1 : 0 }],
  });
  const priorUrl = new Date(Date.parse(from) - (Date.parse(to) - Date.parse(from))).toISOString();
  const strip = (title: string) => screen.findByRole("note", { name: title });

  it("reports a 15%+ faster pace from the same delta as the hero card, outside the grid", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    burnBody = (url) =>
      respond(url.includes(encodeURIComponent(priorUrl)) ? rate(2_000_000) : rate(4_000_000));
    const i18n = await view();
    const note = await strip(en.bento.insight.title);
    expect(
      await within(note).findByText(
        i18n.t("bento.insight.paceFaster", { count: 100, formatted: "100%" }),
      ),
    ).toBeTruthy();
    expect(within(note).queryByText(i18n.t("bento.insight.quiet"))).toBeNull();
    const hero = await screen.findByRole("region", { name: en.bento.burn.title });
    expect(
      within(hero).getByText(i18n.t("bento.delta.faster", { count: 100, formatted: "100%" })),
    ).toBeTruthy();
    expect(note.closest(".bento")).toBeNull();
    expect(note.previousElementSibling).toBe(document.querySelector(".bento"));
  });

  it("names the locale-formatted quota projection instant and no pace finding", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    const projectedLimitAt = "2026-01-08T01:00:00.000Z";
    quotasBody = () => respond(projectionBody(projectedLimitAt));
    const i18n = await view();
    const note = await strip(en.bento.insight.title);
    const expected = new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(projectedLimitAt));
    expect(
      await within(note).findByText(
        i18n.t("bento.insight.limitProjection", { formatted: expected }),
      ),
    ).toBeTruthy();
    expect(within(note).queryByText(/burn pace/i)).toBeNull();
  });

  it("falls back to the quiet state and invents no figure when no data answers", async () => {
    fetcher.mockImplementation(async () => respond(empty()));
    quotasBody = () => new Response("PRIVATE", { status: 500 });
    const i18n = await view();
    const note = await strip(en.bento.insight.title);
    expect(await within(note).findByText(i18n.t("bento.insight.quiet"))).toBeTruthy();
    expect(note.textContent).not.toContain("%");
    expect(document.body.textContent).not.toContain("PRIVATE");
  });

  it("names the strip from i18n and switches locale in place without refetching", async () => {
    fetcher.mockImplementation(async () => respond(success()));
    const i18n = await view();
    const note = await strip(en.bento.insight.title);
    await within(note).findByText(i18n.t("bento.insight.quiet"));
    expect(note.getAttribute("aria-label")).toBe(en.bento.insight.title);
    const summaryCalls = fetcher.mock.calls.length;
    const burnCalls = burnRequests.length;
    const quotaCalls = quotaRequests.length;
    expect(burnCalls).toBeGreaterThan(0);
    await act(async () => {
      await i18n.changeLanguage("es");
    });
    const spanish = await screen.findByRole("note", { name: es.bento.insight.title });
    expect(within(spanish).getByText(i18n.t("bento.insight.quiet"))).toBeTruthy();
    expect(spanish.getAttribute("aria-label")).toBe(es.bento.insight.title);
    expect(fetcher.mock.calls.length).toBe(summaryCalls);
    expect(burnRequests.length).toBe(burnCalls);
    expect(quotaRequests.length).toBe(quotaCalls);
  });
});
