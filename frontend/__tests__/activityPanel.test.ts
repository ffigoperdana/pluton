import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../package.json', import.meta.url));
const backendRequire = createRequire(new URL('../../backend/package.json', import.meta.url));
const React = require('react');
const { act } = React;
const { JSDOM } = require('jsdom');
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');

const output = await backendRequire('esbuild').build({
   entryPoints: [fileURLToPath(new URL('../src/components/App/ExportActivity/ExportActivity.tsx', import.meta.url))],
   bundle: true,
   platform: 'node',
   format: 'cjs',
   jsx: 'automatic',
   write: false,
   external: ['react', 'react/jsx-runtime', 'react-dom', '@tanstack/react-query'],
   plugins: [
      {
         name: 'activity-panel-boundaries',
         setup(builder: any) {
            const stub = (filter: RegExp, contents: string) => builder.onLoad({ filter }, () => ({ contents, loader: 'js' }));
            stub(/\.scss$/, 'export default {};');
            stub(/[\\/]utils[\\/]constants\.ts$/, 'export const API_URL="https://example.internal/api";');
            // The exports section has its own tests; here it has no jobs.
            stub(/[\\/]hooks[\\/]useExportActivity\.ts$/, 'export const useExportActivity=()=>globalThis.__exportActivity;');
            stub(
               /[\\/]Modal[\\/]Modal\.tsx$/,
               'import React from "react";export default p=>React.createElement("section",{role:"dialog","aria-label":p.title},p.children);',
            );
            stub(/[\\/]ReliableDownload\.tsx$/, 'export default ()=>null;');
         },
      },
   ],
});
const module = { exports: {} as any };
new Function('require', 'module', 'exports', output.outputFiles[0].text)(require, module, module.exports);
const Activity = module.exports.default;

const paused = {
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
const indexing = {
   id: 'recovery:backup-02',
   kind: 'snapshot-index',
   state: 'running',
   label: 'Browse index',
   progress: '120,000 entries indexed',
   plan: { id: 'plan-02', name: 'Example database' },
   backupId: 'backup-02',
   elapsedMs: 3_780_000,
   runNow: false,
   canStop: true,
   canRunNow: true,
};
const replication = {
   id: 'replication:job-01',
   kind: 'replication',
   state: 'running',
   label: 'Replication to example.internal',
   progress: '12 of 40 packs',
   plan: null,
   backupId: null,
   elapsedMs: 10_000,
   runNow: true,
   canStop: false,
   canRunNow: false,
};
const held = {
   ...paused,
   id: 'attachment:backup-03',
   kind: 'attachment-catalog',
   label: 'Attachment list',
   progress: 'Waiting for a backup to finish',
   backupId: 'backup-03',
   canStop: false,
   canRunNow: false,
};

type Call = { url: URL; method: string };
type Answer = { status: number; body: unknown } | Promise<{ status: number; body: unknown }>;

async function render(answer: (url: URL, method: string) => Answer, jobs: unknown[] = []) {
   const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.internal/' });
   const globals = ['window', 'document', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT', 'fetch', '__exportActivity'];
   const previous = globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
   const calls: Call[] = [];
   let refreshes = 0;
   const exportActivity = {
      jobs,
      error: undefined,
      checking: false,
      manager: {
         refresh: async () => {
            refreshes++;
         },
      },
   };
   const fetch = async (input: unknown, options?: { method?: string; credentials?: string; cache?: string }) => {
      const url = new URL(String(input));
      const method = options?.method || 'GET';
      assert.equal(options?.credentials, 'include');
      assert.equal(options?.cache, 'no-store');
      calls.push({ url, method });
      const { status, body } = await answer(url, method);
      return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
   };
   for (const key of globals)
      Object.defineProperty(globalThis, key, {
         configurable: true,
         writable: true,
         value:
            key === 'IS_REACT_ACT_ENVIRONMENT'
               ? true
               : key === 'fetch'
                 ? fetch
                 : key === '__exportActivity'
                   ? exportActivity
                   : (dom.window as any)[key],
      });
   const client = new QueryClient();
   const { createRoot } = require('react-dom/client');
   const root = createRoot(dom.window.document.getElementById('root'));
   await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Activity))));
   const document = dom.window.document;
   const text = () => document.body.textContent || '';
   const trigger = () => document.querySelector<HTMLButtonElement>('aside[aria-label="Server activity"] button')!;
   const entry = (label: string) => {
      const value = [...document.querySelectorAll('li')].find((li) => li.querySelector('strong')?.textContent?.startsWith(label));
      assert.ok(value, `activity ${label}`);
      return value;
   };
   // Some shared icons carry a whitespace text node, so a label is the trimmed text.
   const labels = (scope: Element) => [...scope.querySelectorAll('button')].map((button) => button.textContent?.trim());
   const press = async (button: HTMLButtonElement | undefined, label: string) => {
      assert.ok(button, `button ${label}`);
      assert.equal(button.disabled, false, `${label} is enabled`);
      await act(async () => button.click());
   };
   return {
      calls,
      text,
      body: () => document.body,
      trigger,
      entry,
      labels,
      refreshes: () => refreshes,
      posts: () => calls.filter((call) => call.method === 'POST'),
      gets: () => calls.filter((call) => call.method === 'GET'),
      click: (scope: Element, label: string) =>
         press(
            [...scope.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === label),
            label,
         ),
      open: () => press(trigger(), 'Activity'),
      until: async (check: () => boolean, label: string) => {
         for (let attempt = 0; attempt < 300; attempt++) {
            if (check()) return;
            await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
         }
         throw new Error(`Timed out waiting for ${label}: ${text()}`);
      },
      cleanup: async () => {
         await act(async () => root.unmount());
         client.clear();
         dom.window.close();
         for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete (globalThis as any)[key];
      },
   };
}
const list = (items: unknown[]) => ({ status: 200, body: { success: true, result: { items } } });

