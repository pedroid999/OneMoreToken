// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BurnRate, Summary } from "../../cli/src/summary/contract";
import en from "../src/i18n/en.json";
import es from "../src/i18n/es.json";
import { createI18n } from "../src/i18n/i18n";
import { PreferencesProvider } from "../src/prefs/usePreferences";
import type { Quotas, QuotaWindowKindReport } from "../src/quotas/contract";
import { quotaTimeFormat } from "../src/quotas/state";
import { SummaryView } from "../src/views/SummaryView";
import { fakeColorScheme, memoryStorage } from "./helpers";

const from = "2026-01-01T00:00:00.000Z";
const to = "2026-01-08T00:00:00.000Z";
const QUOTAS = `/api/quotas?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

const summary = (): Summary => ({
  period: { from, to },
  sessions: 2,
  turns: 3,
  usageTurns: 2,
  tokens: { input: 1000000, output: 100000, cacheRead: 300000, cacheWrite: 100000, total: 1500000 },
  pricing: { basis: "historical", observedAt: null, staleUsageTurns: 0 },
  costs: {
    reported: { usd: 0, known: 1, unknown: 1 },
    computed: { usd: 12, known: 1, unknown: 1 },
  },
  days: [{ date: "2026-01-01", tokens: 1500000 }],
  issues: { warning: 0, error: 0, critical: 0 },
  quota: { status: "unavailable" },
});

const burn = (): BurnRate => ({ period: { from, to }, bucketMs: 900_000, buckets: [] });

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

const kind = (
  windowKind: QuotaWindowKindReport["kind"],
  current: ReturnType<typeof quotaWindow> | null,
): QuotaWindowKindReport => ({
  kind: windowKind,
  unit: "usd" as const,
  limitSource: current ? ("plan" as const) : ("unknown" as const),
  limitUsd: current && current.estimatedPct !== null ? 12 : null,
  limitTokens: null,
  windows: current ? [current] : [],
  current,
  resetsAt: current?.endsAt ?? null,
  projection: null,
  overLimitUsd: 0,
  calibration: { readings: [], meanAbsoluteDeviationPct: null },
});

/** 42.5 % known, a window whose limit is not calibrated (estimated % unknown) and no open window. */
const knownReset = "2026-01-08T01:00:00.000Z";
const quotas = (): Quotas => ({
  config: { status: "ok" },
  calibrations: { status: "ok" },
  subscriptions: [
    {
      id: "claude-pro",
      planId: "claude-pro",
      label: "Claude Pro",
      provider: "anthropic",
      startedAt: null,
      endedAt: null,
      monthlyPriceUsd: 20,
      windows: [
        kind("five_hours", quotaWindow(42.5, knownReset)),
        kind("weekly", quotaWindow(null, "2026-01-12T00:00:00.000Z")),
      ],
      extractedValue: { apiEquivalentUsd: 30, unpricedTurns: 0, paidUsd: null, ratio: null },
    },
    {
      id: "opencode-go",
      planId: "opencode-go",
      label: "OpenCode Go",
      provider: "opencode",
      startedAt: null,
      endedAt: null,
      monthlyPriceUsd: null,
      windows: [kind("monthly", null)],
      extractedValue: { apiEquivalentUsd: 0, unpricedTurns: 0, paidUsd: null, ratio: null },
    },
  ],
});

const respond = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

const fetcher = vi.fn<typeof fetch>();
let quotaRequests: string[] = [];
let quotasBody: () => Response = () => respond(quotas());

const router: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith("/api/quotas?")) {
    quotaRequests.push(url);
    return quotasBody();
  }
  if (url.startsWith("/api/burn-rate?")) return respond(burn());
  return fetcher(input, init);
};

beforeEach(() => {
  window.history.replaceState(null, "", `/?from=${from}&to=${to}`);
  vi.stubGlobal("fetch", router);
  quotaRequests = [];
  quotasBody = () => respond(quotas());
  fetcher.mockReset();
  fetcher.mockImplementation(async () => respond(summary()));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function view(language: "en" | "es" = "en") {
  const i18n = await createI18n({ storage: memoryStorage(), browserLanguages: [language] });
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

const card = () => screen.findByRole("region", { name: en.bento.quota.title });
const row = (scope: HTMLElement, windowKind: string) => {
  const heading = within(scope).getByText(windowKind);
  const gauge = heading.closest(".quota__gauge");
  expect(gauge, windowKind).not.toBeNull();
  return gauge as HTMLElement;
};

describe("Bento quota runway card (T4, S4/S6/S8/S9)", () => {
  it("is the only quota panel in the grid and reads the period's quotas once", async () => {
    await view();
    const region = await card();
    await within(region).findByText("Claude Pro");
    expect(screen.queryAllByRole("region", { name: en.bento.quota.title })).toHaveLength(1);
    expect(quotaRequests).toEqual([QUOTAS]);
    expect(region.closest(".bento")).toBe(document.querySelector(".bento"));
    expect(within(region).getByRole("link", { name: en.bento.quota.open })).toBeTruthy();
  });

  it("shows the current window's estimated percent marked as an estimate", async () => {
    await view();
    const region = await card();
    const percent = await within(region).findByText("42.5%");
    const marked = percent.closest('[data-estimated="true"]');
    expect(marked).not.toBeNull();
    expect(marked?.textContent).toContain(en.quota.estimated);
    // The compound bar is a token-only meter capped at the 100 % limit.
    const meter = within(row(region, en.quota.window.fiveHours)).getByRole("meter");
    expect(meter.getAttribute("value")).toBe("42.5");
    expect(meter.getAttribute("max")).toBe("100");
  });

  it("labels an unknown estimated percent honestly instead of inventing a figure or a delta", async () => {
    await view();
    const region = await card();
    await within(region).findByText("Claude Pro");
    const unknown = row(region, en.quota.window.weekly);
    expect(within(unknown).getByText(en.bento.quota.unknown)).toBeTruthy();
    expect(within(unknown).queryByRole("meter")).toBeNull();
    expect(unknown.textContent).not.toContain("%");
    expect(
      within(row(region, en.quota.window.monthly)).getByText(en.burnRate.windows.noCurrent),
    ).toBeTruthy();
    // No fabricated comparison: the card never renders a "vs prior" delta.
    expect(region.querySelector(".bento__delta")).toBeNull();
    expect(region.textContent).not.toContain(en.bento.delta.vsPrior);
  });

  it("formats the reset instant with the UI language in en and es", async () => {
    const i18n = await view();
    const region = await card();
    const instant = new Date(knownReset);
    const fiveHours = row(region, en.quota.window.fiveHours);
    expect(
      within(fiveHours).getByText(
        en.burnRate.gauge.resets.replace("{{date}}", quotaTimeFormat("en").format(instant)),
      ),
    ).toBeTruthy();

    await act(async () => {
      await i18n.changeLanguage("es");
    });
    const spanish = await screen.findByRole("region", { name: es.bento.quota.title });
    const spanishRow = row(spanish, es.quota.window.fiveHours);
    expect(
      within(spanishRow).getByText(
        es.burnRate.gauge.resets.replace("{{date}}", quotaTimeFormat("es").format(instant)),
      ),
    ).toBeTruthy();
    expect(within(spanishRow).getByText("42,5 %")).toBeTruthy();
    expect(within(spanishRow).queryByText(quotaTimeFormat("en").format(instant))).toBeNull();
    expect(quotaRequests).toHaveLength(1);
  });

  it("explains missing and invalid subscriptions without hiding the summary", async () => {
    quotasBody = () => respond({ ...quotas(), config: { status: "missing" }, subscriptions: [] });
    await view();
    const missing = await card();
    expect(await within(missing).findByText(en.bento.quota.missing)).toBeTruthy();

    cleanup();
    quotasBody = () => respond({ ...quotas(), config: { status: "invalid" }, subscriptions: [] });
    await view();
    const invalid = await card();
    expect(await within(invalid).findByText(en.bento.quota.invalid)).toBeTruthy();
    expect(await screen.findByText("2 sessions")).toBeTruthy();
  });

  it("shows a safe retry error when the quotas request fails", async () => {
    let calls = 0;
    quotasBody = () => {
      calls += 1;
      return calls === 1 ? new Response("PRIVATE", { status: 500 }) : respond(quotas());
    };
    await view();
    const region = await card();
    const alert = await within(region).findByRole("alert");
    expect(alert.textContent).toContain(en.bento.quota.error);
    expect(document.body.textContent).not.toContain("PRIVATE");
    (within(alert).getByRole("button", { name: en.common.retry }) as HTMLButtonElement).click();
    expect(await within(region).findByText("Claude Pro")).toBeTruthy();
  });
});
