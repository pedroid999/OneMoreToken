import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import { Chart } from "../explorer/Chart";
import { formatNumber } from "../i18n/format";
import type { Language } from "../i18n/i18n";
import { agentsQuery, agentsSpec, agentsTable, unassignedSessions } from "./bento-data";
import { useExplorerQuery } from "./use-explorer-query";

interface BentoAgentsCardProps {
  from: string;
  to: string;
  language: Language;
}

/** Sessions per day and agent (T6, S6): grouped bars straight from the explorer aggregate. */
export function BentoAgentsCard({ from, to, language }: BentoAgentsCardProps) {
  const { t } = useTranslation();
  const query = useExplorerQuery(agentsQuery({ from, to }));
  const data = query.data;
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const unassigned = useMemo(() => unassignedSessions(rows), [rows]);
  const spec = useMemo(
    () =>
      agentsSpec({
        day: t("explorer.dimension.day"),
        agent: t("explorer.dimension.agent"),
        sessions: t("explorer.metric.sessions"),
      }),
    [t],
  );
  const nullLabel = t("explorer.noValue");
  const datasets = useMemo(
    () => ({ table: data ? agentsTable(rows, nullLabel) : [] }),
    [data, rows, nullLabel],
  );

  return (
    <Panel
      title={t("bento.agents.title")}
      status={query.failed ? "error" : !data ? "loading" : rows.length === 0 ? "empty" : "ready"}
      error={{ message: t("bento.agents.error"), onRetry: query.reload }}
      empty={<EmptyState title={t("bento.agents.empty")} />}
    >
      {data && rows.length > 0 ? (
        <>
          <div className="bento__chart">
            <Chart
              spec={spec}
              datasets={datasets}
              label={t("bento.agents.chartLabel")}
              language={language}
            />
          </div>
          {unassigned > 0 ? (
            <p className="summary__muted">
              {t("bento.agents.unnamed", {
                count: unassigned,
                formatted: formatNumber(unassigned, language),
              })}
            </p>
          ) : null}
        </>
      ) : null}
    </Panel>
  );
}