test('the Activity button counts server work and says when it waits for a backup', async () => {
   let items: unknown[] = [paused, indexing];
   const view = await render(() => list(items));
   try {
      await view.until(() => view.trigger().textContent === 'Activity · 2 running · waiting for backup', 'button text');
      assert.equal(view.gets()[0].url.href, 'https://example.internal/api/activity');
      assert.equal(view.text().includes('Server work'), false);

      items = [indexing];
      await view.open();
      await view.until(() => view.trigger().textContent === 'Activity · 1 running', 'count without paused work');
      // Opening also refreshes the exports of this session owner.
      assert.equal(view.refreshes(), 1);
      await view.open();
      assert.equal(view.refreshes(), 2);
   } finally {
      await view.cleanup();
   }
});

test('an idle server shows a plain Activity button and says nothing is running', async () => {
   const view = await render(() => list([]));
   try {
      await view.until(() => view.gets().length === 1 && !view.text().includes('·'), 'idle');
      assert.equal(view.trigger().textContent, 'Activity');
      await view.open();
      await view.until(() => view.text().includes('Nothing is running on the server.'), 'empty list');
      assert.match(view.text(), /Backups come first/);
      assert.match(view.text(), /No admitted exports found for this session owner\./);
      assert.equal(view.refreshes(), 1);
   } finally {
      await view.cleanup();
   }
});

test('opening lists each activity with its plan, progress and only the actions it allows', async () => {
   const view = await render(() => list([paused, indexing, replication, held]));
   try {
      await view.until(() => view.trigger().textContent === 'Activity · 4 running · waiting for backup', 'button text');
      const before = view.gets().length;
      await view.open();
      // Opening asks the server again instead of trusting the last answer.
      await view.until(() => view.gets().length > before, 'refetch on open');
      assert.ok(view.text().includes('Server work'));

      const minio = view.entry('MinIO object list');
      assert.equal(minio.querySelector('strong')!.textContent, 'MinIO object list · example-bucket');
      assert.match(minio.textContent!, /Waiting for backup/);
      assert.doesNotMatch(minio.textContent!, /Running/);
      assert.match(minio.textContent!, /Example app · backup backup-01 · 2 min/);
      assert.match(minio.textContent!, /Paused at batch 2 of 9/);
      assert.deepEqual(view.labels(minio), ['Run now', 'Stop…']);

      // Run now is offered only to paused work.
      const browse = view.entry('Browse index');
      assert.equal(browse.querySelector('strong')!.textContent, 'Browse index');
      assert.match(browse.textContent!, /Running/);
      assert.doesNotMatch(browse.textContent!, /Waiting for backup/);
      assert.match(browse.textContent!, /Example database · backup backup-02 · 1 h 3 min/);
      assert.match(browse.textContent!, /120,000 entries indexed/);
      assert.deepEqual(view.labels(browse), ['Stop…']);

      // Work the server does not let a person stop shows no actions.
      const mirror = view.entry('Replication to example.internal');
      assert.match(mirror.textContent!, /Unknown plan · less than a minute/);
      assert.doesNotMatch(mirror.textContent!, /backup null/);
      assert.match(mirror.textContent!, /12 of 40 packs/);
      assert.match(mirror.textContent!, /Run now: backups do not pause this\./);
      assert.deepEqual(view.labels(mirror), []);

      const catalog = view.entry('Attachment list');
      assert.equal(catalog.querySelector('strong')!.textContent, 'Attachment list');
      assert.match(catalog.textContent!, /Waiting for backup/);
      // The summary counts paused work apart from running work.
      assert.match(view.text(), /2 running on the server/);
      assert.match(view.text(), /2 waiting for backup/);
      assert.deepEqual(view.labels(catalog), []);
      assert.equal(view.posts().length, 0);
   } finally {
      await view.cleanup();
   }
});

