/**
 * Browser-side guard for API requests that something outside the application's
 * own error handling refused: a reverse proxy or WAF answering with an HTML page
 * (an address ban, or the proxy's rate limit), or the server's shared per-address
 * API limit. While such a block lasts, API requests are refused in the browser
 * instead of being sent, and one probe request at a time checks whether the
 * block has ended.
 *
 * Proxies such as BunkerWeb ban an address after a number of refused requests in
 * a short time. Without this guard, every poll and every automatic retry during a
 * block counted toward that threshold, so one short rate limit could turn into a
 * ban. It also turns an HTML error page into a readable error instead of the
 * JSON parse failure `Unexpected token '<'`.
 */
import { retryAfterAt } from './progressPolling.ts';

export type RequestGuardKind = 'blocked' | 'rate-limited' | 'unavailable';

export type RequestGuardState = {
   kind: 'blocked' | 'rate-limited';
   status: number;
   /** API requests are refused in the browser until this time (ms since epoch). */
   until: number;
   /** The pause has ended and one request is checking whether the block has too. */
   probing: boolean;
} | null;

/** `code` of the server's own shared API limit (JSON 429), which applies to every route. */
export const API_RATE_LIMIT_CODE = 'api-rate-limited';
export const BLOCK_PAUSE_MS = 60_000;
export const RATE_LIMIT_PAUSE_MS = 10_000;
export const MAX_PAUSE_MS = 15 * 60_000;

export function requestGuardMessage(kind: RequestGuardKind, status: number): string {
   if (kind === 'blocked')
      return `A proxy or firewall in front of the server refused this browser (HTTP ${status}). Requests are paused for a while. If this lasts, ask the administrator to lift the block for your address.`;
   if (kind === 'rate-limited')
      return `The server or its proxy received too many requests from this browser (HTTP ${status}). Requests are paused for a moment.`;
   return `The server is not answering right now (HTTP ${status}). It may be restarting. Try again shortly.`;
}

export class RequestGuardError extends Error {
   kind: RequestGuardKind;
   status: number;
   /** When paused requests resume (ms since epoch), or 0. */
   retryAt: number;
   /** The browser refused the request without sending it. */
   held: boolean;

   constructor(kind: RequestGuardKind, status: number, retryAt = 0, held = false) {
      super(requestGuardMessage(kind, status));
      this.name = 'RequestGuardError';
      this.kind = kind;
      this.status = status;
      this.retryAt = retryAt;
      this.held = held;
   }
}

const isJson = (response: Response) => /\bapplication\/(?:[\w.-]+\+)?json\b/i.test(response.headers.get('Content-Type') || '');

/**
 * What a refused API response says about the browser's access. Only answers the
 * application never sends count: a non-JSON 403 or 429 (proxy), a non-JSON
 * 502-504 (proxy cannot reach the server) and the server's shared API limit.
 * Every other response, including the server's own per-feature 429s, is left to
 * its caller.
 */
export async function classifyApiResponse(response: Response): Promise<RequestGuardKind | undefined> {
   if (response.ok) return undefined;
   if (isJson(response)) {
      if (response.status !== 429) return undefined;
      const body = (await response
         .clone()
         .json()
         .catch(() => null)) as { code?: unknown } | null;
      return body?.code === API_RATE_LIMIT_CODE ? 'rate-limited' : undefined;
   }
   if (response.status === 429) return 'rate-limited';
   if (response.status === 403) return 'blocked';
   if (response.status === 502 || response.status === 503 || response.status === 504) return 'unavailable';
   return undefined;
}

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type RequestGuardOptions = {
   fetch: Fetch;
   /** API base URL, absolute or relative to `origin`, such as `/api`. */
   apiBase: string;
   /** The page's origin, against which relative request URLs resolve. */
   origin: string;
   now?: () => number;
   setTimer?: (callback: () => void, ms: number) => unknown;
   clearTimer?: (timer: unknown) => void;
   /** One API request, sent through the guard, that checks whether a block has ended once its pause is over. */
   probe?: () => Promise<unknown>;
};

export type RequestGuard = {
   fetch: Fetch;
   getState: () => RequestGuardState;
   subscribe: (listener: () => void) => () => void;
   /** Ends the pause now and checks whether the block has ended. */
   resume: () => void;
   isApiRequest: (input: RequestInfo | URL) => boolean;
};

