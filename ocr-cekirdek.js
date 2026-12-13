// ALPELLO Mobil — OCR çekirdeği (OCR işçisinde ve ölçüm testlerinde aynı kod çalışır)
// 1. geçiş: ön işlenmiş (kırpılmış, gölgesi giderilmiş) görüntü, fişe uygun sayfa düzeniyle okunur.
// Hedefli düzeltme: TOPKDV, TOPLAM, KDV, ödeme, tarih, fiş no ve VKN satırlarının sayı kısmı,
//   yalnızca rakam/ayraç kabul edilerek ikinci kez okunur (OCR'ın 0/O, 1/l, 5/S karışıklıklarını azaltır).
// 2. geçiş (gerekirse, uygulama karar verir): Sauvola ikilileştirilmiş görüntü, farklı sayfa düzeniyle.
(function (kok) {
  'use strict';

  const sade = s => s.toLocaleUpperCase('tr-TR').replace(/[İIı]/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G')
    .replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C');

  // Sayısal bölümü yeniden okunacak satır etiketleri (OCR harf hatalarına toleranslı)
  const TUTAR_ETIKET = /T[O0Q]P\s*\.?\s*K[D0O][VY]|T[O0Q]P[L1I]AM|\bT[O0]P\b|K[D0O]V|MATRAH|NAK[I1L]T|KRED[I1L]|KART|[O0]DENECEK/;
  const SAYI_ETIKET = /TAR[I1L]H|F[I1L|!][S5$]\s*N|V\s*\.?\s*D\b|VKN|VERG[I1]|TCKN/;

  function tsvSatirlari(tsv) {
    const satirlar = new Map();
    for (const s of tsv.split('\n')) {
      const p = s.split('\t');
      if (p.length < 12 || p[0] !== '5') continue;
      const anahtar = `${p[2]}.${p[3]}.${p[4]}`;
      const k = { x: +p[6], y: +p[7], w: +p[8], h: +p[9], c: +p[10], t: p.slice(11).join('\t') };
      if (!k.t.trim()) continue;
      (satirlar.get(anahtar) || satirlar.set(anahtar, []).get(anahtar)).push(k);
    }
    return [...satirlar.values()];
  }

  function tani(M, api, bayt, psm) {
    M.FS.writeFile('/input', bayt);
    api.SetVariable('tessedit_pageseg_mode', String(psm));
    api.SetVariable('tessedit_char_whitelist', '');
    api.SetVariable('preserve_interword_spaces', '0');
    if (api.SetImageFile(1, 0) === 1) throw new Error('Görsel okunamadı.');
    api.Recognize(null);
    return { metin: api.GetUTF8Text() || '', guven: api.MeanTextConf(), tsv: api.GetTSVText(0) || '' };
  }

  /** Anahtar satırların sayı kısmını rakam kısıtıyla yeniden okur; düzeltilmiş tam metni döndürür */
  function hedefliDuzelt(api, r, gw, gh) {
    const satirlar = tsvSatirlari(r.tsv);
    if (!satirlar.length) return { metin: r.metin, duzeltilen: 0, anahtarGuven: 0 };
    let duzeltilen = 0, anahtarGuven = 100, tarihGuven = null, tarihUyum = null;
    const TARIH = /(\d{1,2})\s?[-./]\s?(\d{1,2})\s?[-./]\s?(\d{4})/;
    const metinler = [];
    try {
      api.SetVariable('tessedit_pageseg_mode', '7');
      api.SetVariable('tessedit_char_whitelist', '0123456789*,.:/%-');
      for (const kelimeler of satirlar) {
        const duz = kelimeler.map(k => k.t).join(' ');
        const S = sade(duz);
        const tutar = TUTAR_ETIKET.test(S), sayi = !tutar && (SAYI_ETIKET.test(S) || /\d{2}[-./]\d{2}[-./]\d{4}/.test(S));
        if (!tutar && !sayi) { metinler.push(duz); continue; }
        // Anahtar satırlardaki sayıların en düşük OCR güveni: otomatik onay için alan bazında güven ölçüsü
        for (const k of kelimeler) if (/\d/.test(k.t) && k.c >= 0) anahtarGuven = Math.min(anahtarGuven, k.c);
        const tk = kelimeler.find(k => TARIH.test(k.t));
        if (tk && tarihGuven === null) tarihGuven = tk.c;
        // Sayı içeren ilk kelimeden itibaren satırın sağ kısmı
        let i = kelimeler.findIndex((k, j) => j > 0 && /[\d*]/.test(k.t));
        if (i < 0) i = kelimeler.findIndex(k => /\d/.test(k.t));
        if (i < 0) { metinler.push(duz); continue; }
        const parca = kelimeler.slice(i);
        // Tarih + FİŞ NO veya birden fazla etiket aynı satırdaysa rakam kısıtı etiketleri silebilir.
        if (parca.some(k => /[A-HJ-KM-NP-ZÇĞİÖŞÜ]/i.test(k.t))) { metinler.push(duz); continue; }
        const y0 = Math.min(...kelimeler.map(k => k.y)), y1 = Math.max(...kelimeler.map(k => k.y + k.h));
        const x0 = Math.max(0, parca[0].x - 6), x1 = Math.min(gw, Math.max(...parca.map(k => k.x + k.w)) + 8);
        const pay = Math.round((y1 - y0) * 0.25);
        api.SetRectangle(x0, Math.max(0, y0 - pay), x1 - x0, Math.min(gh, y1 + pay) - Math.max(0, y0 - pay));
        api.Recognize(null);
        const yeni = (api.GetUTF8Text() || '').replace(/\s+/g, ' ').trim();
        const eski = parca.map(k => k.t).join(' ');
        // Yalnızca rakam sayısı makul ise değiştir (boş ya da çok farklı okuma yok sayılır)
        const rakam = s => (s.match(/\d/g) || []).length;
        const t1 = eski.match(TARIH), t2 = yeni.match(TARIH);
        if (t1 && tarihUyum === null) tarihUyum = !!t2 && +t1[1] === +t2[1] && +t1[2] === +t2[2] && t1[3] === t2[3];
        if (yeni && rakam(yeni) >= Math.max(1, rakam(eski) - 1) && rakam(yeni) <= rakam(eski) + 3 && yeni !== eski) {
          metinler.push(kelimeler.slice(0, i).map(k => k.t).join(' ') + ' ' + yeni);
          duzeltilen++;
        } else metinler.push(duz);
      }
    } finally {
      api.SetVariable('tessedit_char_whitelist', '');
    }
    return { metin: metinler.join('\n'), duzeltilen, anahtarGuven, tarihGuven, tarihUyum };
  }

  /**
   * 1. geçiş: ön işleme + okuma + hedefli düzeltme.
   * @param img { g: Uint8Array (gri), w, h }
   * @returns {{ metin, guven, on: { g, w, h, dortgen, kirpildi }, duzeltilen }}
   */
  function ocrOku(M, api, O, img, { psm = 4, hedefli = true, dortgen = null } = {}) {
    const on = O.isle(img.g, img.w, img.h, { dortgen });
    const r = tani(M, api, O.pgm(on.g, on.w, on.h), psm);
    let metin = r.metin, duzeltilen = 0, anahtarGuven = null, tarihGuven = null, tarihUyum = null;
    if (hedefli) ({ metin, duzeltilen, anahtarGuven, tarihGuven, tarihUyum } = hedefliDuzelt(api, r, on.w, on.h));
    return { metin, hamMetin: r.metin, guven: r.guven, anahtarGuven, tarihGuven, tarihUyum, on, duzeltilen };
  }

  /** 2. geçiş: ikilileştirilmiş görüntü ve farklı sayfa düzeni */
  function ikinciGecis(M, api, O, on, { psm = 6, hedefli = true, ham = false } = {}) {
    const b = ham ? on.g : O.sauvola(on.g, on.w, on.h);
    const r = tani(M, api, O.pgm(b, on.w, on.h), psm);
    let metin = r.metin, duzeltilen = 0;
    if (hedefli) ({ metin, duzeltilen } = hedefliDuzelt(api, r, on.w, on.h));
    return { metin, hamMetin: r.metin, guven: r.guven, duzeltilen };
  }

  const api = { ocrOku, ikinciGecis, hedefliDuzelt, tsvSatirlari };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  kok.AlpelloOcr = api;
})(typeof self !== 'undefined' ? self : globalThis);
