import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../package.json', import.meta.url));
const backendRequire = createRequire(new URL('../../backend/package.json', import.meta.url));
const React = require('react'),
   { act } = React,
   { JSDOM } = require('jsdom');
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
const wizard = fileURLToPath(new URL('../src/components/Restore/RestoreWizard/', import.meta.url));
const output = await backendRequire('esbuild').build({
   stdin: {
      contents: "export { default as Preview } from './RestorePreviewStep'; export { default as Confirm } from './RestoreConfirmStep';",
      resolveDir: wizard,
      loader: 'ts',
   },
   bundle: true,
   platform: 'node',
   format: 'cjs',
   jsx: 'automatic',
   write: false,
   external: ['react', 'react/jsx-runtime', 'react-dom', '@tanstack/react-query', 'react-router', 'react-toastify'],
   plugins: [
      {
         name: 'staged-restore-fixtures',
         setup(builder: any) {
            const stub = (filter: RegExp, contents: string) => builder.onLoad({ filter }, () => ({ contents, loader: 'js' }));
            stub(/\.scss$/, 'export default {};');
            stub(/[\\/]Icon\.tsx$/, 'export default ()=>null;');
            stub(/[\\/]RestoredFileBrowser\.tsx$/, 'export default ()=>null;');
            stub(
               /[\\/]services[\\/]restores\.ts$/,
               [
                  'import { useMutation } from "@tanstack/react-query";',
                  'export const useGetDryRestoreStats=()=>useMutation({mutationFn:async payload=>globalThis.__dryRuns(payload)});',
                  'export const useRestoreBackup=()=>({isPending:false,mutate:payload=>globalThis.__restores.push(payload)});',
               ].join(''),
            );
         },
      },
   ],
});
const module = { exports: {} as any };
new Function('require', 'module', 'exports', output.outputFiles[0].text)(require, module, module.exports);
const { Preview, Confirm } = module.exports;

const link = '/srv/example-app/public/storage';
const preview = (skipLinks: boolean) => ({
   success: true,
   result: {
      stats: { total_files: 2, files_restored: 2, total_bytes: 12, bytes_restored: 12 },
      files: [],
      truncated: false,
      counts: {
         full: true,
         files: 2,
         directories: 3,
         links: skipLinks ? 0 : 1,
         entries: skipLinks ? 5 : 6,
         totalEntries: 6,
         skippedLinks: skipLinks ? 1 : 0,
         linkPaths: [link],
      },
   },
});

test('staged preview lists symbolic links, skipping them regenerates the preview and the restore sends the same choice', async () => {
   const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.internal/' });
   const globals = ['window', 'document', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT', '__dryRuns', '__restores'];
   const previous = globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
   const dryRuns: any[] = [];
   const restores: any[] = [];
   const values: Record<string, unknown> = {
      IS_REACT_ACT_ENVIRONMENT: true,
      __dryRuns: async (payload: any) => {
         dryRuns.push(payload);
         return preview(payload.skipLinks === true);
      },
      __restores: restores,
   };
   for (const key of globals)
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key in values ? values[key] : (dom.window as any)[key] });
   const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
   let state: any;
   function Host() {
      const [settings, setSettings] = React.useState({ type: 'original', path: '', overwrite: 'never', includes: [], excludes: [], delete: false });
      const [restorePreview, setPreview] = React.useState({ stats: null, files: [] });
      const [step, setStep] = React.useState(3);
      state = { settings, preview: restorePreview };
      const common = { backupId: 'backup-01', planId: 'plan-01', stagingOnly: true, settings, goBack: () => {}, close: () => {} };
      return step === 3
         ? React.createElement(Preview, {
              ...common,
              preview: restorePreview,
              updatePreview: setPreview,
              updateSettings: setSettings,
              goNext: () => setStep(4),
           })
         : React.createElement(Confirm, {
              ...common,
              stats: restorePreview.stats,
              stagedCounts: restorePreview.counts,
              snapshotsStats: { total_files: 0, total_bytes: 0 },
              method: 'backup',
           });
   }
   const root = require('react-dom/client').createRoot(dom.window.document.getElementById('root'));
   const document = dom.window.document;
   const text = () => document.body.textContent || '';
   const button = (label: string) => [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === label) as HTMLButtonElement;
   const checkbox = () => document.querySelector('section[aria-label="Symbolic links"] input[type="checkbox"]') as HTMLInputElement | null;
   const waitFor = async (condition: () => unknown, label: string) => {
      const deadline = Date.now() + 2000;
      do {
         await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
         });
         if (condition()) return;
      } while (Date.now() < deadline);
      assert.fail(`Timed out waiting for ${label}: ${text()}`);
   };
   try {
      await act(async () => {
         root.render(
            React.createElement(
               QueryClientProvider,
               { client },
               React.createElement(require('react-router').MemoryRouter, {}, React.createElement(Host)),
            ),
         );
      });
      assert.equal(checkbox(), null, 'Nothing is offered before the preview names any link.');
      await act(async () => button('Generate Preview').click());
      await waitFor(() => checkbox(), 'the symbolic link notice');
      assert.equal(dryRuns.length, 1);
      assert.equal(dryRuns[0].skipLinks, false);
      assert.match(text(), /This selection contains 1 symbolic link\./);
      assert.equal(document.querySelector('[aria-label="Symbolic link paths"] code')?.textContent, link);
      assert.equal(checkbox()!.checked, false);

      await act(async () => checkbox()!.click());
      await waitFor(() => dryRuns.length === 2 && state.preview.counts?.skippedLinks === 1 && checkbox()?.checked, 'the regenerated preview');
      assert.equal(dryRuns[1].skipLinks, true);
      assert.equal(state.settings.skipLinks, true);
      assert.match(text(), /Skipped links will not exist in the staged copy/);
      // The regenerated preview is kept; the settings change does not discard it.
      await waitFor(() => state.preview.stats !== null, 'a retained preview');

      await act(async () => button('Next: Restore Backup').click());
      await waitFor(() => button('Yes, Restore'), 'the confirmation');
      assert.match(text(), /Entire snapshot: 2 files \+ 3 directories \(5 of 6 snapshot entries, 12\.00 B; 1 symbolic links skipped\)/);
      assert.match(text(), /Partial restore: the 1 symbolic links shown in the preview are left out/);
      await act(async () => button('Yes, Restore').click());
      assert.equal(restores.length, 1);
      assert.equal(restores[0].skipLinks, true);
      assert.deepEqual([restores[0].includes, restores[0].excludes, restores[0].overwrite], [[], [], 'never']);
   } finally {
      await act(async () => root.unmount());
      client.clear();
      dom.window.close();
      for (const [key, descriptor] of previous)
         if (descriptor) Object.defineProperty(globalThis, key, descriptor);
         else Reflect.deleteProperty(globalThis, key);
   }
});
