const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../library-source/html5-games/project-archive.js'), 'utf8');
const partSize = 20 * 1024 * 1024;

function archiveLoader(fetchPart) {
  const context = { fetch: fetchPart, AbortController, Uint8Array };
  vm.runInNewContext(source, context);
  return context.loadProjectArchiveParts;
}

test('streams up to three parts at a time and restores their byte order', async () => {
  const requests = [];
  const progress = [];
  const load = archiveLoader(url => new Promise(resolve => {
    requests.push({ url, resolve });
  }));
  const downloading = load('parts', partSize * 3 + 2, fraction => progress.push(fraction));
  assert.deepEqual(requests.map(({ url }) => url), [
    'parts/project.part01.bin', 'parts/project.part02.bin', 'parts/project.part03.bin'
  ]);

  const complete = (index, size) => {
    const chunks = [new Uint8Array(size - 1).fill(index + 1), Uint8Array.of(index + 1)];
    requests[index].resolve({
      ok: true,
      body: new ReadableStream({
        pull(controller) {
          if (chunks.length) controller.enqueue(chunks.shift());
          else controller.close();
        }
      })
    });
  };
  complete(2, partSize);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests[3]?.url, 'parts/project.part04.bin');
  complete(3, 2);
  complete(1, partSize);
  complete(0, partSize);
  const archive = await downloading;
  assert.equal(archive.byteLength, partSize * 3 + 2);
  for (let index = 0; index < 4; index++) {
    assert.equal(archive[partSize * index], index + 1);
    assert.equal(archive[Math.min(partSize * (index + 1), archive.byteLength) - 1], index + 1);
  }
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.every((fraction, index) => fraction <= 1 && (index === 0 || fraction >= progress[index - 1])));
});

test('rejects short and oversized parts with or without streamed responses', async () => {
  const fallback = archiveLoader(async () => ({
    ok: true,
    arrayBuffer: async () => Uint8Array.of(1, 2).buffer
  }));
  assert.deepEqual(await fallback('parts', 2, () => {}), Uint8Array.of(1, 2));
  await assert.rejects(fallback('parts', 3, () => {}), /Incomplete project archive part/);

  const streamed = archiveLoader(async () => new Response(Uint8Array.of(1, 2, 3)));
  await assert.rejects(streamed('parts', 2, () => {}), /Invalid project archive part size/);
});

test('aborts the other requests when one part fails', async () => {
  const aborted = [];
  const load = archiveLoader((url, { signal }) => {
    if (url.endsWith('part01.bin')) return Promise.resolve({ ok: false, status: 503 });
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => {
        aborted.push(url);
        reject(signal.reason);
      }, { once: true });
    });
  });
  await assert.rejects(load('parts', partSize * 3 + 2, () => {}), /project.part01.bin \(HTTP 503\)/);
  assert.deepEqual(aborted, ['parts/project.part02.bin', 'parts/project.part03.bin']);
});
