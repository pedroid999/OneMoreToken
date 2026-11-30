import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Quotas } from "../quotas/contract";
import type { BurnRate, BurnRateDelta } from "./burn-rate";
import { insightFindings } from "./insight";

interface InsightCardProps {
  current?: BurnRate | undefined;
  delta: BurnRateDelta;
  quotas?: Quotas | undefined;
  /** Locale-aware projection/reset formatting; the insight data carries ISO strings. */
  formatDateTime: (date: Date) => string;
}

/**
 * Deterministic, locally computed insight strip (T7, S7): paces the burn rate against the
 * prior period and surfaces quota projections. No external service is claimed; all numbers
 * come from /api/burn-rate and /api/quotas, never invented.
 */
export function InsightCard({ current, delta, quotas, formatDateTime }: InsightCardProps) {
  const { t } = useTranslation();
  const findings = useMemo(() => insightFindings(current, delta, quotas), [current, delta, quotas]);
  return (
    <section className="bento__insight" aria-label={t("bento.insight.title")} role="note">
      <p className="bento__insight-tag">{t("bento.insight.title")}</p>
      {findings.map((finding) => {
        const values = finding.values ?? {};
        const options =
          typeof values.date === "string"
            ? { ...values, formatted: formatDateTime(new Date(values.date)) }
            : values;
        return (
          <p key={`${finding.kind}:${finding.key}`} className="bento__insight-item">
            {t(`bento.insight.${finding.key}`, options)}
          </p>
        );
      })}
    </section>
  );
}
