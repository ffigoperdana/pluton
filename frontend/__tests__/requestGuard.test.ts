import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
   API_RATE_LIMIT_CODE,
   BLOCK_PAUSE_MS,
   MAX_PAUSE_MS,
   RATE_LIMIT_PAUSE_MS,
   RequestGuardError,
   classifyApiResponse,
   createRequestGuard,
   installRequestGuard,
   installedRequestGuard,
   requestGuardMessage,
} from '../src/utils/requestGuard.ts';
import { MAX_QUERY_RETRIES, QUERY_DEFAULTS, refetchWhenUnblocked, shouldRetryQuery } from '../src/utils/queryDefaults.ts';
import { recoveryTestActive } from '../src/utils/recoveryTestPolling.ts';

const ORIGIN = 'https://backup.example.internal';
const html = (status: number, headers: Record<string, string> = {}) =>
   new Response('<html> <head><title>Blocked</title></head></html>', { status, headers: { 'Content-Type': 'text/html', ...headers } });
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
   new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
const ok = () => json(200, { success: true });

type Answer = Response | Error | Promise<Response>;

function harness(options: { answers?: Answer[]; apiBase?: string; probe?: boolean } = {}) {
   let clock = Date.parse('2026-01-01T00:00:00Z');
   const sent: string[] = [];
   const answers = [...(options.answers || [])];
   const timers: { at: number; run: () => void }[] = [];
   let probes = 0;
   const guard = createRequestGuard({
      apiBase: options.apiBase ?? '/api',
      origin: ORIGIN,
      fetch: async (input) => {
         sent.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
         const next = answers.shift() ?? ok();
         if (next instanceof Error) throw next;
         return next;
      },
      now: () => clock,
      setTimer: (run, ms) => {
         const timer = { at: clock + ms, run };
         timers.push(timer);
         return timer;
      },
      clearTimer: (timer) => {
         const index = timers.indexOf(timer as (typeof timers)[number]);
         if (index >= 0) timers.splice(index, 1);
      },
      ...(options.probe
         ? {
              probe: () => {
                 probes++;
                 return guard.fetch('/api/user/validate');
              },
           }
         : {}),
   });
   return {
      guard,
      sent,
      answers,
      timers,
      get probes() {
         return probes;
      },
      get now() {
         return clock;
      },
      advance(ms: number) {
         clock += ms;
         for (const timer of [...timers])
            if (timer.at <= clock) {
               timers.splice(timers.indexOf(timer), 1);
               timer.run();
            }
      },
   };
}

const rejectsWith = async (promise: Promise<unknown>, expected: Partial<RequestGuardError>) => {
   const error = await promise.then(
      () => assert.fail('expected the request to be refused'),
      (cause: unknown) => cause,
   );
   assert.ok(error instanceof RequestGuardError, `expected RequestGuardError, got ${error}`);
   for (const [key, value] of Object.entries(expected)) assert.equal((error as any)[key], value, key);
   return error as RequestGuardError;
};

test('only answers the application never sends count as a block', async () => {
   assert.equal(await classifyApiResponse(html(403)), 'blocked');
   assert.equal(await classifyApiResponse(html(429)), 'rate-limited');
   assert.equal(await classifyApiResponse(new Response('Too many requests, please try again later.', { status: 429 })), 'rate-limited');
   assert.equal(await classifyApiResponse(json(429, { success: false, code: API_RATE_LIMIT_CODE, error: 'Too many' })), 'rate-limited');
   for (const status of [502, 503, 504]) assert.equal(await classifyApiResponse(html(status)), 'unavailable');
   // The application's own answers stay with their callers.
   assert.equal(await classifyApiResponse(json(429, { success: false, error: 'Snapshot index is busy.' })), undefined);
   assert.equal(await classifyApiResponse(json(403, { success: false, error: 'Forbidden' })), undefined);
   assert.equal(await classifyApiResponse(json(401, { error: 'Not authorized' })), undefined);
   assert.equal(await classifyApiResponse(json(500, { success: false, error: 'Failed' })), undefined);
   assert.equal(await classifyApiResponse(html(404)), undefined);
   assert.equal(await classifyApiResponse(html(200)), undefined);
   // Classifying a JSON 429 leaves its body for the caller.
   const limited = json(429, { success: false, error: 'Wait two seconds.' });
   await classifyApiResponse(limited);
   assert.deepEqual(await limited.json(), { success: false, error: 'Wait two seconds.' });
});

