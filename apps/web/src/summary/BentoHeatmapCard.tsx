import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import { Chart } from "../explorer/Chart";
import type { Language } from "../i18n/i18n";
import { heatmapPeriod, heatQuery, heatSpec, heatTable } from "./bento-data";
import { useExplorerQuery } from "./use-explorer-query";

interface BentoHeatmapCardProps {
  from: string;
  to: string;
  language: Language;
}

/**
 * Day × hour activity heatmap over the last four weeks (T6, S6). The card states the range it
 * covers, so its figures are never read as the selected Summary period.
 */
export function BentoHeatmapCard({ from, to, language }: BentoHeatmapCardProps) {
  const { t } = useTranslation();
  const query = useExplorerQuery(heatQuery({ from, to }));
  const data = query.data;
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const spec = useMemo(
    () =>
      heatSpec({
        day: t("explorer.dimension.day"),
        hour: t("explorer.dimension.hourOfDay"),
        total: t("explorer.metric.total"),
      }),
    [t],
  );
  const nullLabel = t("explorer.noValue");
  const datasets = useMemo(
    () => ({ table: data ? heatTable(rows, nullLabel) : [] }),
    [data, rows, nullLabel],
  );
  const range = useMemo(
    () =>
      new Intl.DateTimeFormat(language === "es" ? "es-ES" : "en-US", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(new Date(heatmapPeriod({ from, to }).to)),
    [from, to, language],
  );

  return (
    <Panel
      title={t("bento.heat.title")}
      status={query.failed ? "error" : !data ? "loading" : rows.length === 0 ? "empty" : "ready"}
      error={{ message: t("bento.heat.error"), onRetry: query.reload }}
      empty={<EmptyState title={t("bento.heat.empty")} />}
    >
      {data && rows.length > 0 ? (
        <>
          <p className="summary__muted">{t("bento.heat.range", { date: range })}</p>
          <div className="bento__chart bento__chart-tall">
            <Chart
              spec={spec}
              datasets={datasets}
              label={t("bento.heat.chartLabel")}
              language={language}
            />
          </div>
        </>
      ) : null}
    </Panel>
  );
}