test('Stop asks for confirmation, then stops that activity and refreshes the list', async () => {
   let release!: () => void;
   const gate = new Promise<void>((resolve) => {
      release = resolve;
   });
   let items: unknown[] = [paused, indexing];
   const view = await render(async (url, method) => {
      if (method === 'POST') {
         await gate;
         items = [indexing];
         return { status: 200, body: { success: true, result: { done: true } } };
      }
      return list(items);
   });
   try {
      await view.open();
      await view.until(() => view.text().includes('Paused at batch 2 of 9'), 'list');
      await view.click(view.entry('MinIO object list'), 'Stop…');
      const minio = view.entry('MinIO object list');
      assert.match(minio.textContent!, /Stop this\? Its progress so far is discarded\./);
      // Confirming hides Run now and leaves the other activity alone.
      assert.deepEqual(view.labels(minio), ['Stop', 'Keep running']);
      assert.deepEqual(view.labels(view.entry('Browse index')), ['Stop…']);
      await view.click(minio, 'Keep running');
      assert.deepEqual(view.labels(view.entry('MinIO object list')), ['Run now', 'Stop…']);
      assert.equal(view.posts().length, 0);

      await view.click(view.entry('MinIO object list'), 'Stop…');
      await view.click(view.entry('MinIO object list'), 'Stop');
      await view.until(() => view.posts().length === 1, 'stop request');
      const pending = view.labels(view.entry('MinIO object list'));
      assert.deepEqual(pending, ['Stopping…', 'Keep running']);
      assert.ok([...view.entry('MinIO object list').querySelectorAll('button')].every((button) => button.disabled));
      const gets = view.gets().length;
      release();
      await view.until(() => !view.text().includes('MinIO object list'), 'stopped activity gone');
      assert.ok(view.gets().length > gets);
      assert.equal(view.posts()[0].url.pathname, '/api/activity/minio%3Abackup-01_example-bucket/stop');
      assert.equal(view.posts().length, 1);
      await view.until(() => view.trigger().textContent === 'Activity · 1 running', 'count after stop');
   } finally {
      await view.cleanup();
   }
});

test('Run now lets a paused read continue', async () => {
   let items: unknown[] = [paused];
   const view = await render((url, method) => {
      if (method === 'POST') {
         items = [{ ...paused, state: 'running', runNow: true, progress: 'Restoring batch 2 of 9' }];
         return { status: 200, body: { success: true, result: { done: true } } };
      }
      return list(items);
   });
   try {
      await view.open();
      await view.until(() => view.text().includes('Paused at batch 2 of 9'), 'list');
      await view.click(view.entry('MinIO object list'), 'Run now');
      await view.until(() => view.text().includes('Restoring batch 2 of 9'), 'running again');
      assert.deepEqual(
         view.posts().map((call) => call.url.pathname),
         ['/api/activity/minio%3Abackup-01_example-bucket/run-now'],
      );
      const minio = view.entry('MinIO object list');
      assert.equal(minio.querySelector('strong')!.textContent, 'MinIO object list · example-bucket');
      assert.doesNotMatch(minio.textContent!, /Waiting for backup/);
      assert.match(minio.textContent!, /Run now: backups do not pause this\./);
      assert.deepEqual(view.labels(minio), ['Stop…']);
      await view.until(() => view.trigger().textContent === 'Activity · 1 running', 'not waiting any more');
   } finally {
      await view.cleanup();
   }
});

