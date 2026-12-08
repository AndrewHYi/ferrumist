import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium, firefox } from 'playwright';

const bundle = await readFile(new URL('../pkg/index.js', import.meta.url));
const origin = 'http://localhost:8100';
const partSize = 6 * 1024 * 1024;

for (const engine of [chromium, firefox]) {
  test(engine.name() + ' runs the distributed uploader', async t => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    for (const cancel of [false, true]) {
      await t.test(cancel ? 'cancel after part one' : 'complete a three-part upload', async t => {
        const page = await browser.newPage();
        t.after(() => page.close());
        const batches = [];
        const puts = [];
        const actions = [];
        let completion;
        await page.route(origin + '/**', async route => {
          const request = route.request();
          const { pathname } = new URL(request.url());
          if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<title>Ferrumist consumer</title>' });
          if (pathname === '/pkg.js') return route.fulfill({ contentType: 'text/javascript', body: bundle });
          if (pathname.startsWith('/part/')) {
            puts.push({ method: request.method(), bytes: request.postDataBuffer().length,
              checksum: await request.headerValue('x-amz-checksum-sha256') });
            return route.fulfill({ headers: { ETag: '"etag-' + puts.length + '"' }, body: '' });
          }
          const body = request.postDataJSON();
          actions.push(pathname);
          let json;
          if (pathname === '/upload/start') json = { key: 'object', uploadId: 'session' };
          if (pathname === '/upload/sign') {
            batches.push(body.partNumbers);
            json = { urls: body.partNumbers.map(n => ({ partNumber: n, url: origin + '/part/' + n, checksumSHA256: 'checksum-' + n })) };
          }
          if (pathname === '/upload/complete') { completion = body; json = { key: 'object' }; }
          if (pathname === '/upload/abort') json = {};
          assert.ok(json, 'Unexpected operation ' + pathname);
          return route.fulfill({ json });
        });
        await page.goto(origin);
        const result = await page.evaluate(async ({ cancel, partSize }) => {
          const { default: Ferrumist } = await import('/pkg.js');
          const uploader = new Ferrumist();
          await uploader.setup({ endpoint: '/upload' });
          const file = new File([new Uint8Array(partSize * 2 + 1)], 'test.bin');
          let cancelled;
          const progress = [];
          const outcome = await uploader.add({ name: file.name, file, progress: fraction => {
            progress.push(fraction);
            if (cancel) cancelled = uploader.cancel();
          } }).catch(error => error.name);
          await cancelled;
          return { outcome, progress, count: uploader.count() };
        }, { cancel, partSize });
        assert.equal(result.count, 1);
        assert.equal(result.outcome, cancel ? 'AbortError' : 'object');
        assert.deepEqual(batches, cancel ? [[1, 2]] : [[1, 2], [3]]);
        const sizes = cancel ? [partSize] : [partSize, partSize, 1];
        assert.deepEqual(puts, sizes.map((bytes, index) => ({ method: 'PUT', bytes, checksum: 'checksum-' + (index + 1) })));
        assert.equal(result.progress.length, puts.length);
        if (cancel) {
          assert.deepEqual(actions, ['/upload/start', '/upload/sign', '/upload/abort']);
        } else {
          assert.equal(result.progress.at(-1), 1);
          assert.deepEqual(completion.parts, sizes.map((_, i) => ({ partNumber: i + 1, etag: '"etag-' + (i + 1) + '"' })));
        }
      });
    }
  });
}
