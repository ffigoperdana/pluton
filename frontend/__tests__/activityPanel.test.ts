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

async function render(answer: (url: URL, method: string) => Answer) {
   const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.internal/' });
   const globals = ['window', 'document', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT', 'fetch', '__exportActivity'];
   const previous = globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
   const calls: Call[] = [];
   let refreshes = 0;
   const exportActivity = {
      jobs: [],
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
   const labels = (scope: Element) => [...scope.querySelectorAll('button')].map((button) => button.textContent);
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
            [...scope.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === label),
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
      await view.click(view.body(), 'Check exports');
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
      assert.equal(minio.querySelector('strong')!.textContent, 'MinIO object list · example-bucket · waiting for backup');
      assert.match(minio.textContent!, /Example app · backup backup-01 · 2 min/);
      assert.match(minio.textContent!, /Paused at batch 2 of 9/);
      assert.deepEqual(view.labels(minio), ['Run now', 'Stop…']);

      // Run now is offered only to paused work.
      const browse = view.entry('Browse index');
      assert.equal(browse.querySelector('strong')!.textContent, 'Browse index');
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
      assert.match(catalog.querySelector('strong')!.textContent!, /waiting for backup$/);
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
