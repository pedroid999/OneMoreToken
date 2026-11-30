import { useCallback, useEffect, useState } from "react";
import type { BurnRate } from "../../../cli/src/summary/contract";
import { burnRateRequest, isBurnRate, priorPeriod } from "./burn-rate";

export interface BurnRatePair {
  current: BurnRate | undefined;
  prior: BurnRate | undefined;
  /** The prior request answered without a comparable series; the delta has no baseline. */
  priorFailed: boolean;
  /** The current series is unavailable; the card shows its retry error state. */
  failed: boolean;
  retry: () => void;
}

type State = {
  request: string;
  attempt: number;
  current?: BurnRate;
  prior?: BurnRate;
  priorFailed?: boolean;
  failed?: boolean;
};

/**
 * Both burn-rate requests of a period (T3-T7, S6): the series under the current period and the
 * mirrored prior one. One hook feeds the hero card and the insight strip, so the delta shown in
 * both comes from a single computation. Wire shapes are guarded; stale answers are dropped by
 * request key and the requests abort on unmount or period change.
 */
export function useBurnRatePair(from: string, to: string): BurnRatePair {
  const [state, setState] = useState<State>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const period = { from, to };
    const previous = priorPeriod(period);
    if (!previous) {
      setState({ request: burnRateRequest(period), attempt });
      return;
    }
    const request = burnRateRequest(period);
    const controller = new AbortController();
    setState({ request, attempt });
    const finish = (patch: Partial<State>) =>
      setState((current) =>
        controller.signal.aborted || current?.request !== request
          ? current
          : { ...current, request, ...patch },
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
          if (!controller.signal.aborted) setState({ request, attempt, failed: true });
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
  return {
    current: state?.current,
    prior: state?.prior,
    priorFailed: state?.priorFailed === true,
    failed: state?.failed === true,
    retry: useCallback(() => setAttempt((value) => value + 1), []),
  };
}
