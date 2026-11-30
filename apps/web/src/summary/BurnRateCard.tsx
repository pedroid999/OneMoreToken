import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BurnRate } from "../../../cli/src/summary/contract";
import { Panel } from "../components/Panel";
import { Chart } from "../explorer/Chart";
import { formatTokensM } from "../i18n/format";
import type { Language } from "../i18n/i18n";
import { burnRateDelta, burnRateRequest, burnRateSpec, isBurnRate, priorPeriod } from "./burn-rate";

interface BurnRateCardProps {
  from: string;
  to: string;
  language: Language;
}

type Data = {
  request: string;
  attempt?: number;
  current?: BurnRate;
  prior?: BurnRate;
  priorFailed?: boolean;
  failed?: boolean;
};

const perHour = (rate: BurnRate | undefined): number | null => {
  if (!rate) return null;
  const active = rate.buckets.filter((bucket) => bucket.usageTurns > 0 && bucket.tokens > 0);
  if (active.length === 0) return null;
  const tokens = active.reduce((sum, bucket) => sum + bucket.tokens, 0);
  return (tokens / active.length) * (3600_000 / rate.bucketMs);
};

/** Burn-rate hero card: the current series against the prior period as a dashed baseline (T3, S6). */
export function BurnRateCard({ from, to, language }: BurnRateCardProps) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<Data>();
  useEffect(() => {
    const period = { from, to };
    const previous = priorPeriod(period);
    if (!previous) {
      setData({ request: burnRateRequest(period) });
      return;
    }
    const request = burnRateRequest(period);
    const controller = new AbortController();
    setData({ request, attempt });
    const finish = (patch: Partial<Data>) =>
      setData((state) =>
        controller.signal.aborted || state?.request !== request
          ? state
          : { ...state, request, ...patch },
      );
    void Promise.allSettled([
      fetch(request, { signal: controller.signal }),
      fetch(burnRateRequest(previous), { signal: controller.signal }),
    ]).then(async ([here, before]) => {
      const one = async (settled: PromiseSettledResult<Response>): Promise<unknown> => {
        if (settled.status === "rejected" || !settled.value.ok) throw new Error("unavailable");
        return settled.value.json();
      };
      void one(here)
        .then((value) => {
          if (!isBurnRate(value)) throw new Error("shape");
          finish({ current: value as BurnRate });
        })
        .catch(() => {
          if (!controller.signal.aborted) setData({ request, failed: true });
        });
      void one(before)
        .then((value) => {
          if (!isBurnRate(value)) throw new Error("prior shape");
          finish({ prior: value as BurnRate });
        })
        .catch(() => finish({ priorFailed: true }));
    });
    return () => controller.abort();
  }, [from, to, attempt]);
  const failed = data !== undefined && "failed" in data && data.failed === true;
  const current = data?.current;
  const ratesPerHour = perHour(current);
  const delta = burnRateDelta(current, data?.prior);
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
        ...(data?.prior?.buckets ?? []).map((bucket) => ({
          ...bucket,
          series: t("bento.burn.prior"),
        })),
      ],
    }),
    [current, data?.prior, t],
  );
  return (
    <Panel
      title={t("bento.burn.title")}
      status={failed ? "error" : !current ? "loading" : "ready"}
      error={{ message: t("summary.error"), onRetry: () => setAttempt((value) => value + 1) }}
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
          ) : delta.reason === "noPriorData" || data?.priorFailed ? (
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
