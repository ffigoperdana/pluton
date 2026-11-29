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

async function load() {
   const output = await backendRequire('esbuild').build({
      entryPoints: [fileURLToPath(new URL('../src/components/Plan/SnapshotViewer/MinioObjectsView.tsx', import.meta.url))],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      jsx: 'automatic',
      write: false,
      external: ['react', 'react/jsx-runtime', 'react-dom', '@tanstack/react-query'],
      plugins: [
         {
            name: 'minio-view-boundaries',
            setup(builder: any) {
               const stub = (filter: RegExp, contents: string) => builder.onLoad({ filter }, () => ({ contents, loader: 'js' }));
               stub(/\.scss$/, 'export default {};');
               stub(/[\\/]utils[\\/]constants\.ts$/, 'export const API_URL="https://example.internal/api";');
               stub(/[\\/]utils[\\/]helpers\.ts$/, 'export const formatBytes=value=>`${value} B`;');
               stub(/[\\/]Icon\.tsx$/, 'export default ()=>null;');
            },
         },
      ],
   });
   const module = { exports: {} as any };
   const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
   Object.defineProperty(globalThis, 'window', { value: {}, configurable: true });
   try {
      new Function('require', 'module', 'exports', output.outputFiles[0].text)(require, module, module.exports);
   } finally {
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else delete (globalThis as any).window;
   }
   return module.exports.default;
}
const MinioObjectsView = await load();

const DATA = '/srv/example-app/minio';
const dataDirs = [
   {
      path: DATA,
      format: 'xl-single',
      drives: 1,
      supported: true,
      bucketsTruncated: false,
      buckets: [{ name: 'example-bucket', objects: 348_834, metadataBytes: 3_610_000, legacyObjects: 0 }],
   },
];
type Call = { url: URL; method: string };

async function render(answer: (url: URL, method: string) => { status: number; body: unknown }) {
   const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.internal/' });
   const globals = ['window', 'document', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT', 'fetch'];
   const previous = globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
   const calls: Call[] = [];
   const fetch = async (input: unknown, options?: { method?: string }) => {
      const url = new URL(String(input));
      const method = options?.method || 'GET';
      calls.push({ url, method });
      const { status, body } = answer(url, method);
      return new Response(JSON.stringify(body), { status });
   };
   for (const key of globals)
      Object.defineProperty(globalThis, key, {
         configurable: true,
         writable: true,
         value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : key === 'fetch' ? fetch : (dom.window as any)[key],
      });
   const client = new QueryClient();
   const { createRoot } = require('react-dom/client');
   const root = createRoot(dom.window.document.getElementById('root'));
   await act(async () =>
      root.render(React.createElement(QueryClientProvider, { client }, React.createElement(MinioObjectsView, { backupId: 'backup-01', dataDirs }))),
   );
   const text = () => dom.window.document.body.textContent || '';
   return {
      calls,
      text,
      gets: () => calls.filter((call) => call.method === 'GET'),
      click: async (label: string) => {
         const button = [...dom.window.document.querySelectorAll<HTMLButtonElement>('button')].find((value) => value.textContent === label);
         assert.ok(button, `button ${label}`);
         await act(async () => button.click());
      },
      until: async (check: () => boolean, label: string) => {
         for (let attempt = 0; attempt < 300; attempt++) {
            if (check()) return;
            await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
         }
         throw new Error(`Timed out waiting for ${label}: ${text()}`);
      },
      settle: (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms))),
      cleanup: async () => {
         await act(async () => root.unmount());
         client.clear();
         dom.window.close();
         for (const [key, descriptor] of previous) descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete (globalThis as any)[key];
      },
   };
}

const indexing = {
   success: true,
   result: {
      status: 'indexing',
      retryAfterMs: 20,
      progress: {
         phase: 'metadata-restore',
         metadataFiles: 348_834,
         metadataBytes: 3_610_000,
         parsed: 0,
         batch: 1,
         batches: 9,
         indexedEntries: 0,
         elapsedMs: 5,
      },
   },
};

test('cancels a bucket list after confirmation, stops polling and lists again only on request', async () => {
   const view = await render((url, method) =>
      method === 'POST' ? { status: 200, body: { success: true, result: { cancelled: true } } } : { status: 202, body: indexing },
   );
   try {
      await view.until(() => view.text().includes('batch 1 of 9'), 'progress');
      // Cancel asks first; keeping the list sends nothing.
      await view.click('Cancel');
      assert.match(view.text(), /Stop listing this bucket\? The metadata restored so far is discarded\./);
      await view.click('Keep listing');
      assert.equal(
         view.calls.some((call) => call.method === 'POST'),
         false,
      );
      await view.click('Cancel');
      await view.click('Stop listing');
      await view.until(() => view.text().includes('Listing this bucket was cancelled.'), 'cancelled state');
      const [post] = view.calls.filter((call) => call.method === 'POST');
      assert.equal(post.url.pathname, '/api/backups/backup-01/minio/objects/cancel');
      assert.deepEqual(Object.fromEntries(post.url.searchParams), { dataDir: DATA, bucket: 'example-bucket' });

      // No poll after the cancellation: a waiting list is never started.
      const polls = view.gets().length;
      await view.settle(150);
      assert.equal(view.gets().length, polls);

      await view.click('List again');
      await view.until(() => view.gets().length > polls, 'a new list request');
      assert.equal(view.gets()[polls].url.searchParams.get('retry'), 'true');
      assert.match(view.text(), /batch 1 of 9/);
   } finally {
      await view.cleanup();
   }
});

