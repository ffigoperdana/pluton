import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
   MinioObjectError,
   cancelMinioObjects,
   downloadMinioObject,
   fetchMinioDataDirectories,
   fetchMinioObjects,
   minioDataDirectoriesUrl,
   minioObjectDownloadUrl,
   minioObjectsCancelUrl,
   minioObjectsUrl,
   nameBelow,
   parseMinioDataDirectories,
   parseMinioObjectPage,
   prefixCrumbs,
   type MinioObjectItem,
   type MinioObjectQuery,
} from '../src/utils/minioObjects.ts';
import { minioDataDirectoryProblem, minioProgressText, minioStatusLabel, minioStorageLabel } from '../src/utils/minioObjectLabels.ts';
const require = createRequire(new URL('../package.json', import.meta.url));
const { JSDOM } = require('jsdom');

const api = 'https://example.internal/api';
const query: MinioObjectQuery = { dataDir: '/srv/example-app/minio', bucket: 'example-bucket', offset: 0, limit: 100 };
const item: MinioObjectItem = {
   id: 4,
   key: 'dokumen/laporan akhir é.txt',
   versionId: 'null',
   latest: true,
   deleteMarker: false,
   size: 37,
   modified: '2026-11-26T22:36:23.419Z',
   etag: 'fd9fa7adc619958cf59f4f98b8d2d29a',
   contentType: 'text/plain',
   parts: 1,
   inline: true,
   compressed: false,
   versions: 1,
   status: 'supported',
   reason: null,
};
const ready = {
   status: 'ready',
   dataDir: query.dataDir,
   bucket: query.bucket,
   prefix: 'dokumen/',
   counts: { objects: 11, deleted: 0, unsupported: 1, versions: 11, bytes: 26_000_000 },
   folders: [{ prefix: 'dokumen/arsip/', objects: 2 }],
   folderTotal: 1,
   total: 1,
   offset: 0,
   limit: 100,
   nextOffset: null,
   items: [item],
};

test('accepts verified data-folder responses and refuses anything else', () => {
   const dataDirs = {
      status: 'ready',
      dataDirs: [
         {
            path: '/srv/example-app/minio',
            format: 'xl-single',
            drives: 1,
            supported: true,
            bucketsTruncated: false,
            buckets: [{ name: 'example-bucket', objects: 11, metadataBytes: 13_000, legacyObjects: 0 }],
         },
      ],
   };
   assert.deepEqual(parseMinioDataDirectories({ result: dataDirs }), dataDirs);
   const indexing = { status: 'indexing', retryAfterMs: 2000, entries: 100, elapsedMs: 5 };
   assert.deepEqual(parseMinioDataDirectories({ result: indexing }), indexing);
   for (const broken of [
      { ...dataDirs, dataDirs: [{ ...dataDirs.dataDirs[0], path: 'relative' }] },
      { ...dataDirs, dataDirs: [{ ...dataDirs.dataDirs[0], format: 'gateway' }] },
      { ...dataDirs, dataDirs: [{ ...dataDirs.dataDirs[0], buckets: [{ name: '../etc', objects: 1, metadataBytes: 1, legacyObjects: 0 }] }] },
      { ...indexing, retryAfterMs: 0 },
      { status: 'ready' },
   ])
      assert.throws(() => parseMinioDataDirectories({ result: broken }), MinioObjectError);
});