export function createRequestGuard(options: RequestGuardOptions): RequestGuard {
   const now = options.now ?? (() => Date.now());
   const setTimer = options.setTimer ?? ((callback: () => void, ms: number) => setTimeout(callback, ms));
   const clearTimer = options.clearTimer ?? ((timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>));
   const base = new URL(options.apiBase, options.origin);
   const basePath = base.pathname.replace(/\/+$/, '');
   const listeners = new Set<() => void>();
   let state: RequestGuardState = null;
   let strikes = 0;
   let probeInFlight = false;
   let timer: unknown;

   const publish = (next: RequestGuardState) => {
      state = next;
      listeners.forEach((listener) => listener());
   };

   const isApiRequest = (input: RequestInfo | URL) => {
      try {
         const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
         const url = new URL(raw, options.origin);
         return url.origin === base.origin && (url.pathname === basePath || url.pathname.startsWith(`${basePath}/`));
      } catch {
         return false;
      }
   };

   const probe = () => {
      if (!state || probeInFlight) return;
      // The pause is over (timers may fire a little early): the next API request is the probe.
      publish({ ...state, until: Math.min(state.until, now()) });
      if (options.probe) void options.probe().catch(() => undefined);
   };

   const arm = (until: number) => {
      if (timer !== undefined) clearTimer(timer);
      timer = setTimer(
         () => {
            timer = undefined;
            probe();
         },
         Math.max(0, until - now()),
      );
   };

   const block = (kind: 'blocked' | 'rate-limited', status: number, retryAt: number) => {
      strikes++;
      const pause = Math.min((kind === 'blocked' ? BLOCK_PAUSE_MS : RATE_LIMIT_PAUSE_MS) * 2 ** (strikes - 1), MAX_PAUSE_MS);
      const until = Math.max(now() + pause, Math.min(retryAt, now() + MAX_PAUSE_MS));
      publish({ kind, status, until, probing: false });
      arm(until);
      return until;
   };

   const clear = () => {
      strikes = 0;
      if (timer !== undefined) clearTimer(timer);
      timer = undefined;
      if (state) publish(null);
   };

   const guardedFetch: Fetch = async (input, init) => {
      if (!isApiRequest(input)) return options.fetch(input, init);
      const current = state;
      if (current && (now() < current.until || probeInFlight)) throw new RequestGuardError(current.kind, current.status, current.until, true);
      const probing = current !== null;
      if (probing) {
         probeInFlight = true;
         publish({ ...current, probing: true });
      }
      let response: Response;
      try {
         response = await options.fetch(input, init);
      } catch (error) {
         if (probing && state) {
            // A network failure says nothing about the block: wait one more base pause, without escalating.
            probeInFlight = false;
            const until = now() + (state.kind === 'blocked' ? BLOCK_PAUSE_MS : RATE_LIMIT_PAUSE_MS);
            publish({ ...state, until, probing: false });
            arm(until);
         }
         throw error;
      }
      if (probing) probeInFlight = false;
      const kind = await classifyApiResponse(response);
      if (kind === 'blocked' || kind === 'rate-limited') {
         const until = block(kind, response.status, retryAfterAt(response.headers.get('Retry-After'), now()));
         throw new RequestGuardError(kind, response.status, until);
      }
      // Any other answer, even an error, shows the browser reaches the server again.
      clear();
      if (kind === 'unavailable') throw new RequestGuardError(kind, response.status);
      return response;
   };

   return {
      fetch: guardedFetch,
      getState: () => state,
      subscribe(listener) {
         listeners.add(listener);
         return () => {
            listeners.delete(listener);
         };
      },
      resume() {
         if (!state || probeInFlight) return;
         if (timer !== undefined) clearTimer(timer);
         timer = undefined;
         probe();
      },
      isApiRequest,
   };
}

let installed: RequestGuard | undefined;

/** The guard `installRequestGuard` put in front of `fetch`, if any. */
export function installedRequestGuard(): RequestGuard | undefined {
   return installed;
}

/**
 * Puts the guard in front of the page's `fetch` once, so every existing API call
 * goes through it. The probe re-validates the session, which every signed-in and
 * signed-out page may call.
 */
export function installRequestGuard(target: { fetch: Fetch; location: { origin: string } }, apiBase: string): RequestGuard {
   if (installed) return installed;
   const original = target.fetch.bind(target);
   const guard: RequestGuard = createRequestGuard({
      fetch: original,
      apiBase,
      origin: target.location.origin,
      probe: () => guard.fetch(`${apiBase}/user/validate`, { method: 'GET', credentials: 'include', cache: 'no-store' }),
   });
   target.fetch = guard.fetch;
   installed = guard;
   return guard;
}
