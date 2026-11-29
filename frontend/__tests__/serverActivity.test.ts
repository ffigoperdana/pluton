import test from 'node:test';
import assert from 'node:assert/strict';
import {
   ServerActivityError,
   actOnServerActivity,
   activityElapsed,
   fetchServerActivity,
   parseServerActivity,
   type ServerActivity,
} from '../src/utils/serverActivity.ts';

const api = 'https://example.internal/api';
const paused: ServerActivity = {
   id: 'minio:backup-01_example-bucket',
   kind: 'minio-objects',
   state: 'paused',
   label: 'MinIO object list · example-bucket',
   progress: 'Paused at batch 2 of 9',
   plan: { id: 'plan-01', name: 'Example app' },
   backupId: 'backup-01',
   elapsedMs: 125_000,
   runNow: false,
   canStop: true,
   canRunNow: true,
};
const running: ServerActivity = {
   id: 'replication:job-01',
   kind: 'replication',
   state: 'running',
   label: 'Replication to example.internal',
   progress: '12 of 40 packs',
   plan: null,
   backupId: null,
   elapsedMs: 0,
   runNow: true,
   canStop: false,
   canRunNow: false,
};
const body = (items: unknown) => ({ success: true, result: { items } });

async function withFetch(
   answer: (url: string, options?: RequestInit) => Response | Promise<Response>,
   run: (calls: { url: string; options?: RequestInit }[]) => Promise<void>,
) {
   const old = globalThis.fetch;
   const calls: { url: string; options?: RequestInit }[] = [];
   globalThis.fetch = async (input, options) => {
      calls.push({ url: String(input), options });
      return answer(String(input), options);
   };
   try {
      await run(calls);
   } finally {
      globalThis.fetch = old;
   }
}

test('accepts a verified activity list of every kind', () => {
   assert.deepEqual(parseServerActivity(body([paused, running])), [paused, running]);
   assert.deepEqual(parseServerActivity(body([])), []);
   const kinds = [
      ['minio-objects', 'minio:a'],
      ['attachment-catalog', 'attachment:b'],
      ['snapshot-index', 'recovery:c'],
      ['snapshot-comparison', 'recovery:d'],
      ['replication', 'replication:e'],
   ] as const;
   for (const [kind, id] of kinds) assert.equal(parseServerActivity(body([{ ...running, kind, id }]))[0].kind, kind);
   // Bounds are inclusive.
   const longest = { ...paused, id: `attachment:${'a'.repeat(128)}`, label: 'l'.repeat(200), progress: 'p'.repeat(300) };
   assert.deepEqual(parseServerActivity(body([longest])), [longest]);
   assert.equal(parseServerActivity(body(Array.from({ length: 200 }, () => running))).length, 200);
});

test('refuses activity lists that do not match the contract', () => {
   const refused: unknown[] = [
      undefined,
      null,
      { success: true },
      { success: true, result: [] },
      { success: true, result: { items: 'none' } },
      body(Array.from({ length: 201 }, () => running)),
      body([null]),
      body([[paused]]),
      body([{ ...paused, kind: 'backup' }]),
      body([{ ...paused, kind: undefined }]),
      body([{ ...paused, state: 'stopped' }]),
      body([{ ...paused, state: 'PAUSED' }]),
      body([{ ...paused, id: 'backup:backup-01' }]),
      body([{ ...paused, id: 'minio:' }]),
      body([{ ...paused, id: 'minio:a/b' }]),
      body([{ ...paused, id: 'minio:a b' }]),
      body([{ ...paused, id: `minio:${'a'.repeat(129)}` }]),
      body([{ ...paused, id: 42 }]),
      body([{ ...paused, label: 'Example\napp' }]),
      body([{ ...paused, label: 'Example\u0000app' }]),
      body([{ ...paused, label: 'l'.repeat(201) }]),
      body([{ ...paused, label: undefined }]),
      body([{ ...paused, progress: 'batch\t2' }]),
      body([{ ...paused, progress: 'p'.repeat(301) }]),
      body([{ ...paused, progress: 2 }]),
      body([{ ...paused, plan: 'Example app' }]),
      body([{ ...paused, plan: [] }]),
      body([{ ...paused, plan: { id: 'plan-01' } }]),
      body([{ ...paused, plan: { id: 1, name: 'Example app' } }]),
      body([{ ...paused, plan: { id: 'plan-01', name: 'Example\rapp' } }]),
      body([{ ...paused, plan: { id: 'p'.repeat(129), name: 'Example app' } }]),
      body([{ ...paused, plan: undefined }]),
      body([{ ...paused, backupId: undefined }]),
      body([{ ...paused, backupId: 7 }]),
      body([{ ...paused, backupId: 'b'.repeat(129) }]),
      body([{ ...paused, elapsedMs: -1 }]),
      body([{ ...paused, elapsedMs: 1.5 }]),
      body([{ ...paused, elapsedMs: '1000' }]),
      body([{ ...paused, elapsedMs: Number.MAX_SAFE_INTEGER + 1 }]),
      body([{ ...paused, runNow: 'false' }]),
      body([{ ...paused, canStop: 1 }]),
      body([{ ...paused, canRunNow: null }]),
      body([{ ...paused, canRunNow: undefined }]),
      body([running, { ...paused, kind: 'export' }]),
   ];
   for (const value of refused)
      assert.throws(
         () => parseServerActivity(value),
         (error: unknown) => {
            assert.ok(error instanceof ServerActivityError, JSON.stringify(value));
            assert.equal(error.status, 0);
            assert.match(error.message, /could not be verified/);
            return true;
         },
      );
});

