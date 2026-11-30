// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExplorerResult, Row } from "../src/explorer/state";
import en from "../src/i18n/en.json";
import { createI18n } from "../src/i18n/i18n";
import { PreferencesProvider } from "../src/prefs/usePreferences";
import { BentoAgentsCard } from "../src/summary/BentoAgentsCard";
import { BentoHeatmapCard } from "../src/summary/BentoHeatmapCard";
import { BentoModelsCard } from "../src/summary/BentoModelsCard";
import { fakeColorScheme, memoryStorage } from "./helpers";

const from = "2026-01-01T00:00:00.000Z";
const to = "2026-01-08T00:00:00.000Z";
const DAY = 86_400_000;

const result = (rows: Row[]): ExplorerResult => ({
  columns: [],
  rows,
  overlapping: false,
  truncated: false,
});
const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Records every query body so each card proves exactly what it posts (S6). */
const posts: Array<Record<string, unknown>> = [];
let explorerBody: () => Response | Promise<Response> = () => respond(result([]));
const fetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url !== "/api/explorer/query") throw new Error(`unexpected ${url}`);
  posts.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
  return explorerBody();
};

beforeEach(() => {
  posts.length = 0;
  explorerBody = () => respond(result([]));
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function view(ui: ReactElement) {
  const i18n = await createI18n({ storage: memoryStorage(), browserLanguages: ["en"] });
  const scheme = fakeColorScheme(false);
  return {
    i18n,
    ...render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider
          env={{
            storage: memoryStorage(),
            root: document.documentElement,
            matchMedia: scheme.matchMedia,
          }}
        >
          {ui}
        </PreferencesProvider>
      </I18nextProvider>,
    ),
  };
}

const modelsCard = () => screen.findByRole("region", { name: en.bento.models.title });
const agentsCard = () => screen.findByRole("region", { name: en.bento.agents.title });
const heatCard = () => screen.findByRole("region", { name: en.bento.heat.title });

/** Two models: one priced with the current catalogue, one with no computed cost at all. */
const models = () =>
  result([
    {
      model: "claude-opus-4-1",
      computedCost: 12.5,
      reportedCost: null,
      total: 1_500_000,
      computedCostKnown: 2,
      computedCostUnknown: 0,
    },
    {
      model: "glm-4.7",
      computedCost: null,
      reportedCost: null,
      total: 500_000,
      computedCostKnown: 0,
      computedCostUnknown: 1,
    },
  ]);

describe("Bento top models card (T5, S4/S6/S8/S9)", () => {
  it("posts the models query once and shows loading, then the ranked chart", async () => {
    let resolve!: (response: Response) => void;
    explorerBody = () =>
      new Promise<Response>((done) => {
        resolve = done;
      });
    await view(<BentoModelsCard from={from} to={to} language="en" />);
    const card = await modelsCard();
    expect(within(card).getByRole("status").textContent).toContain(en.common.loading);
    expect(posts).toEqual([
      { metrics: ["computedCost", "reportedCost", "total"], dimensions: ["model"], from, to },
    ]);
    await act(async () => {
      resolve(respond(models()));
    });
    const chart = await within(card).findByRole("img", { name: en.bento.models.chartLabel });
    await waitFor(() => expect(chart.querySelector("svg")).not.toBeNull(), { timeout: 5000 });
    expect(posts).toHaveLength(1);
  });

  it("notes unpriced models and the coverage of known costs instead of rendering them as $0", async () => {
    explorerBody = () => respond(models());
    await view(<BentoModelsCard from={from} to={to} language="en" />);
    const card = await modelsCard();
    expect(
      await within(card).findByText(
        en.summary.coverage.replace("{{known}}", "2").replace("{{total}}", "3"),
      ),
    ).toBeTruthy();
    expect(
      within(card).getByText(en.bento.models.unpriced_one.replace("{{formatted}}", "1")),
    ).toBeTruthy();
  });

  it("reports a safe failure with a retry", async () => {
    let calls = 0;
    explorerBody = () => {
      calls += 1;
      return calls === 1 ? new Response("PRIVATE", { status: 500 }) : respond(models());
    };
    await view(<BentoModelsCard from={from} to={to} language="en" />);
    const card = await modelsCard();
    const alert = await within(card).findByRole("alert");
    expect(alert.textContent).toContain(en.bento.models.error);
    expect(document.body.textContent).not.toContain("PRIVATE");
    (within(alert).getByRole("button", { name: en.common.retry }) as HTMLButtonElement).click();
    expect(
      await within(card).findByText(en.bento.models.unpriced_one.replace("{{formatted}}", "1")),
    ).toBeTruthy();
  });
});

describe("Bento sessions per day card (T6, S4/S6/S8/S9)", () => {
  const sessions = () =>
    result([
      { day: "2026-01-01", agent: "pi", sessions: 2, total: 1_000_000 },
      { day: "2026-01-02", agent: "claude-code", sessions: 1, total: 500_000 },
      { day: "2026-01-02", agent: null, sessions: 3, total: 250_000 },
    ]);

  it("posts the day-by-agent query once and renders a grouped bar chart", async () => {
    let resolve!: (response: Response) => void;
    explorerBody = () =>
      new Promise<Response>((done) => {
        resolve = done;
      });
    await view(<BentoAgentsCard from={from} to={to} language="en" />);
    const card = await agentsCard();
    expect(within(card).getByRole("status").textContent).toContain(en.common.loading);
    expect(posts).toEqual([
      { metrics: ["total", "sessions"], dimensions: ["day", "agent"], from, to },
    ]);
    await act(async () => {
      resolve(respond(sessions()));
    });
    const chart = await within(card).findByRole("img", { name: en.bento.agents.chartLabel });
    await waitFor(() => expect(chart.querySelector("svg")).not.toBeNull(), { timeout: 5000 });
  });

  it("says how many sessions have no recorded agent", async () => {
    explorerBody = () => respond(sessions());
    await view(<BentoAgentsCard from={from} to={to} language="en" />);
    const card = await agentsCard();
    expect(
      await within(card).findByText(en.bento.agents.unnamed_other.replace("{{formatted}}", "3")),
    ).toBeTruthy();
  });

  it("keeps an empty period honest", async () => {
    explorerBody = () => respond(result([]));
    await view(<BentoAgentsCard from={from} to={to} language="en" />);
    const card = await agentsCard();
    expect(await within(card).findByText(en.bento.agents.empty)).toBeTruthy();
    expect(within(card).queryByRole("img")).toBeNull();
  });
});

describe("Bento activity heatmap card (T6, S4/S6/S8/S9)", () => {
  const heat = () =>
    result([
      { day: "2026-01-01", hourOfDay: 9, total: 12_000 },
      { day: "2026-01-03", hourOfDay: 23, total: 300 },
    ]);

  it("asks for the last 28 days and renders the day × hour heatmap", async () => {
    let resolve!: (response: Response) => void;
    explorerBody = () =>
      new Promise<Response>((done) => {
        resolve = done;
      });
    await view(<BentoHeatmapCard from={from} to={to} language="en" />);
    const card = await heatCard();
    expect(within(card).getByRole("status").textContent).toContain(en.common.loading);
    expect(posts).toEqual([
      {
        metrics: ["total"],
        dimensions: ["day", "hourOfDay"],
        from: new Date(Date.parse(to) - 28 * DAY).toISOString(),
        to,
      },
    ]);
    await act(async () => {
      resolve(respond(heat()));
    });
    const chart = await within(card).findByRole("img", { name: en.bento.heat.chartLabel });
    await waitFor(() => expect(chart.querySelector("svg")).not.toBeNull(), { timeout: 5000 });
  });

  it("states the covered range so the 28 days are never mistaken for the period", async () => {
    explorerBody = () => respond(heat());
    await view(<BentoHeatmapCard from={from} to={to} language="en" />);
    const card = await heatCard();
    const date = new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(to));
    expect(
      await within(card).findByText(en.bento.heat.range.replace("{{date}}", date)),
    ).toBeTruthy();
  });

  it("labels a null hour group with the explorer null label, never hardcoded text", async () => {
    explorerBody = () => respond(result([{ day: "2026-01-01", hourOfDay: null, total: 300 }]));
    await view(<BentoHeatmapCard from={from} to={to} language="en" />);
    const card = await heatCard();
    const chart = await within(card).findByRole("img", { name: en.bento.heat.chartLabel });
    await waitFor(() => expect(chart.textContent).toContain(en.explorer.noValue), {
      timeout: 5000,
    });
  });
});
