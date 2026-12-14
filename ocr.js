// ALPELLO Mobil — OCR işçisini yönetir (tek işçi, sırayla okuma, zaman aşımı, kendini toparlama)

const ZAMAN_ASIMI_MS = 180000;

/** Görseli çözüp gri tona çevirir (ana iş parçacığında; tüm iOS sürümlerinde çalışır) */
export async function griGoruntu(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Fotoğraf açılamadı.')); img.src = url; });
    const w = img.naturalWidth, h = img.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) throw new Error('Görsel işlenemedi (bellek yetersiz olabilir).');
    x.drawImage(img, 0, 0);
    const rgba = x.getImageData(0, 0, w, h).data;
    c.width = c.height = 0;
    const gri = new Uint8Array(w * h);
    for (let i = 0, j = 0; j < gri.length; i += 4, j++) gri[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    return { gri, w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Gri görüntüyü JPEG'e çevirir (kırpılmış fiş görseli için) */
export async function griJpeg(g, w, h, enfazlaGenislik = 1000, kalite = 0.82) {
  const o = Math.min(1, enfazlaGenislik / w);
  const c1 = document.createElement('canvas');
  c1.width = w; c1.height = h;
  const x1 = c1.getContext('2d');
  const id = x1.createImageData(w, h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) { id.data[j] = id.data[j + 1] = id.data[j + 2] = g[i]; id.data[j + 3] = 255; }
  x1.putImageData(id, 0, 0);
  let c = c1;
  if (o < 1) {
    c = document.createElement('canvas');
    c.width = Math.round(w * o); c.height = Math.round(h * o);
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(c1, 0, 0, c.width, c.height);
    c1.width = c1.height = 0;
  }
  const b = await new Promise(res => c.toBlob(res, 'image/jpeg', kalite));
  c.width = c.height = 0;
  if (!b) throw new Error('Kırpılmış görsel oluşturulamadı.');
  return b;
}

class OcrMotoru {
  constructor() {
    this.isci = null;
    this.bekleyen = new Map();
    this.sayac = 0;
    this.dinleyici = () => {};
  }

  _baslat() {
    if (this.isci) return;
    this.isci = new Worker('ocr-worker.js');
    this.isci.onmessage = ev => {
      const m = ev.data || {};
      if (m.tip === 'durum') { this.dinleyici(m.metin, m.oran); return; }
      const b = this.bekleyen.get(m.id);
      if (!b) return;
      this.bekleyen.delete(m.id);
      clearTimeout(b.zaman);
      if (m.tip === 'hata') b.rej(new Error(m.mesaj));
      else b.res(m);
    };
    this.isci.onerror = ev => {
      ev.preventDefault?.();
      this._sifirla(new Error('OCR motoru çalışırken hata oluştu' + (ev.message ? ': ' + ev.message : '.')));
    };
  }

  _sifirla(hata) {
    try { this.isci?.terminate(); } catch {}
    this.isci = null;
    for (const b of this.bekleyen.values()) { clearTimeout(b.zaman); b.rej(hata); }
    this.bekleyen.clear();
  }

  _gonder(mesaj, aktar) {
    this._baslat();
    const id = ++this.sayac;
    return new Promise((res, rej) => {
      const zaman = setTimeout(() => this._sifirla(new Error('OCR zaman aşımına uğradı.')), ZAMAN_ASIMI_MS);
      this.bekleyen.set(id, { res, rej, zaman });
      this.isci.postMessage({ ...mesaj, id }, aktar || []);
    });
  }

  /** Motoru ve dil dosyalarını önceden indirir (çevrimdışı kullanım için) */
  hazirla() { return this._gonder({ tip: 'hazirla' }); }

  /**
   * 1. geçiş: kırpma + perspektif + gölge giderme + okuma.
   * @returns {Promise<{metin, guven, kirpildi, kirpik: {g, w, h}}>}
   */
  async oku(blob, psm = 6, dortgen = null) {
    const { gri, w, h } = await griGoruntu(blob);
    const s = await this._gonder({ tip: 'oku', gri, w, h, psm, dortgen }, [gri.buffer]);
    return { metin: s.metin, hamMetin: s.hamMetin, guven: s.guven, tarihGuven: s.tarihGuven ?? null, kirpildi: s.kirpildi, dortgen: s.dortgen, tumu: s.tumu || [], kirpik: { g: s.kirpik, w: s.kw, h: s.kh } };
  }

  /** 2. geçiş: aynı fişin ikilileştirilmiş görüntüsüyle (yalnızca eksik alan varsa çağrılır) */
  async ikinci(psm = 4, ham = false) {
    const s = await this._gonder({ tip: 'ikinci', psm, ham });
    return { metin: s.metin, hamMetin: s.hamMetin, guven: s.guven };
  }

  birak() { if (this.isci) this._gonder({ tip: 'birak' }).catch(() => {}); }

  kapat() { this._sifirla(new Error('OCR durduruldu.')); }
}

export const ocr = new OcrMotoru();
