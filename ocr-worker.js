// ALPELLO Mobil — cihaz içi OCR işçisi
// Tesseract (tesseract.js-core, Apache-2.0) ve Türkçe/İngilizce dil dosyaları bu depodan yüklenir.
// Hiçbir görsel veya metin cihaz dışına gönderilmez; üçüncü taraf CDN kullanılmaz.
'use strict';
importScripts('onisleme.js', 'ocr-cekirdek.js');

const ONBELLEK = 'alpello-ocr-v1';
const DILLER = ['tur', 'eng'];
// WebAssembly SIMD desteği testi (wasm-feature-detect ile aynı bayt dizisi)
const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

let M = null;
let api = null;
let hazirlik = null;
let aktifIs = null;
let sonOn = null; // ikinci geçiş için son ön işlenmiş görüntü (yalnızca bir fiş tutulur)

function durum(metin, oran) { self.postMessage({ tip: 'durum', metin, oran }); }

/** Dosyayı önce cihaz önbelleğinden, yoksa sitenin kendisinden alır ve önbelleğe yazar */
async function getir(ad) {
  const url = new URL(ad, self.location.href).href;
  let c = null;
  try { c = await caches.open(ONBELLEK); } catch { /* özel tarama vb. */ }
  let r = c ? await c.match(url) : null;
  if (!r) {
    r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${ad} indirilemedi (${r.status}).`);
    if (c) { try { await c.put(url, r.clone()); } catch { /* kota */ } }
  }
  return new Uint8Array(await r.arrayBuffer());
}

async function hazirla() {
  if (api) return;
  if (hazirlik) return hazirlik;
  hazirlik = (async () => {
    const simd = WebAssembly.validate(SIMD_TEST);
    const cekirdek = simd ? 'tesseract-core-simd-lstm' : 'tesseract-core-lstm';
    durum('OCR motoru yükleniyor…', 0.05);
    const wasm = await getir(cekirdek + '.wasm');
    importScripts(cekirdek + '.js');
    durum('OCR motoru başlatılıyor…', 0.2);
    M = await self.TesseractCore({
      wasmBinary: wasm,
      TesseractProgress(p) { if (aktifIs) durum('Fiş okunuyor…', Math.max(0, Math.min(1, (p - 30) / 70))); },
    });
    let i = 0;
    for (const dil of DILLER) {
      durum(`Dil dosyası yükleniyor (${dil})…`, 0.3 + 0.3 * (i++ / DILLER.length));
      M.FS.writeFile('/' + dil + '.traineddata', await getir(dil + '.traineddata'));
    }
    api = new M.TessBaseAPI();
    if (api.Init('/', DILLER.join('+'), 1) !== 0) { api = null; throw new Error('OCR dil dosyası açılamadı.'); }
    durum('OCR hazır.', 1);
  })();
  try { await hazirlik; } catch (e) { hazirlik = null; throw e; }
}

self.onmessage = async ev => {
  const { tip, id, gri, w, h, psm, dortgen, ham } = ev.data || {};
  try {
    if (tip === 'hazirla') { await hazirla(); self.postMessage({ tip: 'hazir', id }); return; }
    await hazirla();
    aktifIs = id;
    if (tip === 'oku') {
      durum('Fiş kırpılıyor ve düzeltiliyor…', 0);
      const r = self.AlpelloOcr.ocrOku(M, api, self.AlpelloOnisleme, { g: gri, w, h }, { psm: psm || 6, dortgen: dortgen || null });
      sonOn = r.on;
      // Kırpılmış görüntünün bir kopyası arşiv/PDF için ana iş parçacığına gönderilir
      const kirpik = r.on.g.slice();
      self.postMessage({ tip: 'sonuc', id, metin: r.metin, hamMetin: r.hamMetin, guven: r.guven, tarihGuven: r.tarihGuven, dortgen: r.on.dortgen, tumu: r.on.tumu, kirpildi: r.on.kirpildi,
        kirpik, kw: r.on.w, kh: r.on.h }, [kirpik.buffer]);
    } else if (tip === 'ikinci') {
      if (!sonOn) throw new Error('İkinci geçiş için görüntü yok.');
      durum('İkinci okuma…', 0);
      const r = self.AlpelloOcr.ikinciGecis(M, api, self.AlpelloOnisleme, sonOn, { psm: psm || 4, ham: !!ham, hedefli: !ham });
      self.postMessage({ tip: 'sonuc', id, metin: r.metin, hamMetin: r.hamMetin, guven: r.guven });
    } else if (tip === 'birak') {
      sonOn = null;
      self.postMessage({ tip: 'sonuc', id });
    }
    try { M.FS.unlink('/input'); } catch {}
  } catch (e) {
    self.postMessage({ tip: 'hata', id, mesaj: String(e && e.message ? e.message : e) });
  } finally {
    aktifIs = null;
  }
};
