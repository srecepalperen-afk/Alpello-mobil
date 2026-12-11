// ALPELLO Mobil — OCR işçisini yönetir (tek işçi, sırayla okuma, zaman aşımı, kendini toparlama)

const ZAMAN_ASIMI_MS = 180000;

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

  /** @returns {Promise<{metin: string, guven: number}>} */
  async oku(blob, psm = 3) {
    const bayt = new Uint8Array(await blob.arrayBuffer());
    const s = await this._gonder({ tip: 'oku', bayt, psm }, [bayt.buffer]);
    return { metin: s.metin, guven: s.guven };
  }

  kapat() { this._sifirla(new Error('OCR durduruldu.')); }
}

export const ocr = new OcrMotoru();