test('accepts a verified object page only for the request it answers', () => {
   const request = { ...query, prefix: 'dokumen/' };
   assert.deepEqual(parseMinioObjectPage({ result: ready }, request), ready);
   const indexing = {
      status: 'indexing',
      retryAfterMs: 2000,
      progress: { phase: 'metadata-restore', metadataFiles: 11, metadataBytes: 13_000, parsed: 0, indexedEntries: 0, elapsedMs: 9 },
   };
   assert.deepEqual(parseMinioObjectPage({ result: indexing }, request), indexing);
   const batched = { ...indexing, progress: { ...indexing.progress, batch: 2, batches: 5 } };
   assert.deepEqual(parseMinioObjectPage({ result: batched }, request), batched);
   for (const broken of [
      { ...indexing, progress: { ...indexing.progress, batch: -1, batches: 5 } },
      { ...indexing, progress: { ...indexing.progress, batch: 1, batches: '5' } },
      { ...ready, bucket: 'other-bucket' },
      { ...ready, prefix: '' },
      { ...ready, offset: 100 },
      { ...ready, items: [{ ...item, key: 'elsewhere.txt' }] },
      { ...ready, items: [{ ...item, status: 'gateway' }] },
      { ...ready, items: [{ ...item, size: -1 }] },
      { ...ready, folders: [{ prefix: 'dokumen/arsip', objects: 2 }] },
      { ...ready, folderTotal: -1 },
      { ...ready, folderTotal: undefined },
      { ...indexing, progress: { ...indexing.progress, phase: 'mounting' } },
   ])
      assert.throws(() => parseMinioObjectPage({ result: broken }, request), MinioObjectError);
   // Folders and objects share one page; a search lists objects only.
   const small = { ...request, limit: 1 };
   assert.throws(() => parseMinioObjectPage({ result: { ...ready, limit: 1 } }, small), MinioObjectError);
   assert.deepEqual(parseMinioObjectPage({ result: { ...ready, limit: 1, items: [] } }, small), { ...ready, limit: 1, items: [] });
   const search = { ...request, search: 'laporan' };
   assert.throws(() => parseMinioObjectPage({ result: ready }, search), MinioObjectError);
   assert.throws(() => parseMinioObjectPage({ result: { ...ready, folders: [] } }, search), MinioObjectError);
   const found = { ...ready, folders: [], folderTotal: 0 };
   assert.deepEqual(parseMinioObjectPage({ result: found }, search), found);
});

test('cancels the list of one bucket and verifies the answer', async () => {
   const old = globalThis.fetch;
   const calls: [string, string | undefined][] = [];
   let answer: unknown = { success: true, result: { cancelled: true } };
   globalThis.fetch = async (input, options) => {
      calls.push([String(input), options?.method]);
      return new Response(JSON.stringify(answer), { status: 200 });
   };
   try {
      assert.deepEqual(await cancelMinioObjects(api, 'backup-01', query), { cancelled: true });
      assert.deepEqual(calls, [[`${api}/backups/backup-01/minio/objects/cancel?dataDir=%2Fsrv%2Fexample-app%2Fminio&bucket=example-bucket`, 'POST']]);
      assert.equal(minioObjectsCancelUrl(api, 'backup 01', query), calls[0][0].replace('backup-01', 'backup%2001'));
      answer = { success: true, result: { cancelled: 'yes' } };
      await assert.rejects(cancelMinioObjects(api, 'backup-01', query), MinioObjectError);
   } finally {
      globalThis.fetch = old;
   }
});

test('builds request URLs with only the options that are set', () => {
   assert.equal(minioDataDirectoriesUrl(api, 'backup 01'), `${api}/backups/backup%2001/minio`);
   assert.equal(minioDataDirectoriesUrl(api, 'backup-01', true), `${api}/backups/backup-01/minio?retry=true`);
   const url = new URL(
      minioObjectsUrl(api, 'backup-01', {
         ...query,
         prefix: 'dokumen/',
         search: 'laporan',
         versions: 'all',
         sort: 'size',
         order: 'desc',
         retry: true,
      }),
   );
   assert.equal(url.pathname, '/api/backups/backup-01/minio/objects');
   assert.deepEqual(Object.fromEntries(url.searchParams), {
      dataDir: '/srv/example-app/minio',
      bucket: 'example-bucket',
      offset: '0',
      limit: '100',
      prefix: 'dokumen/',
      search: 'laporan',
      versions: 'all',
      sort: 'size',
      order: 'desc',
      retry: 'true',
   });
   assert.equal(new URL(minioObjectsUrl(api, 'backup-01', { ...query, versions: 'latest' })).searchParams.has('versions'), false);
   assert.equal(
      minioObjectDownloadUrl(api, 'backup-01', query, item),
      `${api}/backups/backup-01/minio/objects/4/download?dataDir=%2Fsrv%2Fexample-app%2Fminio&bucket=example-bucket`,
   );
});