test('the shared limit code matches the code the server sends', () => {
   const source = readFileSync(new URL('../../backend/src/utils/browserRateLimits.ts', import.meta.url), 'utf8');
   assert.match(source, new RegExp(`API_RATE_LIMIT_CODE = '${API_RATE_LIMIT_CODE}'`));
});

test('a proxy block pauses API requests in the browser and explains itself instead of a JSON parse error', async () => {
   const run = harness({ answers: [html(403)] });
   let notified = 0;
   run.guard.subscribe(() => notified++);
   const first = await rejectsWith(run.guard.fetch(`${ORIGIN}/api/plans`), { kind: 'blocked', status: 403, held: false });
   assert.equal(first.retryAt, run.now + BLOCK_PAUSE_MS);
   assert.match(first.message, /proxy or firewall .* refused this browser \(HTTP 403\)/);
   assert.doesNotMatch(first.message, /Unexpected token/);
   assert.deepEqual(run.guard.getState(), { kind: 'blocked', status: 403, until: run.now + BLOCK_PAUSE_MS, probing: false });
   assert.equal(notified, 1);

   // Held: refused without being sent, so polling cannot add to the proxy's count.
   for (const url of ['/api/plans', '/api/activity', `${ORIGIN}/api/backups/1/progress`])
      await rejectsWith(run.guard.fetch(url), { kind: 'blocked', held: true });
   assert.equal(run.sent.length, 1);

   // Requests outside the API are never touched.
   const asset = await run.guard.fetch('/assets/index.js');
   assert.equal(asset.status, 200);
   const outside = await run.guard.fetch('https://cdn.example.internal/api/plans');
   assert.equal(outside.status, 200);
   assert.equal(run.sent.length, 3);
});

test('after the pause one probe checks the block; other requests wait until it answers', async () => {
   let answerProbe!: (response: Response) => void;
   const run = harness({ answers: [html(403), new Promise<Response>((resolve) => (answerProbe = resolve))] });
   await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'blocked' });
   run.advance(BLOCK_PAUSE_MS);
   assert.equal(run.guard.getState()?.until, run.now);

   const probe = run.guard.fetch('/api/plans');
   assert.equal(run.guard.getState()?.probing, true);
   await rejectsWith(run.guard.fetch('/api/activity'), { held: true });
   assert.equal(run.sent.length, 2);

   answerProbe(ok());
   assert.equal((await probe).status, 200);
   assert.equal(run.guard.getState(), null);
   assert.equal((await run.guard.fetch('/api/activity')).status, 200);
   assert.equal(run.sent.length, 3);
});

test('repeated blocks double the pause up to the limit and a success starts over', async () => {
   const run = harness({ answers: Array.from({ length: 8 }, () => html(403)) });
   const pauses: number[] = [];
   for (let index = 0; index < 7; index++) {
      const error = await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'blocked', held: false });
      pauses.push(error.retryAt - run.now);
      run.advance(error.retryAt - run.now);
   }
   assert.deepEqual(
      pauses,
      [1, 2, 4, 8, 15, 15, 15].map((minutes) => (minutes === 15 ? MAX_PAUSE_MS : BLOCK_PAUSE_MS * minutes)),
   );

   run.answers.splice(0, run.answers.length, ok(), html(403));
   assert.equal((await run.guard.fetch('/api/plans')).status, 200);
   const again = await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'blocked' });
   assert.equal(again.retryAt - run.now, BLOCK_PAUSE_MS);
});

test("the server's shared limit pauses until Retry-After; a feature's own 429 is left to its caller", async () => {
   const run = harness({
      answers: [
         json(429, { success: false, error: 'Snapshot index is busy.' }, { 'Retry-After': '2' }),
         json(429, { success: false, code: API_RATE_LIMIT_CODE, error: 'Too many requests from this address.' }, { 'Retry-After': '240' }),
      ],
   });
   const feature = await run.guard.fetch('/api/backups/1/snapshot');
   assert.equal(feature.status, 429);
   assert.deepEqual(await feature.json(), { success: false, error: 'Snapshot index is busy.' });
   assert.equal(run.guard.getState(), null);

   const shared = await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'rate-limited', status: 429 });
   assert.equal(shared.retryAt, run.now + 240_000);
   assert.match(shared.message, /too many requests from this browser \(HTTP 429\)/);
   await rejectsWith(run.guard.fetch('/api/plans'), { held: true });
});

