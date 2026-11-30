import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import { Chart } from "../explorer/Chart";
import { formatNumber } from "../i18n/format";
import type { Language } from "../i18n/i18n";
import { modelsCoverage, modelsQuery, modelsSpec, modelsTable, topModels } from "./bento-data";
import { useExplorerQuery } from "./use-explorer-query";

interface BentoModelsCardProps {
  from: string;
  to: string;
  language: Language;
}

/**
 * Top models ranked by computed cost (T5, S6). The bars come from POST /api/explorer/query; a
 * group the catalogue could not price draws no bar and is counted, never rendered as $0.
 */
export function BentoModelsCard({ from, to, language }: BentoModelsCardProps) {
  const { t } = useTranslation();
  const query = useExplorerQuery(modelsQuery({ from, to }));
  const data = query.data;
  const models = useMemo(() => (data ? topModels(data.rows) : []), [data]);
  const coverage = useMemo(() => (data ? modelsCoverage(data.rows) : null), [data]);
  const unpriced = models.filter((model) => model.computedCost === null).length;
  const spec = useMemo(
    () => modelsSpec({ model: t("explorer.dimension.model"), cost: t("summary.computed") }),
    [t],
  );
  const nullLabel = t("bento.models.unknownModel");
  const datasets = useMemo(
    () => ({ table: data ? modelsTable(models, nullLabel) : [] }),
    [data, models, nullLabel],
  );

  return (
    <Panel
      title={t("bento.models.title")}
      status={query.failed ? "error" : !data ? "loading" : models.length === 0 ? "empty" : "ready"}
      error={{ message: t("bento.models.error"), onRetry: query.reload }}
      empty={<EmptyState title={t("bento.models.empty")} />}
    >
      {data && models.length > 0 ? (
        <>
          <div className="bento__chart">
            <Chart
              spec={spec}
              datasets={datasets}
              label={t("bento.models.chartLabel")}
              language={language}
            />
          </div>
          {coverage ? (
            <p className="summary__muted">
              {t(
                coverage.known < coverage.total ? "summary.coverage" : "summary.completeCoverage",
                {
                  known: formatNumber(coverage.known, language),
                  total: formatNumber(coverage.total, language),
                },
              )}
            </p>
          ) : null}
          {unpriced > 0 ? (
            <p className="summary__muted">
              {t("bento.models.unpriced", {
                count: unpriced,
                formatted: formatNumber(unpriced, language),
              })}
            </p>
          ) : null}
        </>
      ) : null}
    </Panel>
  );
}