test('accepts a list held for a backup on the same storage server and refuses unknown phases', () => {
   const indexing = { status: 'indexing', retryAfterMs: 2000, entries: 0, elapsedMs: 5 };
   const held = { ...indexing, held: true };
   assert.deepEqual(parseMinioDataDirectories({ result: held }), held);
   for (const broken of [false, 'true', 1, null])
      assert.throws(() => parseMinioDataDirectories({ result: { ...indexing, held: broken } }), MinioObjectError);

   const request = { ...query, prefix: 'dokumen/' };
   const progress = { metadataFiles: 0, metadataBytes: 0, parsed: 0, indexedEntries: 0, elapsedMs: 0 };
   const waiting = { status: 'indexing', retryAfterMs: 5000, progress: { ...progress, phase: 'backup-priority' } };
   assert.deepEqual(parseMinioObjectPage({ result: waiting }, request), waiting);
   const paused = { ...waiting, progress: { ...progress, metadataFiles: 11, phase: 'backup-priority', batch: 3, batches: 9 } };
   assert.deepEqual(parseMinioObjectPage({ result: paused }, request), paused);
   for (const phase of ['backup', 'priority', 'Backup-Priority', 'held', '', undefined])
      assert.throws(() => parseMinioObjectPage({ result: { ...waiting, progress: { ...progress, phase } } }, request), MinioObjectError);
});

test('asks to run now only when the person chose it', async () => {
   assert.equal(minioDataDirectoriesUrl(api, 'backup-01', false, true), `${api}/backups/backup-01/minio?runNow=true`);
   assert.equal(minioDataDirectoriesUrl(api, 'backup-01', true, true), `${api}/backups/backup-01/minio?retry=true&runNow=true`);
   assert.equal(minioDataDirectoriesUrl(api, 'backup-01', true, false), `${api}/backups/backup-01/minio?retry=true`);
   assert.equal(minioDataDirectoriesUrl(api, 'backup-01', false, false), `${api}/backups/backup-01/minio`);
   const params = (value: MinioObjectQuery) => new URL(minioObjectsUrl(api, 'backup-01', value)).searchParams;
   assert.equal(params({ ...query, runNow: true }).get('runNow'), 'true');
   assert.equal(params({ ...query, runNow: true, retry: true }).get('retry'), 'true');
   assert.equal(params(query).has('runNow'), false);
   assert.equal(params({ ...query, runNow: false }).has('runNow'), false);

   const old = globalThis.fetch;
   const urls: string[] = [];
   globalThis.fetch = async (input) => {
      urls.push(String(input));
      return new Response(
         JSON.stringify({ success: true, result: { status: 'indexing', retryAfterMs: 2000, entries: 0, elapsedMs: 0, held: true } }),
      );
   };
   try {
      assert.deepEqual(await fetchMinioDataDirectories(api, 'backup-01', false, undefined, true), {
         status: 'indexing',
         retryAfterMs: 2000,
         entries: 0,
         elapsedMs: 0,
         held: true,
      });
      await fetchMinioDataDirectories(api, 'backup-01');
      await fetchMinioObjects(api, 'backup-01', { ...query, runNow: true }).catch(() => undefined);
      assert.deepEqual(urls.slice(0, 2), [`${api}/backups/backup-01/minio?runNow=true`, `${api}/backups/backup-01/minio`]);
      assert.equal(new URL(urls[2]).searchParams.get('runNow'), 'true');
   } finally {
      globalThis.fetch = old;
   }
});

test('passes server refusals through with their status', async () => {
   const old = globalThis.fetch;
   globalThis.fetch = async () =>
      new Response(JSON.stringify({ success: false, error: 'This MinIO deployment spreads objects over 4 drives (erasure coding).' }), {
         status: 409,
      });
   try {
      await assert.rejects(fetchMinioObjects(api, 'backup-01', query), (error: unknown) => {
         assert.ok(error instanceof MinioObjectError);
         assert.equal(error.status, 409);
         assert.match(error.message, /4 drives/);
         return true;
      });
   } finally {
      globalThis.fetch = old;
   }
});

test('downloads only after verifying the object metadata', async () => {
   const dom = new JSDOM('', { url: 'https://example.internal/' }),
      old = globalThis.fetch,
      descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
   Object.defineProperty(globalThis, 'document', { configurable: true, value: dom.window.document });
   const clicked: string[] = [];
   dom.window.HTMLAnchorElement.prototype.click = function () {
      clicked.push(this.href);
   };
   const head = (disposition: string, length = '37', status = 200) =>
      (globalThis.fetch = async (input, options) => {
         assert.equal(options?.method, 'HEAD');
         assert.equal(new URL(String(input)).pathname, '/api/backups/backup-01/minio/objects/4/download');
         return new Response(null, {
            status,
            headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': length, 'Content-Disposition': disposition },
         });
      });
   try {
      head(`attachment; filename="laporan akhir _.txt"; filename*=UTF-8''laporan%20akhir%20%C3%A9.txt`);
      await downloadMinioObject(api, 'backup-01', query, item, new AbortController().signal);
      assert.deepEqual(clicked, [minioObjectDownloadUrl(api, 'backup-01', query, item)]);
      for (const [disposition, length] of [
         ['attachment; filename="../x"', '37'],
         ['inline; filename="a.txt"', '37'],
         ['attachment; filename="a.txt"', '36'],
      ]) {
         head(disposition, length);
         await assert.rejects(downloadMinioObject(api, 'backup-01', query, item, new AbortController().signal));
      }
      head('attachment; filename="a.txt"', '37', 409);
      await assert.rejects(downloadMinioObject(api, 'backup-01', query, item, new AbortController().signal), /expired/);
      await assert.rejects(
         downloadMinioObject(
            api,
            'backup-01',
            query,
            { ...item, status: 'encrypted', reason: 'This object is encrypted.' },
            new AbortController().signal,
         ),
         /encrypted/,
      );
      assert.equal(clicked.length, 1);
   } finally {
      globalThis.fetch = old;
      if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
      else delete (globalThis as { document?: unknown }).document;
   }
});