test('proxy rate limits back off from 10 seconds; Retry-After is honoured but capped', async () => {
   const run = harness({ answers: [html(429), html(429, { 'Retry-After': '86400' })] });
   const first = await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'rate-limited' });
   assert.equal(first.retryAt - run.now, RATE_LIMIT_PAUSE_MS);
   run.advance(RATE_LIMIT_PAUSE_MS);
   const second = await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'rate-limited' });
   assert.equal(second.retryAt - run.now, MAX_PAUSE_MS);
});

test('a proxy error page for a server that is down is a readable, retryable error that ends a block', async () => {
   const run = harness({ answers: [html(502), html(403), html(503)] });
   const down = await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'unavailable', status: 502, held: false });
   assert.match(down.message, /not answering right now \(HTTP 502\)/);
   assert.equal(run.guard.getState(), null);

   await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'blocked' });
   run.advance(BLOCK_PAUSE_MS);
   await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'unavailable', status: 503 });
   assert.equal(run.guard.getState(), null);
});

test('a network failure during the probe waits one more base pause without escalating', async () => {
   const run = harness({ answers: [html(403), new TypeError('Failed to fetch'), html(403)] });
   await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'blocked' });
   run.advance(BLOCK_PAUSE_MS);
   await assert.rejects(run.guard.fetch('/api/plans'), TypeError);
   assert.deepEqual(run.guard.getState(), { kind: 'blocked', status: 403, until: run.now + BLOCK_PAUSE_MS, probing: false });
   run.advance(BLOCK_PAUSE_MS);
   const next = await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'blocked' });
   assert.equal(next.retryAt - run.now, BLOCK_PAUSE_MS * 2);
});

test('when the pause ends the guard probes by itself, and resume() probes at once', async () => {
   const run = harness({ answers: [html(403), html(403), ok()], probe: true });
   await rejectsWith(run.guard.fetch('/api/plans'), { kind: 'blocked' });
   assert.equal(run.timers.length, 1);
   run.advance(BLOCK_PAUSE_MS);
   await new Promise((resolve) => setImmediate(resolve));
   assert.equal(run.probes, 1);
   assert.equal(run.sent.at(-1), '/api/user/validate');
   assert.equal(run.guard.getState()?.kind, 'blocked');
   assert.equal(run.guard.getState()?.until, run.now + BLOCK_PAUSE_MS * 2);

   run.guard.resume();
   await new Promise((resolve) => setImmediate(resolve));
   assert.equal(run.probes, 2);
   assert.equal(run.guard.getState(), null);
   assert.equal(run.timers.length, 0);
   run.guard.resume();
   assert.equal(run.probes, 2);
});

test('the API is matched by origin and path, including a separate development API origin', () => {
   const page = harness().guard;
   assert.equal(page.isApiRequest('/api'), true);
   assert.equal(page.isApiRequest('/api/plans?x=1'), true);
   assert.equal(page.isApiRequest(new URL(`${ORIGIN}/api/plans`)), true);
   assert.equal(page.isApiRequest(new Request(`${ORIGIN}/api/plans`)), true);
   assert.equal(page.isApiRequest('/apis/plans'), false);
   assert.equal(page.isApiRequest('/plan/api'), false);
   assert.equal(page.isApiRequest('https://cdn.example.internal/api/plans'), false);

   const dev = harness({ apiBase: 'http://127.0.0.1:5173/api' }).guard;
   assert.equal(dev.isApiRequest('http://127.0.0.1:5173/api/plans'), true);
   assert.equal(dev.isApiRequest('/api/plans'), false);
});

test('installing puts the guard in front of the page fetch once and probes the session route', async () => {
   const calls: string[] = [];
   const target = {
      location: { origin: ORIGIN },
      fetch: async (input: RequestInfo | URL) => {
         calls.push(String(input));
         return calls.length === 1 ? html(403) : ok();
      },
   };
   const guard = installRequestGuard(target, `${ORIGIN}/api`);
   assert.equal(installRequestGuard(target, `${ORIGIN}/api`), guard);
   assert.equal(installedRequestGuard(), guard);
   assert.equal(target.fetch, guard.fetch);
   await rejectsWith(target.fetch(`${ORIGIN}/api/plans`), { kind: 'blocked' });
   guard.resume();
   await new Promise((resolve) => setImmediate(resolve));
   assert.deepEqual(calls, [`${ORIGIN}/api/plans`, `${ORIGIN}/api/user/validate`]);
   assert.equal(guard.getState(), null);
});

