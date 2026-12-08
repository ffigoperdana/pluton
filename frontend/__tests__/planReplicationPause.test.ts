import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../package.json', import.meta.url));
const backendRequire = createRequire(new URL('../../backend/package.json', import.meta.url));
const result = await backendRequire('esbuild').build({
   entryPoints: [fileURLToPath(new URL('../src/services/plans.ts', import.meta.url))],
   bundle: true,
   platform: 'node',
   format: 'cjs',
   write: false,
   external: ['react', 'react/jsx-runtime'],
   plugins: [
      {
         name: 'client-boundaries',
         setup(builder: any) {
            builder.onLoad({ filter: /utils[\\/]constants\.ts$/ }, () => ({
               contents: 'export const API_URL="https://example.internal/api";',
               loader: 'js',
            }));
            builder.onResolve({ filter: /^@tanstack\/react-query$/ }, () => ({ path: 'query', namespace: 'stub' }));
            builder.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
               contents: 'export const useMutation=x=>x;export const useQuery=x=>x;export const useQueryClient=()=>globalThis.__queryClient;',
               loader: 'js',
            }));
         },
      },
   ],
});
const module = { exports: {} as any };
new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports);
const plans = module.exports;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

test('pauses and resumes a plan replication through its own action, encoding the plan ID', async () => {
   const previous = globalThis.fetch;
   const calls: { path: string; method?: string; credentials?: RequestCredentials }[] = [];
   let response = json({ success: true, result: { pausedAt: 1_000, stopping: true }, message: 'Replication paused.' });
   globalThis.fetch = async (input, init) => {
      calls.push({ path: new URL(String(input)).pathname, method: init?.method, credentials: init?.credentials });
      return response;
   };
   try {
      assert.equal((await plans.setPlanReplicationPaused({ id: 'plan/01', paused: true })).message, 'Replication paused.');
      response = json({ success: true, result: { resumed: true }, message: 'Replication resumed.' });
      assert.equal((await plans.setPlanReplicationPaused({ id: 'plan/01', paused: false })).message, 'Replication resumed.');
      assert.deepEqual(calls, [
         { path: '/api/plans/plan%2F01/action/replication-pause', method: 'POST', credentials: 'include' },
         { path: '/api/plans/plan%2F01/action/replication-resume', method: 'POST', credentials: 'include' },
      ]);
      response = json({ success: false, error: 'Only a Managed Agent backup plan with replication enabled can pause its replication.' }, 409);
      await assert.rejects(
         plans.setPlanReplicationPaused({ id: 'plan-01', paused: true }),
         (error: any) => error.status === 409 && /replication enabled/.test(error.message),
      );
   } finally {
      globalThis.fetch = previous;
   }
});

test('refreshes the plan and the activity list after a change', async () => {
   const invalidated: unknown[] = [];
   (globalThis as any).__queryClient = { invalidateQueries: (filter: unknown) => invalidated.push(filter) };
   try {
      const options = plans.useSetPlanReplicationPaused();
      assert.equal(options.mutationFn, plans.setPlanReplicationPaused);
      options.onSuccess({ success: true }, { id: 'plan-01', paused: true });
      assert.deepEqual(invalidated, [{ queryKey: ['plan', 'plan-01'] }, { queryKey: ['server-activity'] }]);
   } finally {
      delete (globalThis as any).__queryClient;
   }
});