test('labels statuses, storage, progress, data folders and paths', () => {
   assert.equal(minioStatusLabel({ status: 'encrypted' }), 'Encrypted (SSE)');
   assert.equal(minioStatusLabel({ status: 'delete-marker' }), 'Deleted');
   assert.equal(minioStorageLabel({ status: 'supported', inline: false, compressed: true, parts: 3 }), '3 parts · S2');
   assert.equal(minioStorageLabel({ status: 'supported', inline: true, compressed: false, parts: 1 }), 'inline');
   assert.equal(minioStorageLabel({ status: 'encrypted', inline: true, compressed: false, parts: 1 }), '');
   const bytes = (value: number) => `${value} B`;
   const progress = { metadataFiles: 11, metadataBytes: 13_000, parsed: 4, indexedEntries: 120, elapsedMs: 0 };
   assert.match(minioProgressText({ ...progress, phase: 'snapshot-index' }, bytes), /120 entries/);
   assert.match(minioProgressText({ ...progress, phase: 'metadata-restore' }, bytes), /metadata: 11 xl\.meta files \(13000 B\)/);
   assert.match(minioProgressText({ ...progress, phase: 'metadata-restore', batch: 0, batches: 0 }, bytes), /metadata: 11 xl\.meta/);
   assert.match(minioProgressText({ ...progress, phase: 'metadata-restore', batch: 1, batches: 1 }, bytes), /metadata: 11 xl\.meta/);
   assert.match(
      minioProgressText({ ...progress, phase: 'metadata-restore', batch: 2, batches: 5 }, bytes),
      /metadata, batch 2 of 5: 11 xl\.meta files/,
   );
   assert.match(minioProgressText({ ...progress, phase: 'parsing' }, bytes), /4 of 11/);
   assert.match(minioProgressText({ ...progress, phase: 'waiting' }, bytes), /Waiting/);
   // Backups come first: waiting before the list starts, or paused between metadata batches.
   assert.equal(
      minioProgressText({ ...progress, phase: 'backup-priority' }, bytes),
      'Waiting for a backup or replication on the same storage server to finish…',
   );
   assert.equal(
      minioProgressText({ ...progress, phase: 'backup-priority', batch: 0, batches: 0 }, bytes),
      'Waiting for a backup or replication on the same storage server to finish…',
   );
   assert.equal(
      minioProgressText({ ...progress, phase: 'backup-priority', batch: 3, batches: 9 }, bytes),
      'Paused while a backup or replication uses the same storage server. Listing continues with batch 3 of 9 once it ends.',
   );
   assert.match(minioProgressText({ ...progress, phase: 'backup-priority', batch: 3 }, bytes), /continues with batch 3 once it ends\.$/);
   assert.equal(minioDataDirectoryProblem({ format: 'xl-single', drives: 1, supported: true }), null);
   assert.match(minioDataDirectoryProblem({ format: 'xl', drives: 4, supported: false })!, /4 drives/);
   assert.match(minioDataDirectoryProblem({ format: 'fs', drives: 0, supported: false })!, /Files view/);
   assert.deepEqual(prefixCrumbs('docs/2026/'), [
      ['docs/', 'docs'],
      ['docs/2026/', '2026'],
   ]);
   assert.deepEqual(prefixCrumbs(''), []);
   assert.equal(nameBelow('docs/', 'docs/report.pdf'), 'report.pdf');
   assert.equal(nameBelow('folder/', 'folder/'), 'folder/');
});
