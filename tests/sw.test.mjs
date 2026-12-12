import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const base = 'https://example.test/Alpello-mobil/';

function worker({ cached, keys = [] } = {}) {
  const handlers = new Map();
  const added = [];
  const deleted = [];
  const opened = [];
  runInNewContext(source, {
    URL, Request, Response,
    self: {
      location: new URL('sw.js', base),
      addEventListener: (name, handler) => handlers.set(name, handler),
    },
    caches: {
      open: async name => {
        opened.push(name);
        return {
          addAll: async requests => added.push(...requests),
          match: async (_, { ignoreSearch }) => {
            assert.equal(ignoreSearch, true);
            return cached;
          },
        };
      },
      keys: async () => keys,
      delete: async name => deleted.push(name),
    },
  });
  return {
    added, deleted, opened,
    dispatch(name, request) {
      let result;
      const receive = promise => { result = promise; };
      handlers.get(name)({ request, waitUntil: receive, respondWith: receive });
      return result;
    },
  };
}

test('kurulum bütün uygulama dosyalarını ağdan aynı önbelleğe alır', async () => {
  const sw = worker();
  await sw.dispatch('install');
  assert.equal(sw.opened.length, 1);
  assert.ok(sw.added.some(request => request.url === base + 'app.js'));
  assert.ok(sw.added.some(request => request.url === base + 'icon-maskable-512.png'));
  for (const request of sw.added) {
    assert.equal(request.cache, 'reload');
    assert.ok(request.url.startsWith(base));
    assert.ok(existsSync(new URL('../' + request.url.slice(base.length), import.meta.url)));
  }
});

test('etkin sürüm açılışı ve modülleri çevrimdışı kendi önbelleğinden sunar', async () => {
  const cached = new Response('kurulu sürüm');
  const sw = worker({ cached });
  for (const path of ['', 'index.html', 'app.js?v=1']) {
    assert.equal(await sw.dispatch('fetch', new Request(base + path)), cached);
  }
  const uncached = worker();
  assert.equal((await uncached.dispatch('fetch', new Request(base))).status, 503);
});

test('OCR modelleri ve uygulama dışındaki yollar işçiye takılmaz', () => {
  const sw = worker();
  for (const path of ['tur.traineddata', 'tesseract-core-lstm.wasm', '../baska-uygulama/app.js']) {
    assert.equal(sw.dispatch('fetch', new Request(new URL(path, base))), undefined);
  }
  assert.equal(sw.dispatch('fetch', new Request('https://other.test/app.js')), undefined);
});

test('etkinleşme yalnızca eski uygulama önbelleklerini siler', async () => {
  const active = source.match(/const SURUM = '([^']+)'/)[1]; // sürüm sw.js'ten okunur; yükseltmede test kırılmaz
  const sw = worker({ keys: [active, 'alpello-kabuk-v0.6.0', 'alpello-shell-v1', 'alpello-ocr-v1'] });
  await sw.dispatch('activate');
  assert.deepEqual(sw.deleted, ['alpello-kabuk-v0.6.0', 'alpello-shell-v1']);
});