test('a refused action and an unavailable list show the server message', async () => {
   let listing: { status: number; body: unknown } = list([paused]);
   const view = await render((url, method) =>
      method === 'POST' ? { status: 409, body: { success: false, error: 'This activity already finished.' } } : listing,
   );
   try {
      await view.open();
      await view.until(() => view.text().includes('Paused at batch 2 of 9'), 'list');
      await view.click(view.entry('MinIO object list'), 'Stop…');
      await view.click(view.entry('MinIO object list'), 'Stop');
      await view.until(() => view.text().includes('This activity already finished.'), 'action error');
      const alerts = () => [...view.body().querySelectorAll('[role="alert"]')].map((value) => value.textContent);
      assert.deepEqual(alerts(), ['This activity already finished.']);
      // A failed stop keeps the confirmation, so it can be retried or kept.
      assert.deepEqual(view.labels(view.entry('MinIO object list')), ['Stop', 'Keep running']);

      listing = { status: 503, body: { success: false, error: 'Server activity is paused for maintenance.' } };
      await view.click(view.entry('MinIO object list'), 'Keep running');
      await view.click(view.entry('MinIO object list'), 'Run now');
      await view.until(() => view.text().includes('Server activity is paused for maintenance.'), 'list error');
      assert.deepEqual(alerts(), ['Server activity is paused for maintenance.', 'This activity already finished.']);
      assert.doesNotMatch(view.text(), /Nothing is running on the server/);

      // An answer that cannot be verified is refused, not shown.
      listing = list([{ ...paused, label: 'Example\napp' }]);
      await view.open();
      await view.until(() => view.text().includes('Server activity could not be verified. Retry shortly.'), 'unverified list');
      assert.doesNotMatch(view.text(), /Example\napp/);
   } finally {
      await view.cleanup();
   }
});

test('finished exports never count as running and stay folded under earlier exports', async () => {
   const hour = 3_600_000;
   const job = (id: string, state: string, createdAt: number, extra: Record<string, unknown> = {}) => ({
      backupId: `backup-${id}`,
      planId: 'plan-01',
      job: { id: `job-${id}`, mode: 'full', state, createdAt, totalBytes: 124 * 1024 ** 2, cleanupPending: false, ...extra },
   });
   const now = Date.now();
   const jobs = [
      job('failed', 'failed', now - 30 * hour),
      job('expired', 'expired', now - 20 * hour),
      job('stale', 'ready', now - 10 * hour, { expiresAt: now - hour }),
      job('ready', 'ready', now - 2 * hour, { expiresAt: now + hour }),
   ];
   const view = await render(() => list([]), jobs);
   try {
      // The old button read "Activity · 4" for history alone.
      await view.until(() => view.gets().length === 1, 'first list');
      assert.equal(view.trigger().textContent, 'Activity');
      await view.open();
      await view.until(() => view.text().includes('Nothing is running on the server.'), 'empty list');
      assert.match(view.text(), /0 exports in progress/);

      const shown = () => [...view.body().querySelectorAll('li strong')].length;
      assert.equal(shown(), 1);
      assert.match(view.text(), /Backup backup-ready/);
      assert.match(view.text(), /Ready — server archive verified/);
      assert.doesNotMatch(view.text(), /backup-failed|backup-expired|backup-stale/);

      await view.click(view.body(), 'Show earlier exports (3)');
      assert.equal(shown(), 4);
      const order = [...view.body().querySelectorAll('li button')].map((button) => button.textContent!.match(/Backup (backup-\w+)/)![1]);
      // Newest first, the current export above the history.
      assert.deepEqual(order, ['backup-ready', 'backup-stale', 'backup-expired', 'backup-failed']);
      assert.match(view.text(), /Failed/);
      assert.match(view.text(), /Expired/);
      assert.match(view.text(), /keeps at most 64/);

      await view.click(view.body(), 'Hide earlier exports');
      assert.equal(shown(), 1);
      assert.equal(view.posts().length, 0);
   } finally {
      await view.cleanup();
   }
});

test('a running export and one waiting for cleanup count as running and stay in view', async () => {
   const now = Date.now();
   const jobs = [
      {
         backupId: 'backup-up',
         planId: 'plan-01',
         job: { id: 'job-up', mode: 'regular-files', state: 'uploading', createdAt: now - 60_000, cleanupPending: false },
      },
      {
         backupId: 'backup-clean',
         planId: 'plan-01',
         job: { id: 'job-clean', mode: 'full', state: 'failed', createdAt: now - 120_000, cleanupPending: true },
      },
   ];
   const view = await render(() => list([]), jobs);
   try {
      await view.until(() => view.trigger().textContent === 'Activity · 2 running', 'button text');
      await view.open();
      await view.until(() => view.text().includes('Nothing is running on the server.'), 'empty list');
      assert.match(view.text(), /2 exports in progress/);
      assert.match(view.text(), /Regular files only/);
      assert.match(view.text(), /Uploading/);
      assert.match(view.text(), /Cleanup pending/);
      assert.doesNotMatch(view.text(), /Show earlier exports/);
   } finally {
      await view.cleanup();
   }
});