test('reads the activity list with the session cookie and without the HTTP cache', async () => {
   const controller = new AbortController();
   await withFetch(
      () => Response.json(body([paused])),
      async (calls) => {
         assert.deepEqual(await fetchServerActivity(api, controller.signal), [paused]);
         assert.equal(calls.length, 1);
         assert.equal(calls[0].url, `${api}/activity`);
         assert.equal(calls[0].options?.method, 'GET');
         assert.equal(calls[0].options?.credentials, 'include');
         assert.equal(calls[0].options?.cache, 'no-store');
         assert.equal(calls[0].options?.redirect, 'error');
         assert.equal(calls[0].options?.signal, controller.signal);
      },
   );
   await withFetch(
      () => Response.json(body([{ ...paused, state: 'unknown' }])),
      async () => {
         await assert.rejects(fetchServerActivity(api), /could not be verified/);
      },
   );
});

test('surfaces a bounded server refusal, else a fallback, with its status', async () => {
   let answer = () => Response.json({ success: false, error: 'Sign in again to see server activity.' }, { status: 401 });
   await withFetch(
      () => answer(),
      async () => {
         const expect = (status: number, message: string | RegExp) => (error: unknown) => {
            assert.ok(error instanceof ServerActivityError);
            assert.equal(error.status, status);
            if (typeof message === 'string') assert.equal(error.message, message);
            else assert.match(error.message, message);
            return true;
         };
         await assert.rejects(fetchServerActivity(api), expect(401, 'Sign in again to see server activity.'));
         const longest = 'e'.repeat(500);
         answer = () => Response.json({ success: false, error: longest }, { status: 409 });
         await assert.rejects(fetchServerActivity(api), expect(409, longest));
         for (const error of ['e'.repeat(501), 'line one\nline two', 42, undefined]) {
            answer = () => Response.json({ success: false, error }, { status: 500 });
            await assert.rejects(fetchServerActivity(api), expect(500, 'Server activity is unavailable.'));
         }
         answer = () => new Response('<html>proxy error</html>', { status: 502, headers: { 'Content-Type': 'text/html' } });
         await assert.rejects(fetchServerActivity(api), expect(502, 'Server activity is unavailable.'));
      },
   );
});

test('stops a read or runs it now with a POST to its own URL', async () => {
   let answer: unknown = { success: true, result: { done: true } };
   await withFetch(
      () => Response.json(answer),
      async (calls) => {
         await actOnServerActivity(api, 'minio:backup-01_example-bucket', 'stop');
         await actOnServerActivity(api, 'replication:job-01', 'run-now');
         assert.deepEqual(
            calls.map(({ url, options }) => [url, options?.method]),
            [
               [`${api}/activity/minio%3Abackup-01_example-bucket/stop`, 'POST'],
               [`${api}/activity/replication%3Ajob-01/run-now`, 'POST'],
            ],
         );
         assert.equal(calls[0].options?.credentials, 'include');
         assert.equal(calls[0].options?.cache, 'no-store');
         // The server must confirm the change explicitly.
         for (const unconfirmed of [
            { success: true, result: { done: false } },
            { success: true, result: { done: 'true' } },
            { success: true, result: {} },
            { success: true },
         ]) {
            answer = unconfirmed;
            await assert.rejects(actOnServerActivity(api, 'minio:a', 'stop'), (error: unknown) => {
               assert.ok(error instanceof ServerActivityError);
               assert.equal(error.status, 0);
               assert.match(error.message, /did not confirm/);
               return true;
            });
         }
      },
   );
});

test('refuses a malformed activity id without contacting the server', async () => {
   await withFetch(
      () => Response.json({ success: true, result: { done: true } }),
      async (calls) => {
         for (const id of ['', 'minio', 'backup:backup-01', 'minio:../stop', 'minio:a/b', 'minio:a?b', `minio:${'a'.repeat(129)}`])
            await assert.rejects(actOnServerActivity(api, id, 'stop'), (error: unknown) => {
               assert.ok(error instanceof ServerActivityError);
               assert.equal(error.status, 400);
               assert.equal(error.message, 'Select one activity.');
               return true;
            });
         assert.equal(calls.length, 0);
      },
   );
});

test('passes a refused action through with the server message and status', async () => {
   let answer = () => Response.json({ success: false, error: 'This activity already finished.' }, { status: 404 });
   await withFetch(
      () => answer(),
      async () => {
         await assert.rejects(actOnServerActivity(api, 'attachment:backup-01', 'run-now'), (error: unknown) => {
            assert.ok(error instanceof ServerActivityError);
            assert.equal(error.status, 404);
            assert.equal(error.message, 'This activity already finished.');
            return true;
         });
         answer = () => Response.json({ success: false, error: 'x'.repeat(501) }, { status: 409 });
         await assert.rejects(actOnServerActivity(api, 'attachment:backup-01', 'stop'), (error: unknown) => {
            assert.ok(error instanceof ServerActivityError);
            assert.equal(error.status, 409);
            assert.equal(error.message, 'Server activity is unavailable.');
            return true;
         });
      },
   );
});

test('formats the elapsed time of an activity', () => {
   assert.equal(activityElapsed(0), 'less than a minute');
   assert.equal(activityElapsed(59_999), 'less than a minute');
   assert.equal(activityElapsed(60_000), '1 min');
   assert.equal(activityElapsed(59 * 60_000 + 59_999), '59 min');
   assert.equal(activityElapsed(60 * 60_000), '1 h 0 min');
   assert.equal(activityElapsed(125 * 60_000), '2 h 5 min');
   assert.equal(activityElapsed(26 * 60 * 60_000 + 7 * 60_000), '26 h 7 min');
});
