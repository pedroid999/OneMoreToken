import { useCallback, useEffect, useState } from "react";
import type { ExplorerResult } from "../explorer/state";
import { explorerQuery, type QueryBody } from "./bento-data";

export interface ExplorerResource {
  data: ExplorerResult | undefined;
  failed: boolean;
  reload: () => void;
}

interface State {
  body: string;
  attempt: number;
  data?: ExplorerResult;
  failed?: boolean;
}

/**
 * Runs one bento explorer query: the JSON body is the identity (language and theme never refetch),
 * stale responses never replace newer ones and a retry refetches the same body.
 */
export function useExplorerQuery(body: QueryBody): ExplorerResource {
  const key = JSON.stringify(body);
  const [state, setState] = useState<State>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ body: key, attempt });
    void explorerQuery(JSON.parse(key) as QueryBody, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ body: key, attempt, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ body: key, attempt, failed: true });
      });
    return () => controller.abort();
  }, [key, attempt]);
  const current = state?.body === key && state.attempt === attempt ? state : undefined;
  return {
    data: current?.data,
    failed: current?.failed === true,
    reload: useCallback(() => setAttempt((value) => value + 1), []),
  };
}
