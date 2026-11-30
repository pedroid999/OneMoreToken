import { useTranslation } from "react-i18next";
import { Link } from "../components/Link";
import { Panel } from "../components/Panel";
import type { Language } from "../i18n/i18n";
import type { Quotas } from "../quotas/contract";
import { QuotaStatus } from "../quotas/QuotaStatus";
import type { JsonResource } from "../quotas/useJson";

/**
 * Bento runway card (T4, S6): the current window of every subscription from GET /api/quotas.
 * Estimated percentages and reset instants come from the API; nothing is projected here.
 * The view owns the request so the insight strip reads the same answer without a second GET.
 */
export function QuotaRunwayCard({
  quotas,
  language,
}: {
  quotas: JsonResource<Quotas>;
  language: Language;
}) {
  const { t } = useTranslation();
  const data = quotas.data;
  const notice =
    data?.config.status === "missing"
      ? "bento.quota.missing"
      : data?.config.status === "invalid"
        ? "bento.quota.invalid"
        : data?.subscriptions.length === 0
          ? "bento.quota.empty"
          : null;

  return (
    <Panel
      title={t("bento.quota.title")}
      status={quotas.failed ? "error" : !data ? "loading" : "ready"}
      error={{ message: t("bento.quota.error"), onRetry: quotas.reload }}
      actions={
        <Link to="/burn-rate" className="quota__link">
          {t("bento.quota.open")}
        </Link>
      }
    >
      {notice ? (
        <p className={notice === "bento.quota.invalid" ? "quota__warning" : "quota__muted"}>
          {t(notice)}
        </p>
      ) : null}
      {data && !notice ? (
        <QuotaStatus subscriptions={data.subscriptions} language={language} />
      ) : null}
    </Panel>
  );
}