test('a long list of server work pages five at a time and keeps a valid page when it shrinks', async () => {
   const many = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
         ...indexing,
         id: `recovery:index-${String(index + 1).padStart(2, '0')}`,
         label: `Browse index ${index + 1}`,
         backupId: `backup-${index + 1}`,
      }));
   let items: unknown[] = many(23);
   const view = await render(() => list(items));
   try {
      await view.until(() => view.trigger().textContent === 'Activity · 23 running', 'button text');
      await view.open();
      const pager = () => view.body().querySelector('nav[aria-label="Server work pages"]');
      const cards = () => [...view.body().querySelectorAll('li strong')].map((value) => value.textContent);
      const button = (label: string) => [...pager()!.querySelectorAll<HTMLButtonElement>('button')].find((value) => value.textContent === label)!;
      await view.until(() => !!pager(), 'pager');
      // The summary still counts every activity.
      assert.match(view.text(), /23 running on the server/);
      assert.deepEqual(cards(), ['Browse index 1', 'Browse index 2', 'Browse index 3', 'Browse index 4', 'Browse index 5']);
      assert.match(pager()!.textContent!, /1–5 of 23/);
      assert.match(pager()!.textContent!, /Page 1 of 5/);
      assert.equal(button('Previous').disabled, true);

      await view.click(pager()!, 'Next');
      assert.deepEqual([cards()[0], cards().length], ['Browse index 6', 5]);
      await view.click(pager()!, 'Previous');
      assert.equal(cards()[0], 'Browse index 1');
      for (let page = 1; page < 5; page++) await view.click(pager()!, 'Next');
      assert.deepEqual(cards(), ['Browse index 21', 'Browse index 22', 'Browse index 23']);
      assert.match(pager()!.textContent!, /21–23 of 23/);
      assert.equal(button('Next').disabled, true);

      // Work finishes while the last page is open: the list shows what is left, without a pager.
      items = many(4);
      // Pressing the floating button again asks the server now instead of waiting for the next poll.
      await view.open();
      await view.until(() => cards().length === 4 && !pager(), 'shrunk list');
      assert.equal(cards()[0], 'Browse index 1');
      assert.equal(view.posts().length, 0);
   } finally {
      await view.cleanup();
   }
});

test('earlier exports page five at a time', async () => {
   const now = Date.now();
   const jobs = Array.from({ length: 25 }, (_, index) => ({
      backupId: `backup-old${String(index + 1).padStart(2, '0')}`,
      planId: 'plan-01',
      job: { id: `job-old${index + 1}`, mode: 'full', state: 'failed', createdAt: now - (index + 1) * 60_000, cleanupPending: false },
   }));
   const view = await render(() => list([]), jobs);
   try {
      await view.open();
      await view.until(() => view.text().includes('Nothing is running on the server.'), 'empty list');
      assert.equal(view.body().querySelector('nav[aria-label="Export pages"]'), null);
      await view.click(view.body(), 'Show earlier exports (25)');
      const pager = () => view.body().querySelector('nav[aria-label="Earlier export pages"]')!;
      assert.equal(view.body().querySelectorAll('li').length, 5);
      assert.match(pager().textContent!, /1–5 of 25/);
      for (let page = 1; page < 5; page++) await view.click(pager(), 'Next');
      assert.equal(view.body().querySelectorAll('li').length, 5);
      assert.match(view.text(), /Backup backup-old21/);
      assert.doesNotMatch(view.text(), /Backup backup-old20/);
      assert.match(pager().textContent!, /21–25 of 25/);
      assert.match(pager().textContent!, /Page 5 of 5/);
      // Folding the list and opening it again keeps the page.
      await view.click(view.body(), 'Hide earlier exports');
      await view.click(view.body(), 'Show earlier exports (25)');
      assert.match(pager().textContent!, /Page 5 of 5/);
   } finally {
      await view.cleanup();
   }
});