test('queries retry only network and server failures, twice at most, and do not refetch on focus', () => {
   const blocked = new RequestGuardError('blocked', 403);
   const limited = new RequestGuardError('rate-limited', 429);
   const unavailable = new RequestGuardError('unavailable', 502);
   const withStatus = (status: number) => Object.assign(new Error('failed'), { status });
   assert.equal(shouldRetryQuery(0, blocked), false);
   assert.equal(shouldRetryQuery(0, limited), false);
   assert.equal(shouldRetryQuery(0, unavailable), true);
   assert.equal(shouldRetryQuery(MAX_QUERY_RETRIES, unavailable), false);
   assert.equal(shouldRetryQuery(1, new TypeError('Failed to fetch')), true);
   assert.equal(shouldRetryQuery(0, withStatus(500)), true);
   assert.equal(shouldRetryQuery(0, withStatus(503)), true);
   for (const status of [400, 401, 403, 404, 409, 429, 501]) assert.equal(shouldRetryQuery(0, withStatus(status)), false, String(status));
   assert.equal(shouldRetryQuery(0, new Error('Plan not found')), false);
   assert.equal(shouldRetryQuery(0, new SyntaxError("Unexpected token '<'")), false);
   assert.equal(shouldRetryQuery(0, null), false);
   assert.equal(QUERY_DEFAULTS.queries.refetchOnWindowFocus, false);
   assert.equal(QUERY_DEFAULTS.queries.retry, shouldRetryQuery);
});

test('when a block ends, only the queries it failed are refetched, once', () => {
   let state: ReturnType<ReturnType<typeof createRequestGuard>['getState']> = { kind: 'blocked', status: 403, until: 1, probing: false };
   const listeners = new Set<() => void>();
   const guard = {
      getState: () => state,
      subscribe: (listener: () => void) => {
         listeners.add(listener);
         return () => listeners.delete(listener);
      },
   };
   const calls: any[] = [];
   const unsubscribe = refetchWhenUnblocked(guard, { refetchQueries: (filters: any) => (calls.push(filters), Promise.resolve()) } as any);
   const publish = (next: typeof state) => {
      state = next;
      listeners.forEach((listener) => listener());
   };
   publish({ kind: 'blocked', status: 403, until: 2, probing: true });
   assert.equal(calls.length, 0);
   publish(null);
   publish(null);
   assert.equal(calls.length, 1);
   assert.equal(calls[0].type, 'active');
   assert.equal(calls[0].predicate({ state: { error: new RequestGuardError('blocked', 403, 0, true) } }), true);
   assert.equal(calls[0].predicate({ state: { error: new Error('Plan not found') } }), false);
   assert.equal(calls[0].predicate({ state: { error: null } }), false);
   unsubscribe();
   assert.equal(listeners.size, 0);
});

test('recovery tests poll every 5 s only while one is queued or running, otherwise once a minute', () => {
   assert.equal(recoveryTestActive([{ status: 'queued' }]), true);
   assert.equal(recoveryTestActive([{ status: 'passed' }, { status: 'running' }]), true);
   for (const tests of [undefined, [], [{ status: 'passed' }, { status: 'failed' }, { status: 'cancelled' }, { status: 'passed_with_warning' }]])
      assert.equal(recoveryTestActive(tests), false);
   const service = readFileSync(new URL('../src/services/recoveryTests.ts', import.meta.url), 'utf8');
   assert.match(service, /refetchInterval: \(query\) => \(recoveryTestActive\(query\.state\.data\) \? 5000 : 60_000\)/);
});

test('messages name the HTTP status and what to do', () => {
   assert.match(requestGuardMessage('blocked', 403), /ask the administrator to lift the block/);
   assert.match(requestGuardMessage('rate-limited', 429), /paused for a moment/);
   assert.match(requestGuardMessage('unavailable', 504), /HTTP 504.*Try again shortly/);
});