test('pages through all folders of a level, then its objects', async () => {
   const folders = (from: number) =>
      Array.from({ length: 100 }, (_, index) => ({ prefix: `f${String(from + index).padStart(3, '0')}/`, objects: 3 }));
   const view = await render((url) => {
      const offset = Number(url.searchParams.get('offset'));
      return {
         status: 200,
         body: {
            success: true,
            result: {
               status: 'ready',
               dataDir: DATA,
               bucket: 'example-bucket',
               prefix: '',
               counts: { objects: 752, deleted: 0, unsupported: 0, versions: 752, bytes: 1 },
               folders: folders(offset),
               folderTotal: 250,
               total: 2,
               offset,
               limit: 100,
               nextOffset: offset + 100,
               items: [],
            },
         },
      };
   });
   try {
      await view.until(() => view.text().includes('1–100 of 252 (250 folders, 2 objects)'), 'first page');
      assert.match(view.text(), /f000\//);
      assert.doesNotMatch(view.text(), /Only the first/);
      await view.click('Next');
      await view.until(() => view.text().includes('101–200 of 252'), 'second page');
      assert.match(view.text(), /f150\//);
      assert.equal(view.gets().at(-1)!.url.searchParams.get('offset'), '100');
   } finally {
      await view.cleanup();
   }
});

const progress = (phase: string, batch?: number) => ({
   success: true,
   result: {
      status: 'indexing',
      retryAfterMs: 20,
      progress: {
         phase,
         metadataFiles: 348_834,
         metadataBytes: 3_610_000,
         parsed: 0,
         ...(batch ? { batch, batches: 9 } : {}),
         indexedEntries: 0,
         elapsedMs: 5,
      },
   },
});

test('a list held for a backup offers Run now, and every later request asks to run now', async () => {
   const view = await render((url) => ({
      status: 202,
      body: url.searchParams.get('runNow') === 'true' ? progress('metadata-restore', 2) : progress('backup-priority', 2),
   }));
   try {
      await view.until(() => view.text().includes('Listing continues with batch 2 of 9 once it ends.'), 'paused progress');
      assert.match(view.text(), /Backups come first: this list waits while a backup or replication uses the same storage server\./);
      assert.equal(
         view.gets().some((call) => call.url.searchParams.has('runNow')),
         false,
      );
      // Cancel asks first and hides Run now meanwhile.
      await view.click('Cancel');
      assert.doesNotMatch(view.text(), /Run now/);
      await view.click('Keep listing');

      const before = view.gets().length;
      await view.click('Run now');
      await view.until(() => view.text().includes('batch 2 of 9: 348,834 xl.meta files'), 'running progress');
      const after = view.gets().slice(before);
      assert.ok(after.length > 0);
      for (const call of after) {
         assert.equal(call.url.pathname, '/api/backups/backup-01/minio/objects');
         assert.equal(call.url.searchParams.get('runNow'), 'true');
         assert.equal(call.url.searchParams.get('bucket'), 'example-bucket');
      }
      assert.doesNotMatch(view.text(), /Run now|Backups come first/);
      // Later requests for the same bucket keep asking to run now, so a later backup does not pause the list again.
      const requests = view.gets().length;
      const versions = document.querySelector<HTMLSelectElement>('select[aria-label="Versions"]')!;
      await act(async () => {
         versions.value = 'all';
         versions.dispatchEvent(new window.Event('change', { bubbles: true }));
      });
      await view.until(() => view.gets().some((call, index) => index >= requests && call.url.searchParams.get('versions') === 'all'), 'all versions');
      assert.ok(
         view
            .gets()
            .slice(requests)
            .every((call) => call.url.searchParams.get('runNow') === 'true'),
      );
      assert.equal(
         view.calls.some((call) => call.method === 'POST'),
         false,
      );
   } finally {
      await view.cleanup();
   }
});

test('a list waiting for a backup before it starts also offers Run now', async () => {
   const view = await render(() => ({ status: 202, body: progress('backup-priority') }));
   try {
      await view.until(() => view.text().includes('Waiting for a backup or replication on the same storage server to finish…'), 'waiting');
      await view.click('Run now');
      await view.until(() => view.gets().some((call) => call.url.searchParams.get('runNow') === 'true'), 'run-now request');
   } finally {
      await view.cleanup();
   }
});

for (const [phase, shown] of [
   ['waiting', 'Waiting for another bucket list to finish…'],
   ['metadata-restore', 'Restoring the object metadata, batch 1 of 9'],
   ['parsing', 'Reading object metadata: 0 of 348,834'],
   ['snapshot-index', 'Indexing the snapshot'],
])
   test(`Run now is not offered while the list is in the ${phase} phase`, async () => {
      const view = await render(() => ({ status: 202, body: progress(phase, phase === 'metadata-restore' ? 1 : undefined) }));
      try {
         await view.until(() => view.text().includes(shown), phase);
         assert.doesNotMatch(view.text(), /Run now|Backups come first/);
         assert.equal(
            [...document.querySelectorAll('button')].some((button) => button.textContent === 'Run now'),
            false,
         );
         assert.equal(
            view.gets().some((call) => call.url.searchParams.has('runNow')),
            false,
         );
      } finally {
         await view.cleanup();
      }
   });
