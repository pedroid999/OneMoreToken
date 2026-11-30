import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { BurnRate } from "../../../cli/src/summary/contract";
import { Panel } from "../components/Panel";
import { Chart } from "../explorer/Chart";
import { formatTokensM } from "../i18n/format";
import type { Language } from "../i18n/i18n";
import { type BurnRateDelta, burnRateSpec } from "./burn-rate";
import type { BurnRatePair } from "./use-burn-rate";

interface BurnRateCardProps {
  /** Both series from useBurnRatePair, owned by the view so the insight strip shares them. */
  rate: BurnRatePair;
  /** burnRateDelta(rate.current, rate.prior), computed once by the view. */
  delta: BurnRateDelta;
  language: Language;
}

const perHour = (rate: BurnRate | undefined): number | null => {
  if (!rate) return null;
  const active = rate.buckets.filter((bucket) => bucket.usageTurns > 0 && bucket.tokens > 0);
  if (active.length === 0) return null;
  const tokens = active.reduce((sum, bucket) => sum + bucket.tokens, 0);
  return (tokens / active.length) * (3600_000 / rate.bucketMs);
};

/** Burn-rate hero card: the current series against the prior period as a dashed baseline (T3, S6). */
export function BurnRateCard({ rate, delta, language }: BurnRateCardProps) {
  const { t } = useTranslation();
  const current = rate.current;
  const prior = rate.prior;
  const ratesPerHour = perHour(current);
  const spec = useMemo(
    () => burnRateSpec({ current: t("bento.burn.current"), prior: t("bento.burn.prior") }),
    [t],
  );
  const datasets = useMemo(
    () => ({
      burn: [
        ...(current?.buckets ?? []).map((bucket) => ({
          ...bucket,
          series: t("bento.burn.current"),
        })),
        ...(prior?.buckets ?? []).map((bucket) => ({
          ...bucket,
          series: t("bento.burn.prior"),
        })),
      ],
    }),
    [current, prior, t],
  );
  return (
    <Panel
      title={t("bento.burn.title")}
      status={rate.failed ? "error" : !current ? "loading" : "ready"}
      error={{ message: t("summary.error"), onRetry: rate.retry }}
    >
      {current ? (
        <>
          <p className="summary__total">
            {ratesPerHour === null
              ? t("bento.burn.idle")
              : t("bento.burn.perHour", {
                  tokens: formatTokensM(ratesPerHour, language).trim(),
                })}
          </p>
          {delta.pct !== null ? (
            <p className={delta.pct >= 0 ? "bento__delta bento__delta--up" : "bento__delta"}>
              {t(delta.pct >= 0 ? "bento.delta.faster" : "bento.delta.slower", {
                count: Math.abs(delta.pct),
                formatted: `${Math.abs(delta.pct)}%`,
              })}
              <span className="summary__muted"> {t("bento.delta.vsPrior")}</span>
            </p>
          ) : delta.reason === "noPriorData" || rate.priorFailed ? (
            <p className="summary__muted bento__delta">{t("bento.delta.noPrior")}</p>
          ) : null}
          <div className="bento__chart">
            <Chart
              spec={spec}
              datasets={datasets}
              label={t("bento.burn.chartLabel")}
              language={language}
            />
          </div>
        </>
      ) : null}
    </Panel>
  );
}
