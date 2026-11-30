import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Estimated } from "../components/Estimated";
import { formatPercent } from "../i18n/format";
import type { Language } from "../i18n/i18n";
import type { QuotaSubscriptionReport, QuotaWindowKindReport } from "./contract";
import { PaceText } from "./SubscriptionQuota";
import { quotaTimeFormat, usageLevel, windowKey } from "./state";

/**
 * One current window of a subscription: estimated %, token-only compound bar, reset instant and
 * pace. Unknown limits stay unknown instead of becoming a made-up percentage (spec §5.3).
 */
function RunwayWindow({ report, language }: { report: QuotaWindowKindReport; language: Language }) {
  const { t } = useTranslation();
  const labelId = useId();
  const current = report.current;
  const pct = current?.estimatedPct ?? null;
  return (
    <div className="quota__gauge" data-level={usageLevel(pct)}>
      <p className="quota__gauge-title" id={labelId}>
        {t(`quota.window.${windowKey(report.kind)}`)}
      </p>
      {current ? (
        <>
          {pct === null ? null : (
            <meter
              className="quota__meter"
              aria-labelledby={labelId}
              min={0}
              max={100}
              low={70}
              high={99.99}
              optimum={0}
              value={Math.min(pct, 100)}
            />
          )}
          <p className="quota__figure">
            {pct === null ? (
              <span className="quota__muted">{t("bento.quota.unknown")}</span>
            ) : (
              <Estimated>{formatPercent(pct / 100, language)}</Estimated>
            )}
          </p>
          {report.resetsAt ? (
            <p className="quota__muted">
              {t("burnRate.gauge.resets", {
                date: quotaTimeFormat(language).format(new Date(report.resetsAt)),
              })}
            </p>
          ) : null}
          <p className="quota__pace">
            <PaceText report={report} language={language} />
          </p>
        </>
      ) : (
        <p className="quota__muted">{t("burnRate.windows.noCurrent")}</p>
      )}
    </div>
  );
}

/** Quota windows of every subscription, as rendered inside the Summary bento card (T4, S6). */
export function QuotaStatus({
  subscriptions,
  language,
}: {
  subscriptions: readonly QuotaSubscriptionReport[];
  language: Language;
}) {
  return (
    <>
      {subscriptions.map((subscription) => (
        <div key={subscription.id} className="quota__status">
          <h3 className="quota__subtitle">{subscription.label}</h3>
          <div className="quota__gauges">
            {subscription.windows.map((report) => (
              <RunwayWindow key={report.kind} report={report} language={language} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