const agentBackup = {
   backupId: 'backup-07',
   plan: { id: 'plan-07', name: 'Example filestore' },
   source: 'app-01',
   local: false,
   state: 'running',
   stage: 'backing-up',
   attempt: 1,
   files: 24_376,
   bytes: 25_459_520_000,
   totalFiles: 24_376,
   totalBytes: 25_459_520_000,
   elapsedMs: 240_000,
};
const localBackup = {
   ...agentBackup,
   backupId: 'backup-08',
   plan: { id: 'plan-08', name: 'Example local share' },
   source: null,
   local: true,
   files: 0,
   bytes: 0,
   elapsedMs: 30_000,
};
const queuedBackup = {
   ...agentBackup,
   backupId: 'backup-09',
   plan: { id: 'plan-09', name: 'Example database dump' },
   source: 'db-01',
   state: 'queued',
   stage: 'queued',
   attempt: 2,
   files: 0,
   bytes: 0,
};
const withBackups = (backups: unknown, items: unknown[] = []) => ({
   status: 200,
   body: { success: true, result: { items, replication: [], backups } },
});
const backupRows = (view: Awaited<ReturnType<typeof render>>) => [...view.body().querySelectorAll('section[aria-labelledby="activity-backups"] li')];

test('the Backups section lists backups in progress read only, with a link to each plan (docs/ACTIVITY_RUNNING_BACKUPS.md)', async () => {
   const view = await render(() => withBackups([agentBackup, localBackup, queuedBackup], [held]));
   try {
      // Running backups count as running work, a backup waiting for its Agent as queued.
      await view.until(() => view.trigger().textContent === 'Activity · 3 running · 1 queued · waiting for backup', 'button text');
      await view.open();
      await view.until(() => backupRows(view).length === 3, 'backup rows');
      assert.match(view.text(), /2 backups running, 1 queued/);
      assert.match(view.text(), /0 plans queued for replication/);
      assert.match(view.text(), /To follow or cancel a backup, open its plan\./);

      const [agent, local, queued] = backupRows(view);
      assert.equal(agent.querySelector('strong')!.textContent, 'Example filestore');
      assert.match(agent.textContent!, /Running/);
      assert.match(agent.textContent!, /app-01 · backup backup-07 · 4 min/);
      assert.match(agent.textContent!, /Backing up · 24,376 files · 23\.7 GiB processed/);
      assert.doesNotMatch(agent.textContent!, /attempt/);

      assert.match(local.textContent!, /This server · backup backup-08 · less than a minute/);
      // No counter yet: only the stage.
      assert.match(local.textContent!, /Backing up(?! ·)/);
      assert.doesNotMatch(local.textContent!, /files/);

      assert.match(queued.textContent!, /Queued/);
      assert.match(queued.textContent!, /db-01 · backup backup-09/);
      assert.match(queued.textContent!, /Queued — waiting for agent · attempt 2/);

      // Read only: a link to the plan page, no button and no request that changes anything.
      for (const row of [agent, local, queued]) assert.deepEqual(view.labels(row), []);
      assert.deepEqual(
         [agent, local, queued].map((row) => row.querySelector('a')!.getAttribute('href')),
         ['/plan/plan-07', '/plan/plan-08', '/plan/plan-09'],
      );
      assert.equal(view.posts().length, 0);
      // The Backups section comes before Server work.
      const headings = [...view.body().querySelectorAll('h3')].map((heading) => heading.textContent?.trim());
      assert.ok(headings.indexOf('Backups') < headings.indexOf('Server work'), headings.join(', '));
   } finally {
      await view.cleanup();
   }
});

test('a backup of an unknown plan or source, and many backups, are still shown', async () => {
   const many = Array.from({ length: 7 }, (_, index) => ({
      ...agentBackup,
      backupId: `backup-1${index}`,
      plan: { id: `plan-1${index}`, name: `Example plan ${index + 1}` },
   }));
   const view = await render(() => withBackups([{ ...agentBackup, plan: null, source: null, local: false, backupId: 'backup-gone' }, ...many]));
   try {
      await view.open();
      await view.until(() => backupRows(view).length === 5, 'first page');
      const [gone] = backupRows(view);
      assert.equal(gone.querySelector('strong')!.textContent, 'Unknown plan');
      assert.match(gone.textContent!, /Unknown source · backup backup-gone/);
      assert.equal(gone.querySelector('a'), null);
      const pager = view.body().querySelector('nav[aria-label="Backup pages"]')!;
      assert.match(pager.textContent!, /1–5 of 8/);
      await view.click(pager, 'Next');
      assert.deepEqual(
         backupRows(view).map((row) => row.querySelector('strong')!.textContent),
         ['Example plan 5', 'Example plan 6', 'Example plan 7'],
      );
   } finally {
      await view.cleanup();
   }
});

