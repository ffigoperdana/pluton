import type { QueryClient } from '@tanstack/react-query';
import { RequestGuardError, type RequestGuard } from './requestGuard.ts';

export const MAX_QUERY_RETRIES = 2;

/**
 * Retries only failures a retry can fix: the network, or the server or its proxy
 * failing (5xx). A refused request (4xx, 429, a proxy block) is never retried:
 * the answer would be the same, and every repeat counts toward a proxy's ban
 * threshold. React Query's default retried every failure three times.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
   if (failureCount >= MAX_QUERY_RETRIES) return false;
   if (error instanceof RequestGuardError) return error.kind === 'unavailable';
   if (error instanceof TypeError) return true;
   const status = (error as { status?: unknown } | null)?.status;
   return typeof status === 'number' && status >= 500 && status !== 501;
}

/**
 * Defaults for every query. Returning to the tab no longer refetches every query
 * on the page at once: that burst is what hit the proxy's per-URL rate limit.
 * Pages that need fresh data on focus keep opting in per query.
 */
export const QUERY_DEFAULTS = {
   queries: {
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
   },
} as const;

/** After a block ends, refetch once the active queries the block failed; nothing else. */
export function refetchWhenUnblocked(guard: Pick<RequestGuard, 'getState' | 'subscribe'>, client: Pick<QueryClient, 'refetchQueries'>) {
   let blocked = guard.getState() !== null;
   return guard.subscribe(() => {
      const nowBlocked = guard.getState() !== null;
      if (blocked && !nowBlocked)
         void client.refetchQueries({ type: 'active', predicate: (query) => query.state.error instanceof RequestGuardError });
      blocked = nowBlocked;
   });
}
