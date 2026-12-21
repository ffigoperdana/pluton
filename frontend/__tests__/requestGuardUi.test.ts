import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../package.json', import.meta.url));
const backendRequire = createRequire(new URL('../../backend/package.json', import.meta.url));
const React = require('react'),
   { act } = React,
   { JSDOM } = require('jsdom');
const appComponents = fileURLToPath(new URL('../src/components/App/', import.meta.url));
const output = await backendRequire('esbuild').build({
   stdin: {
      contents: [
         "export { default as Notice } from './RequestGuardNotice/RequestGuardNotice';",
         "export { default as Boundary } from './AppErrorBoundary/AppErrorBoundary';",
         "export { default as Unavailable } from './ServerUnavailable/ServerUnavailable';",
      ].join(''),
      resolveDir: appComponents,
      loader: 'ts',
   },
   bundle: true,
   platform: 'node',
   format: 'cjs',
   jsx: 'automatic',
   write: false,
   external: ['react', 'react/jsx-runtime', 'react-dom'],
   plugins: [
      {
         name: 'request-guard-ui-fixtures',
         setup(builder: any) {
            builder.onLoad({ filter: /\.scss$/ }, () => ({ contents: 'export default {};', loader: 'js' }));
         },
      },
   ],
});
const module = { exports: {} as any };
new Function('require', 'module', 'exports', output.outputFiles[0].text)(require, module, module.exports);
const { Notice, Boundary, Unavailable } = module.exports;

async function withDom(
   run: (tools: {
      render: (element: unknown) => Promise<void>;
      text: () => string;
      button: (label: string) => HTMLButtonElement | undefined;
      document: Document;
   }) => Promise<void>,
) {
   const dom = new JSDOM('<div id="root"></div>', { url: 'https://backup.example.internal/' });
   const globals = ['window', 'document', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT'];
   const previous = globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
   for (const key of globals)
      Object.defineProperty(globalThis, key, {
         configurable: true,
         writable: true,
         value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : (dom.window as any)[key],
      });
   const root = require('react-dom/client').createRoot(dom.window.document.getElementById('root'));
   const document = dom.window.document;
   try {
      await run({
         render: async (element) => {
            await act(async () => root.render(element));
         },
         text: () => document.body.textContent || '',
         button: (label) =>
            [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === label) as HTMLButtonElement | undefined,
         document,
      });
   } finally {
      await act(async () => root.unmount());
      dom.window.close();
      for (const [key, descriptor] of previous) {
         if (descriptor) Object.defineProperty(globalThis, key, descriptor);
         else delete (globalThis as any)[key];
      }
   }
}

test('the notice says why the page stopped updating, counts down, and Try now resumes', async () => {
   let state: any = null;
   const listeners = new Set<() => void>();
   const resumed: number[] = [];
   const guard = {
      getState: () => state,
      subscribe: (listener: () => void) => {
         listeners.add(listener);
         return () => listeners.delete(listener);
      },
      resume: () => resumed.push(Date.now()),
   };
   const publish = async (next: any) => {
      await act(async () => {
         state = next;
         listeners.forEach((listener) => listener());
      });
   };
   await withDom(async ({ render, text, button, document }) => {
      await render(React.createElement(Notice, { guard }));
      assert.equal(text(), '');

      await publish({ kind: 'blocked', status: 403, until: Date.now() + 65_000, probing: false });
      assert.equal(document.querySelector('[role="status"]')?.getAttribute('aria-live'), 'polite');
      assert.match(text(), /Access blocked/);
      assert.match(text(), /refused this browser \(HTTP 403\)/);
      assert.match(text(), /Paused requests resume in 1 min 5 s\./);
      await act(async () => button('Try now')!.click());
      assert.equal(resumed.length, 1);

      await publish({ kind: 'rate-limited', status: 429, until: Date.now() + 9_000, probing: false });
      assert.match(text(), /Too many requests/);
      assert.match(text(), /Paused requests resume in 9 s\./);

      await publish({ kind: 'rate-limited', status: 429, until: Date.now(), probing: true });
      assert.match(text(), /Checking whether the server answers again/);
      assert.equal(button('Try now')!.disabled, true);

      await publish(null);
      assert.equal(text(), '');
   });
});

test('without an installed guard the notice renders nothing', async () => {
   await withDom(async ({ render, text }) => {
      await render(React.createElement(Notice));
      assert.equal(text(), '');
   });
});

test('a page that fails to render shows a message instead of a blank page', async () => {
   let fail = true;
   function Page() {
      if (fail) throw new Error('The server answered with a web page instead of data (HTTP 403).');
      return React.createElement('p', null, 'Plan details');
   }
   const consoleError = console.error;
   console.error = () => undefined;
   try {
      await withDom(async ({ render, text, button, document }) => {
         await render(React.createElement(Boundary, { resetKey: '/plan/a' }, React.createElement(Page)));
         assert.ok(document.querySelector('[role="alert"]'));
         assert.match(text(), /This page could not be shown/);
         assert.match(text(), /web page instead of data \(HTTP 403\)/);
         assert.ok(button('Reload page'));

         fail = false;
         await act(async () => button('Try again')!.click());
         assert.equal(text(), 'Plan details');

         fail = true;
         await render(React.createElement(Boundary, { resetKey: '/plan/a' }, React.createElement(Page)));
         assert.match(text(), /This page could not be shown/);
         fail = false;
         await render(React.createElement(Boundary, { resetKey: '/plan/b' }, React.createElement(Page)));
         assert.equal(text(), 'Plan details');
      });
   } finally {
      console.error = consoleError;
   }
});

test('a session check that failed without signing out keeps the session and offers a retry', async () => {
   const retries: number[] = [];
   await withDom(async ({ render, text, button }) => {
      await render(
         React.createElement(Unavailable, {
            message: 'The server is not answering right now (HTTP 502).',
            retrying: false,
            onRetry: () => retries.push(1),
         }),
      );
      assert.match(text(), /Cannot reach the server/);
      assert.match(text(), /You have not been signed out/);
      assert.match(text(), /HTTP 502/);
      await act(async () => button('Try again')!.click());
      assert.equal(retries.length, 1);

      await render(React.createElement(Unavailable, { message: '', retrying: true, onRetry: () => retries.push(1) }));
      assert.equal(button('Checking…')!.disabled, true);
   });
});