test('no backup, an older server and unreadable backups are explained, and the rest of the panel still shows', async () => {
   let answer: { status: number; body: unknown } = withBackups([]);
   const view = await render(() => answer);
   const alerts = () => [...view.body().querySelectorAll('[role="alert"]')].map((value) => value.textContent);
   try {
      await view.open();
      await view.until(() => view.text().includes('No backup is running.'), 'no backup');
      assert.match(view.text(), /0 backups running/);
      assert.equal(view.trigger().textContent, 'Activity');

      // An older server sends no backups: none are shown, without an error.
      answer = list([indexing]);
      await view.open();
      await view.until(() => view.trigger().textContent === 'Activity · 1 running', 'older server');
      assert.match(view.text(), /No backup is running\./);
      assert.deepEqual(alerts(), []);

      answer = withBackups(null, [indexing]);
      await view.open();
      await view.until(() => view.text().includes('The backups in progress could not be read.'), 'unreadable backups');
      assert.doesNotMatch(view.text(), /No backup is running/);
      assert.match(view.entry('Browse index').textContent!, /120,000 entries indexed/);

      // One backup that cannot be verified refuses the whole answer.
      answer = withBackups([{ ...agentBackup, stage: 'rm -rf /' }], [indexing]);
      await view.open();
      await view.until(() => view.text().includes('Server activity could not be verified. Retry shortly.'), 'unverified backups');
      assert.doesNotMatch(view.text(), /rm -rf/);
   } finally {
      await view.cleanup();
   }
});

const running = { ...replication, plan: { id: 'plan-01', name: 'Example app' }, backupId: 'backup-01' };
const queueEntry = (name: string, id: string, patch: Record<string, unknown> = {}) => ({
   plan: { id, name },
   state: 'waiting',
   pending: 1,
   running: 0,
   uncertain: 0,
   position: null,
   waitingMs: 3_600_000,
   pausedMs: null,
   destinations: ['Replica SFTP'],
   ...patch,
});
const copying = queueEntry('Example app', 'plan-01', { state: 'copying', running: 1, pending: 17 });
const next = queueEntry('Example files', 'plan-02', { position: 1, pending: 2 });
const second = queueEntry('Example database', 'plan-03', { position: 2, destinations: [] });
const pausedPlan = queueEntry('Example archive', 'plan-04', { state: 'paused', pending: 18, waitingMs: null, pausedMs: 7_200_000 });
const overview = (items: unknown[], replication: unknown) => ({ status: 200, body: { success: true, result: { items, replication } } });

test('the replication queue shows every plan with its place in line, and the button counts queued plans', async () => {
   const view = await render(() => overview([running], [copying, next, second, pausedPlan]));
   try {
      await view.until(() => view.trigger().textContent === 'Activity · 1 running · 2 queued', 'button text');
      await view.open();
      await view.until(() => view.text().includes('Replication queue'), 'queue section');
      assert.match(view.text(), /2 plans queued for replication/);

      const rows = [...view.body().querySelectorAll('section[aria-labelledby="activity-replication"] li')];
      assert.deepEqual(
         rows.map((row) => row.querySelector('strong')!.textContent),
         ['Example app', 'Example files', 'Example database', 'Example archive'],
      );
      assert.match(rows[0].textContent!, /Copying/);
      assert.match(rows[0].textContent!, /Copying now · 17 more copies waiting · to Replica SFTP/);
      assert.deepEqual(view.labels(rows[0]), ['Pause replication…']);
      assert.match(rows[1].textContent!, /Next in line/);
      assert.match(rows[1].textContent!, /2 copies waiting for 1 h 0 min · to Replica SFTP/);
      assert.match(rows[1].textContent!, /Runs next, when the current copy finishes or its turn ends\./);
      assert.deepEqual(view.labels(rows[1]), ['Pause replication']);
      assert.match(rows[2].textContent!, /#2 in line/);
      assert.match(rows[2].textContent!, /1 copy waiting for 1 h 0 min/);
      assert.doesNotMatch(rows[2].textContent!, / · to /);
      assert.match(rows[2].textContent!, /Waits for 1 plan ahead of it\./);
      assert.match(rows[3].textContent!, /Paused/);
      assert.match(rows[3].textContent!, /Paused 2 h 0 min ago · 18 copies waiting · to Replica SFTP/);
      assert.deepEqual(view.labels(rows[3]), ['Resume replication']);

      // The running copy in Server work can be paused too.
      assert.deepEqual(view.labels(view.entry('Replication to example.internal')), ['Pause replication…']);
      assert.equal(view.posts().length, 0);
   } finally {
      await view.cleanup();
   }
});

test('Pause and Resume use the plan actions; pausing a running copy asks first', async () => {
   let queue: unknown[] = [copying, next, pausedPlan];
   const view = await render((url, method) => {
      if (method === 'POST') {
         if (url.pathname.endsWith('/replication-pause') && url.pathname.includes('plan-02'))
            queue = [copying, { ...next, state: 'paused', position: null, pausedMs: 0 }, pausedPlan];
         return {
            status: 200,
            body: {
               success: true,
               message: url.pathname.endsWith('/replication-resume') ? 'Replication resumed.' : 'Replication paused.',
            },
         };
      }
      return overview([running], queue);
   });
   const row = (name: string) =>
      [...view.body().querySelectorAll('section[aria-labelledby="activity-replication"] li')].find(
         (value) => value.querySelector('strong')?.textContent === name,
      )!;
   try {
      await view.open();
      await view.until(() => view.text().includes('Next in line'), 'queue');

      // A waiting plan pauses at once.
      await view.click(row('Example files'), 'Pause replication');
      await view.until(() => view.posts().length === 1, 'pause request');
      assert.equal(view.posts()[0].url.pathname, '/api/plans/plan-02/action/replication-pause');
      await view.until(() => view.labels(row('Example files')).includes('Resume replication'), 'paused row');
      assert.ok([...view.body().querySelectorAll('[role="status"]')].some((value) => value.textContent === 'Replication paused.'));

      // A paused plan resumes.
      await view.click(row('Example archive'), 'Resume replication');
      await view.until(() => view.posts().length === 2, 'resume request');
      assert.equal(view.posts()[1].url.pathname, '/api/plans/plan-04/action/replication-resume');

      // A running copy stops when paused, so it asks first, and can be kept.
      await view.click(row('Example app'), 'Pause replication…');
      assert.match(row('Example app').textContent!, /Pause\? The running copy stops and continues from its recorded data on Resume\./);
      assert.deepEqual(view.labels(row('Example app')), ['Pause', 'Keep copying']);
      // The card in Server work keeps its own confirmation.
      assert.deepEqual(view.labels(view.entry('Replication to example.internal')), ['Pause replication…']);
      await view.click(row('Example app'), 'Keep copying');
      assert.equal(view.posts().length, 2);
      await view.click(view.entry('Replication to example.internal'), 'Pause replication…');
      await view.click(view.entry('Replication to example.internal'), 'Pause');
      await view.until(() => view.posts().length === 3, 'pause running copy');
      assert.equal(view.posts()[2].url.pathname, '/api/plans/plan-01/action/replication-pause');
   } finally {
      await view.cleanup();
   }
});

test('a refused pause, an unreadable queue and an uncertain copy are explained', async () => {
   let queue: unknown = [next];
   const view = await render((url, method) =>
      method === 'POST'
         ? { status: 409, body: { success: false, error: 'Finish or cancel the replica promotion of this plan before pausing its replication.' } }
         : overview([], queue),
   );
   const alerts = () => [...view.body().querySelectorAll('[role="alert"]')].map((value) => value.textContent);
   try {
      await view.open();
      await view.until(() => view.text().includes('Next in line'), 'queue');
      await view.click(view.entry('Example files'), 'Pause replication');
      await view.until(() => view.text().includes('replica promotion'), 'refusal');
      assert.deepEqual(alerts(), ['Finish or cancel the replica promotion of this plan before pausing its replication.']);
      assert.deepEqual(view.labels(view.entry('Example files')), ['Pause replication']);

      queue = null;
      await view.open();
      await view.until(() => view.text().includes('The replication queue could not be read.'), 'unreadable queue');
      // The rest of the panel still shows.
      assert.match(view.text(), /Nothing is running on the server\./);
      assert.doesNotMatch(view.text(), /No replica copy is waiting/);

      queue = [queueEntry('Example files', 'plan-02', { state: 'uncertain', pending: 2, uncertain: 1 })];
      await view.open();
      await view.until(() => view.text().includes('is uncertain'), 'uncertain copy');
      assert.ok(
         alerts().includes(
            'No replica copy runs: a copy of Example files is uncertain. Ask an administrator to review it; the other plans wait until then.',
         ),
      );
      assert.match(view.entry('Example files').textContent!, /1 copy uncertain · 2 copies waiting/);

      queue = [];
      await view.open();
      await view.until(() => view.text().includes('No replica copy is waiting.'), 'empty queue');
      assert.equal(view.trigger().textContent, 'Activity');
   } finally {
      await view.cleanup();
   }
});
