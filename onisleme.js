// ALPELLO Mobil — fiş görüntüsü ön işleme (harici kütüphane yok; OCR işçisinde ve testlerde aynı kod çalışır)
// Adımlar: gri ton → fiş kenarlarını bulma → perspektif düzeltme ve kırpma → gölge/arka plan giderme
//          → kontrast germe ve hafif keskinleştirme. İkinci geçiş için Sauvola ikilileştirme.
(function (kok) {
  'use strict';

  function gri(rgba, w, h) {
    const g = new Uint8Array(w * h);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    return g;
  }

  /** Alan ortalamasıyla küçültme */
  function kucult(g, w, h, enfazla) {
    const o = Math.min(1, enfazla / Math.max(w, h));
    const W = Math.max(1, Math.round(w * o)), H = Math.max(1, Math.round(h * o));
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      const y0 = Math.floor(y / o), y1 = Math.min(h, Math.max(y0 + 1, Math.floor((y + 1) / o)));
      for (let x = 0; x < W; x++) {
        const x0 = Math.floor(x / o), x1 = Math.min(w, Math.max(x0 + 1, Math.floor((x + 1) / o)));
        let t = 0;
        for (let yy = y0; yy < y1; yy++) for (let xx = x0, p = yy * w + x0; xx < x1; xx++, p++) t += g[p];
        out[y * W + x] = t / ((y1 - y0) * (x1 - x0));
      }
    }
    return { g: out, w: W, h: H, o };
  }

  function integral(g, w, h) {
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; }
    }
    return I;
  }
  function kutuToplam(I, w, h, x, y, r) {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    const W = w + 1;
    return { t: I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0], n: (x1 - x0) * (y1 - y0) };
  }
  function kutuBulanik(g, w, h, r) {
    const I = integral(g, w, h), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = kutuToplam(I, w, h, x, y, r); out[y * w + x] = k.t / k.n; }
    return out;
  }

  function otsu(g) {
    const hist = new Float64Array(256);
    for (let i = 0; i < g.length; i++) hist[g[i]]++;
    let toplam = 0; for (let i = 0; i < 256; i++) toplam += i * hist[i];
    let wB = 0, sB = 0, enIyi = 0, esik = 127;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = g.length - wB; if (!wF) break;
      sB += t * hist[t];
      const mB = sB / wB, mF = (toplam - sB) / wF, v = wB * wF * (mB - mF) ** 2;
      if (v > enIyi) { enIyi = v; esik = t; }
    }
    return esik;
  }

  /** İkili maskede kutu genişletme (dilate) / daraltma (erode) */
  function morf(m, w, h, r, genislet) {
    const I = integral(m, w, h), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = kutuToplam(I, w, h, x, y, r);
      out[y * w + x] = genislet ? (k.t > 0 ? 1 : 0) : (k.t === k.n ? 1 : 0);
    }
    return out;
  }

  /** En büyük bağlı bileşen (4-komşu) */
  function enBuyukBilesen(m, w, h) {
    const etiket = new Int32Array(w * h), yigin = new Int32Array(w * h);
    let enIyi = null, no = 0;
    for (let s = 0; s < m.length; s++) {
      if (!m[s] || etiket[s]) continue;
      no++;
      let n = 0, top = 0, minX = w, maxX = 0, minY = h, maxY = 0, kenar = 0;
      yigin[top++] = s; etiket[s] = no;
      while (top) {
        const p = yigin[--top], x = p % w, y = (p / w) | 0;
        n++;
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) kenar++;
        if (x > 0 && m[p - 1] && !etiket[p - 1]) { etiket[p - 1] = no; yigin[top++] = p - 1; }
        if (x < w - 1 && m[p + 1] && !etiket[p + 1]) { etiket[p + 1] = no; yigin[top++] = p + 1; }
        if (y > 0 && m[p - w] && !etiket[p - w]) { etiket[p - w] = no; yigin[top++] = p - w; }
        if (y < h - 1 && m[p + w] && !etiket[p + w]) { etiket[p + w] = no; yigin[top++] = p + w; }
      }
      if (!enIyi || n > enIyi.n) enIyi = { no, n, minX, maxX, minY, maxY, kenar };
    }
    return enIyi ? { ...enIyi, etiket } : null;
  }

  const alan = q => Math.abs(q.reduce((a, p, i) => { const r = q[(i + 1) % 4]; return a + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2;
  const uzaklik = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  /** Bileşenden köşe dörtgeni ve tutarlılık puanı */
  function dortgenCikar(c, k, w, h) {
    let tl = [0, 0], tr = [0, 0], br = [0, 0], bl = [0, 0];
    let a1 = Infinity, a2 = -Infinity, a3 = -Infinity, a4 = Infinity;
    for (let y = c.minY; y <= c.maxY; y++) for (let x = c.minX; x <= c.maxX; x++) {
      if (c.etiket[y * k.w + x] !== c.no) continue;
      const s = x + y, d = x - y;
      if (s < a1) { a1 = s; tl = [x, y]; }
      if (s > a2) { a2 = s; br = [x, y]; }
      if (d > a3) { a3 = d; tr = [x, y]; }
      if (d < a4) { a4 = d; bl = [x, y]; }
    }
    let q = [tl, tr, br, bl], guven = 'dortgen';
    const qa = alan(q);
    // Uyum, bileşenin dışbükey zarfıyla ölçülür (kenara değen yazıların açtığı girintiler sonucu bozmaz)
    const za = zarfAlani(c, k.w);
    const uyum = Math.min(qa, za) / Math.max(qa, za);
    if (uyum < 0.82 || Math.min(uzaklik(tl, tr), uzaklik(tl, bl)) < 20) {
      q = [[c.minX, c.minY], [c.maxX, c.minY], [c.maxX, c.maxY], [c.minX, c.maxY]];
      guven = 'kutu';
    }
    const mx = q.reduce((a, p) => a + p[0], 0) / 4, my = q.reduce((a, p) => a + p[1], 0) / 4;
    const dortgen = q.map(([x, y]) => [
      Math.min(w - 1, Math.max(0, (mx + (x - mx) * 1.03) / k.o)),
      Math.min(h - 1, Math.max(0, (my + (y - my) * 1.03) / k.o)),
    ]);
    return { dortgen, guven, uyum, oran: c.n / (k.w * k.h) };
  }

  /** Bileşenin dışbükey zarf alanı (satır başı/sonu noktalarından monoton zincir) */
  function zarfAlani(c, w) {
    const p = [];
    for (let y = c.minY; y <= c.maxY; y++) {
      let a = -1, b = -1;
      for (let x = c.minX; x <= c.maxX; x++) if (c.etiket[y * w + x] === c.no) { if (a < 0) a = x; b = x; }
      if (a >= 0) { p.push([a, y]); if (b !== a) p.push([b, y]); }
    }
    if (p.length < 3) return 0;
    p.sort((u, v) => u[0] - v[0] || u[1] - v[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const alt = [], ust = [];
    for (const q of p) { while (alt.length >= 2 && cr(alt[alt.length - 2], alt[alt.length - 1], q) <= 0) alt.pop(); alt.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (ust.length >= 2 && cr(ust[ust.length - 2], ust[ust.length - 1], q) <= 0) ust.pop(); ust.push(q); }
    const z = alt.slice(0, -1).concat(ust.slice(0, -1));
    let A = 0;
    for (let i = 0; i < z.length; i++) { const a = z[i], b = z[(i + 1) % z.length]; A += a[0] * b[1] - b[0] * a[1]; }
    return Math.abs(A) / 2;
  }

  /** Delikleri (yazı) doldurur: kenara ulaşamayan arka plan pikselleri maskeye katılır */
  function delikDoldur(m, w, h) {
    const dis = new Uint8Array(w * h), y = [];
    for (let x = 0; x < w; x++) { y.push(x, (h - 1) * w + x); }
    for (let r = 0; r < h; r++) { y.push(r * w, r * w + w - 1); }
    for (const p of y) if (!m[p]) dis[p] = 1;
    const yigin = y.filter(p => !m[p]);
    while (yigin.length) {
      const p = yigin.pop(), x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q < 0 || q >= m.length || m[q] || dis[q]) continue;
        dis[q] = 1; yigin.push(q);
      }
    }
    const out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = m[i] || !dis[i] ? 1 : 0;
    return out;
  }

  /**
   * Fişi arka plandan ayırır. İki aday denenir:
   *  A) Logaritmik parlaklıkta kenar haritası: gölge çarpımsal ve yumuşak olduğu için kaybolur,
   *     kâğıt–masa sınırı keskin kenar olarak kalır. Kenarlarla çevrili, görüntü kenarına değmeyen en büyük bölge.
   *  B) Parlaklık eşiği (Otsu): düzgün ışıkta ve açık zemin olmayan durumlarda.
   * @returns {{ dortgen: number[][] (sol-üst, sağ-üst, sağ-alt, sol-alt), guven: string } | null}
   */
  function fisBul(g, w, h) {
    const k = kucult(g, w, h, 480);
    const b = kutuBulanik(k.g, k.w, k.h, 1);
    const adaylar = [];

    // A) Kenar tabanlı
    const L = new Float32Array(b.length);
    for (let i = 0; i < b.length; i++) L[i] = Math.log(b[i] + 8);
    const E = new Float32Array(b.length);
    for (let y = 1; y < k.h - 1; y++) for (let x = 1; x < k.w - 1; x++) {
      const p = y * k.w + x;
      const gx = L[p + 1] - L[p - 1] + 0.5 * (L[p - k.w + 1] - L[p - k.w - 1] + L[p + k.w + 1] - L[p + k.w - 1]);
      const gy = L[p + k.w] - L[p - k.w] + 0.5 * (L[p + k.w - 1] - L[p - k.w - 1] + L[p + k.w + 1] - L[p - k.w + 1]);
      E[p] = Math.hypot(gx, gy);
    }
    const sirali = Float32Array.from(E).sort();
    const esikE = Math.max(0.12, sirali[Math.floor(sirali.length * 0.9)]);
    let ic = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) ic[i] = E[i] < esikE ? 1 : 0;
    // kenar çizgilerini kalınlaştır (iç bölgeyi daralt), bölgeyi bul, sonra geri genişlet
    ic = morf(ic, k.w, k.h, 1, false);
    const icler = icBilesenler(ic, k.w, k.h);
    const kenarAdaylari = [];
    for (const cA of icler) {
      let m = new Uint8Array(b.length);
      for (let i = 0; i < m.length; i++) m[i] = cA.etiket[i] === cA.no ? 1 : 0;
      m = delikDoldur(morf(m, k.w, k.h, 2, true), k.w, k.h);
      const c2 = enBuyukBilesen(m, k.w, k.h);
      if (c2) kenarAdaylari.push({ ...dortgenCikar(c2, k, w, h), yontem: 'kenar', kenar: c2.kenar, merkez: [(c2.minX + c2.maxX) / 2 / k.o, (c2.minY + c2.maxY) / 2 / k.o], kutu: [c2.minX / k.o, c2.minY / k.o, c2.maxX / k.o, c2.maxY / k.o] });
    }
    if (kenarAdaylari.length) adaylar.push(kenarAdaylari[0]);

    // B) Parlaklık eşiği
    const t = otsu(b);
    let m = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) m[i] = b[i] > t ? 1 : 0;
    m = morf(morf(m, k.w, k.h, 3, true), k.w, k.h, 3, false);
    m = morf(morf(m, k.w, k.h, 2, false), k.w, k.h, 2, true);
    const cB = enBuyukBilesen(m, k.w, k.h);
    if (cB) adaylar.push({ ...dortgenCikar(cB, k, w, h), yontem: 'esik', kenar: cB.kenar });
    // Eşik yönteminin tüm ayrık bölgeleri (çoklu fiş için; küçük ve yazısı yoğun fişler kenar yönteminde bölünebilir)
    const esikAdaylari = [];
    for (const c of icBilesenler(delikDoldur(m, k.w, k.h), k.w, k.h)) {
      const t = enBuyukBilesen(c.etiket.map(v => (v === c.no ? 1 : 0)), k.w, k.h);
      if (t) esikAdaylari.push({ ...dortgenCikar(t, k, w, h), yontem: 'esik', kenar: t.kenar, merkez: [(t.minX + t.maxX) / 2 / k.o, (t.minY + t.maxY) / 2 / k.o], kutu: [t.minX / k.o, t.minY / k.o, t.maxX / k.o, t.maxY / k.o] });
    }

    const gecerli = adaylar.filter(a => a.oran >= 0.04 && a.oran <= 0.93 && a.kenar <= (k.w + k.h) * 0.6);
    // Birden fazla fiş: kenar yönteminde en büyüğün en az %20'si kadar, dörtgene iyi uyan ayrı bölgeler
    // İki yöntemin adayları birleştirilir; aynı fişe ait olanlardan (merkezi diğerinin kutusunda) daha büyüğü kalır
    const icinde = (a, b) => a.merkez[0] > b.kutu[0] && a.merkez[0] < b.kutu[2] && a.merkez[1] > b.kutu[1] && a.merkez[1] < b.kutu[3];
    const havuz = [...kenarAdaylari, ...esikAdaylari].filter(a => a.guven === 'dortgen' && a.oran >= 0.012 && a.oran <= 0.6 && a.kenar <= 2)
      .sort((a, b) => b.oran - a.oran);
    const coklu = [];
    for (const a of havuz) if (!coklu.some(b => icinde(a, b) || icinde(b, a))) coklu.push(a);
    const enBuyuk = coklu[0]?.oran || 0;
    for (let i = coklu.length - 1; i > 0; i--) if (coklu[i].oran < enBuyuk * 0.2) coklu.splice(i, 1);
    if (coklu.length >= 2) {
      // Okuma sırası: önce yukarıdan aşağı satırlar, satır içinde soldan sağa
      const satirH = Math.max(...coklu.map(a => Math.abs(a.dortgen[3][1] - a.dortgen[0][1]))) * 0.5;
      coklu.sort((x, y) => (Math.abs(x.merkez[1] - y.merkez[1]) < satirH ? x.merkez[0] - y.merkez[0] : x.merkez[1] - y.merkez[1]));
      return { dortgen: coklu[0].dortgen, guven: 'coklu', tumu: coklu.map(a => a.dortgen) };
    }
    if (!gecerli.length) return null;
    // Tercih: dörtgene iyi uyan; eşitse daha büyük alan (gölgeyle bölünmüş fişte eşik yöntemi küçük kalır)
    gecerli.sort((x, y) => (y.guven === 'dortgen') - (x.guven === 'dortgen') || y.oran * y.uyum - x.oran * x.uyum);
    const s = gecerli[0];
    return { dortgen: s.dortgen, guven: s.guven + '/' + s.yontem, tumu: [s.dortgen] };
  }


  /**
   * Yazı düzeninden fiş ayırma (birbirine değen / üst üste binen fişler için).
   * 1) Kâğıt üzerindeki mürekkep pikselleri (yerel ortalamadan belirgin koyu, çevresi açık renk)
   * 2) Karakterler yan yana birleşerek satır olur
   * 3) Satırlar alt alta birleşerek fiş olur; iki satır arasında yatay bir kâğıt kenarı çizgisi varsa birleşmez
   * 4) Her fiş için yazının eğimine göre döndürülmüş dikdörtgen (kenar payıyla)
   * @returns {{ dortgenler: number[][][], ayrinti: object }}
   */
  function metinBloklari(g, w, h, esik = 0.8) {
    const W1 = w + 1, I = new Float64Array(W1 * (h + 1));
    for (let y = 0; y < h; y++) { let sat = 0; for (let x = 0; x < w; x++) { sat += g[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + sat; } }
    const R = Math.max(8, Math.round(Math.min(w, h) / 90));
    const kagit = otsu(g) * 0.9;
    const murekkep = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
        const m = (I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0));
        if (m > kagit && g[y * w + x] < m * esik) murekkep[y * w + x] = 1;
      }
    }
    // Bağlı bileşenler (karakter adayları)
    const etiket = new Int32Array(w * h), yigin = new Int32Array(w * h);
    const C = [];
    for (let p0 = 0; p0 < w * h; p0++) {
      if (!murekkep[p0] || etiket[p0]) continue;
      const no = C.length + 1;
      let n = 0, x1 = w, y1 = h, x2 = 0, y2 = 0, sp = 0, koyu = 255;
      yigin[sp++] = p0; etiket[p0] = no;
      while (sp) {
        const p = yigin[--sp], x = p % w, y = (p - x) / w; n++; if (g[p] < koyu) koyu = g[p];
        if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (murekkep[q] && !etiket[q]) { etiket[q] = no; yigin[sp++] = q; }
        }
      }
      C.push({ id: no, x1, y1, x2, y2, n, koyu, bh: y2 - y1 + 1, bw: x2 - x1 + 1 });
    }
    const hMax = Math.max(40, h / 25);
    const K = C.filter(c => c.bh >= 4 && c.bh <= hMax && c.n >= 5 && c.bw <= c.bh * 8 + 12 && c.n <= c.bw * c.bh * 0.95);
    if (K.length < 30) return { dortgenler: [], ayrinti: { karakter: K.length } };
    let hm0 = K.map(c => c.bh).sort((a, b) => a - b)[K.length >> 1];
    // Kâğıt kenarındaki ince gri çizgi parçaları (uzun ve ince) harf değildir
    // ve kâğıttan bile açık renkli parçalar baskı değildir
    for (let i = K.length - 1; i >= 0; i--) {
      const c = K[i];
      if ((c.bh > 1.5 * hm0 && c.bw <= 2) || (c.bh > 1.7 * hm0 && c.bw < 0.4 * c.bh) || (c.koyu > kagit * 1.05 && c.bw <= 0.35 * c.bh)) K.splice(i, 1);
    }
    hm0 = K.map(c => c.bh).sort((a, b) => a - b)[K.length >> 1];
    // Karakter maskesi: yalnızca karakter boyutundaki bileşenler (kâğıt kenarı gölgesi ve masa dokusu hariç)
    const karakter = new Uint8Array(w * h);
    const tut = new Uint8Array(C.length + 1);
    for (const c of K) tut[c.id] = 1;
    // Koyu basılmış kesik çizgi, nokta ve tireler de yazıdır (ayraç satırı kâğıt kenarı sanılmasın)
    for (const c of C) if (!tut[c.id] && c.bh <= hm0 && c.bw <= 3 * hm0 && c.koyu < kagit * 0.5) tut[c.id] = 1;
    for (let p = 0; p < w * h; p++) if (etiket[p] && tut[etiket[p]]) karakter[p] = 1;
    // Yırtık kenar dişleri ve noktalama satır oluşturmasın: yazı yüksekliğinin yarısından kısa bileşenler satır kurmaz
    const K2 = K.filter(c => c.bh >= 0.5 * hm0);
    K.length = 0; K.push(...K2);
    const hm = K.map(c => c.bh).sort((a, b) => a - b)[K.length >> 1];

    const ortam = typeof process !== 'undefined' && process.env ? process.env : {};
    const KENAR_T = +ortam.KENAR_T || 24, SIRT_T = +ortam.SIRT_T || 22, SATIR_K = +ortam.SATIR_K || 1.3, TOL = ortam.TOL ? +ortam.TOL : 0, KENAR_ORAN = +ortam.KENAR_ORAN || 0.55;
    // Birleşim kümesi
    const kok_ = n => { const p = Int32Array.from({ length: n }, (_, i) => i); return p; };
    const bul = (P, i) => { while (P[i] !== i) { P[i] = P[P[i]]; i = P[i]; } return i; };
    const birles = (P, a, b) => { a = bul(P, a); b = bul(P, b); if (a !== b) P[b] = a; };

    // Sınır pikseli: basamak (kâğıt–masa) ya da iki yanı açık ince koyu çizgi (üst üste binen kâğıtların kenarı)
    const sinirY = p => Math.abs(g[p + 2 * w] - g[p - 2 * w]) >= KENAR_T || Math.min(g[p + 3 * w], g[p - 3 * w]) - g[p] >= SIRT_T;
    const sinirX = p => Math.abs(g[p + 2] - g[p - 2]) >= KENAR_T || Math.min(g[p + 3], g[p - 3]) - g[p] >= SIRT_T;
    // Kelime arasındaki boşlukta dikey kâğıt kenarı (yan yana iki fişin sınırı) var mı
    const sutunKenari = (xa, xb, ya, yb) => {
      const uz = Math.round(1.5 * (yb - ya + 1));
      ya = Math.max(0, ya - uz); yb = Math.min(h - 1, yb + uz);
      const n = yb - ya + 1;
      for (let x = Math.max(4, xa); x <= Math.min(w - 5, xb); x++) {
        let say = 0;
        for (let y = ya; y <= yb; y++) {
          const p = y * w + x;
          if (!sinirX(p)) continue;
          let yakin = false;
          for (let d = -3; d <= 3 && !yakin; d++) if (karakter[p + d]) yakin = true;
          if (!yakin) say++;
        }
        if (say >= 0.6 * n) return true;
      }
      return false;
    };
    // 2) Satırlar: dikeyde örtüşen, yatayda yakın karakterler
    K.sort((a, b) => a.x1 - b.x1);
    const P = kok_(K.length);
    for (let i = 0; i < K.length; i++) {
      const a = K[i];
      for (let j = i + 1; j < K.length; j++) {
        const b = K[j];
        const esik = SATIR_K * Math.max(a.bh, b.bh) + 2;
        if (b.x1 - a.x2 > esik + 2 * hMax) break;
        if (b.x1 - a.x2 > esik) continue;
        const ov = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
        if (ov < 0.4 * Math.min(a.bh, b.bh)) continue;
        if (Math.max(a.bh, b.bh) > 2.6 * Math.min(a.bh, b.bh)) continue;
        if (b.x1 - a.x2 > 3 && sutunKenari(a.x2 + 1, b.x1 - 1, Math.min(a.y1, b.y1), Math.max(a.y2, b.y2))) continue;
        birles(P, i, j);
      }
    }
    const satirMap = new Map();
    K.forEach((c, i) => { const r = bul(P, i); if (!satirMap.has(r)) satirMap.set(r, []); satirMap.get(r).push(c); });
    let S = [...satirMap.values()].map(cs => {
      const x1 = Math.min(...cs.map(c => c.x1)), x2 = Math.max(...cs.map(c => c.x2));
      const y1 = Math.min(...cs.map(c => c.y1)), y2 = Math.max(...cs.map(c => c.y2));
      return { cs, x1, x2, y1, y2, h: cs.map(c => c.bh).sort((a, b) => a - b)[cs.length >> 1] };
    }).filter(l => l.cs.length >= 2 || l.h >= hm * 0.7);
    S.sort((a, b) => a.y1 - b.y1);

    // 3) Fişler: alt alta satırlar; aradaki boşlukta yatay kâğıt kenarı varsa birleştirilmez
    // İki satır arasındaki boşlukta, satırlar boyunca uzanan (hafif eğimli olabilen) kesintisiz yatay kenar çizgisi aranır.
    // Harf kenarları dağınık olduğundan tek bir çizgide toplanmaz; kâğıt kenarı ise sütunların çoğunda aynı çizgidedir.
    const EGIM = [-0.08, -0.06, -0.045, -0.03, -0.015, 0, 0.015, 0.03, 0.045, 0.06, 0.08];
    const kenarVar = (a, b) => {
      const xa = Math.min(a.x1, b.x1), xb = Math.max(a.x2, b.x2);
      const pay = Math.max(2, Math.round(0.35 * hm));
      const ya = Math.max(4, a.y2 + pay), yb = Math.min(h - 5, b.y1 - pay);
      if (yb - ya < 2) return 0;
      const sutun = Math.floor((xb - xa) / 2) + 1;
      const oy = EGIM.map(() => new Map());
      for (let x = xa, k = 0; x <= xb; x += 2, k++) {
        for (let y = ya; y <= yb; y++) {
          const p = y * w + x;
          if (!sinirY(p)) continue;
          let yakin = false;
          for (let d = -3; d <= 3 && !yakin; d++) if (karakter[p + d * w]) yakin = true;
          if (yakin) continue;
          EGIM.forEach((e, ei) => {
            const c = Math.round((y - e * (x - xa)) / 2);
            for (let cc = c - TOL; cc <= c + TOL; cc++) {
              const m = oy[ei]; let s = m.get(cc); if (!s) m.set(cc, s = new Set()); s.add(k);
            }
          });
        }
      }
      let enCok = 0;
      for (const m of oy) for (const s of m.values()) if (s.size > enCok) enCok = s.size;
      return enCok / sutun;
    };
    // Dikey kâğıt kenarı: [xa, xb] aralığında, ya–yb satırları boyunca uzanan kesintisiz dikey çizgi
    const dikeyKenarAralik = (xa, xb, ya, yb) => {
      xa = Math.max(3, Math.round(xa)); xb = Math.min(w - 4, Math.round(xb));
      const satir = Math.floor((yb - ya) / 2) + 1;
      if (satir < 3 || xb <= xa) return 0;
      const oy = EGIM.map(() => new Map());
      for (let y = ya, k = 0; y <= yb; y += 2, k++) {
        for (let x = xa; x <= xb; x++) {
          const p = y * w + x;
          if (!sinirX(p)) continue;
          let yakin = false;
          for (let d = -3; d <= 3 && !yakin; d++) if (karakter[p + d]) yakin = true;
          if (yakin) continue;
          EGIM.forEach((e, ei) => {
            const c = Math.round((x - e * (y - ya)) / 2);
            for (let cc = c - TOL; cc <= c + TOL; cc++) { const m = oy[ei]; let s = m.get(cc); if (!s) m.set(cc, s = new Set()); s.add(k); }
          });
        }
      }
      let enCok = 0;
      for (const m of oy) for (const s of m.values()) if (s.size > enCok) enCok = s.size;
      return enCok / satir;
    };
    const dikeyKenar = (A, B) => dikeyKenarAralik(Math.min(A.x2, B.x1) - hm, Math.max(A.x2, B.x1) + hm, Math.max(A.y1, B.y1), Math.min(A.y2, B.y2));
    const Q = kok_(S.length);
    const baglar = [];
    for (let i = 0; i < S.length; i++) {
      const a = S[i];
      const adaylar = [];
      for (let j = 0; j < S.length; j++) {
        if (j === i) continue;
        const b = S[j];
        const merkezA = (a.y1 + a.y2) / 2, merkezB = (b.y1 + b.y2) / 2;
        if (merkezB <= merkezA + 0.5 * a.h) continue;
        const ov = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
        const bosluk = b.y1 - a.y2;
        const ortusur = ov >= Math.min(0.25 * Math.min(a.x2 - a.x1, b.x2 - b.x1), 3 * hm) && ov >= hm;
        // Ortalanmış başlığın son satırı ile hemen altındaki sol/sağ sütun satırı: yatayda yakın, dikeyde bitişik
        const bitisik = ov >= -1.5 * hm && bosluk <= 3.5 * hm;
        if (!ortusur && !bitisik) continue;
        if (bosluk > 9 * hm) continue;
        adaylar.push({ j, bosluk });
      }
      adaylar.sort((x, y) => x.bosluk - y.bosluk);
      for (const { j, bosluk } of adaylar.slice(0, 2)) {
        const b = S[j];
        const ov = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
        let oran = bosluk > 0.8 * hm ? kenarVar(a, b) : 0;
        // Yatayda örtüşmeyen (bitişik) bağ: aralarında dikey kâğıt kenarı varsa yan yana iki ayrı fiştir
        if (ov < hm) {
          const [L, R] = a.x1 < b.x1 ? [a, b] : [b, a];
          const dk = dikeyKenarAralik(Math.min(L.x2, R.x1) - hm, Math.max(L.x2, R.x1) + hm, Math.min(a.y1, b.y1), Math.max(a.y2, b.y2));
          if (dk >= 0.3) oran = 1;
        }
        const bagla = !(oran >= KENAR_ORAN || (bosluk >= 4 * hm && oran >= 0.3));
        baglar.push({ i, j, bosluk: Math.round(bosluk), kenar: Math.round(oran * 100), bagla });
        if (bagla) birles(Q, i, j);
      }
    }
    const fisMap = new Map();
    S.forEach((l, i) => { const r = bul(Q, i); if (!fisMap.has(r)) fisMap.set(r, []); fisMap.get(r).push(l); });
    // 4) Eğim ve döndürülmüş dikdörtgen
    const cerceve = ls => {
      const egimler = [];
      for (const l of ls) {
        if (l.cs.length < 4) continue;
        const pts = l.cs.map(c => [(c.x1 + c.x2) / 2, c.y2]);
        const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
        let sxx = 0, sxy = 0; for (const [x, y] of pts) { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); }
        if (sxx > 0) for (let k = 0; k < l.cs.length; k++) egimler.push(sxy / sxx);
      }
      egimler.sort((a, b) => a - b);
      const t = egimler.length ? Math.atan(egimler[egimler.length >> 1]) : 0;
      const cs = Math.cos(t), sn = Math.sin(t);
      let u1 = Infinity, u2 = -Infinity, v1 = Infinity, v2 = -Infinity;
      for (const l of ls) for (const c of l.cs) for (const [x, y] of [[c.x1, c.y1], [c.x2, c.y1], [c.x2, c.y2], [c.x1, c.y2]]) {
        const u = x * cs + y * sn, v = -x * sn + y * cs;
        if (u < u1) u1 = u; if (u > u2) u2 = u; if (v < v1) v1 = v; if (v > v2) v2 = v;
      }
      return { ls, cs, sn, u1, u2, v1, v2, alan: (u2 - u1) * (v2 - v1), harf: ls.reduce((a, l) => a + l.cs.length, 0) };
    };
    const icindeOrani = (A, B) => {
      let ic = 0;
      for (const l of B.ls) {
        const x = (l.x1 + l.x2) / 2, y = (l.y1 + l.y2) / 2;
        const u = x * A.cs + y * A.sn, v = -x * A.sn + y * A.cs;
        if (u >= A.u1 - hm && u <= A.u2 + hm && v >= A.v1 - hm && v <= A.v2 + hm) ic++;
      }
      return ic / B.ls.length;
    };
    // Aynı fişin kopuk parçaları (ör. başlıktan ayrılmış sol sütun): büyük parçanın çerçevesi içinde kalan parça ona katılır
    let F = [...fisMap.values()].map(cerceve).sort((a, b) => b.harf - a.harf);
    for (let degisti = true; degisti;) {
      degisti = false;
      outer: for (let a = 0; a < F.length; a++) for (let b = 0; b < F.length; b++) {
        if (a === b || F[b].harf > F[a].harf) continue;
        if (icindeOrani(F[a], F[b]) >= 0.6) {
          F[a] = cerceve([...F[a].ls, ...F[b].ls]); F.splice(b, 1); degisti = true; break outer;
        }
      }
    }
    // Yan yana parçalar (aynı fişin sol ve sağ sütunu): arada dikey kâğıt kenarı yoksa birleşir.
    // Yan yana duran iki ayrı fişin arasında her zaman kâğıt kenarı vardır.
    const kutu = f => ({ x1: Math.min(...f.ls.map(l => l.x1)), x2: Math.max(...f.ls.map(l => l.x2)), y1: Math.min(...f.ls.map(l => l.y1)), y2: Math.max(...f.ls.map(l => l.y2)) });
    for (let degisti = true; degisti;) {
      degisti = false;
      dis: for (let a = 0; a < F.length; a++) for (let b = 0; b < F.length; b++) {
        if (a === b) continue;
        const A = kutu(F[a]), B = kutu(F[b]);
        if (B.x1 < A.x1) continue; // B sağda
        const dikOrt = Math.min(A.y2, B.y2) - Math.max(A.y1, B.y1);
        if (dikOrt < 3 * hm) continue;
        if (B.x1 - A.x2 > 8 * hm) continue;
        // Aynı fişin iki sütunu aynı yazdırma satırlarını paylaşır: sağdaki parçanın satırlarının çoğu soldakiyle aynı hizadadır
        const solY = F[a].ls.map(l => (l.y1 + l.y2) / 2);
        // Yalnızca iki parçanın dikeyde ortak olduğu bölgedeki satırlar sayılır
        const ortak = F[b].ls.filter(l => { const y = (l.y1 + l.y2) / 2; return y >= A.y1 - hm && y <= A.y2 + hm; });
        const hizaliSay = ortak.filter(l => { const y = (l.y1 + l.y2) / 2; return solY.some(z => Math.abs(z - y) <= 0.35 * hm); }).length;
        if (hizaliSay < 3 || hizaliSay / ortak.length < 0.7) continue;
        if (dikeyKenar(A, B) >= 0.3) continue;
        F[a] = cerceve([...F[a].ls, ...F[b].ls]); F.splice(b, 1); degisti = true; break dis;
      }
    }
    F = F.filter(f => f.ls.length >= 5 && f.harf >= 30);
    const dortgenler = F.map(f => {
      let { cs, sn, u1, u2, v1, v2 } = f;
      const pay = 1.5 * hm;
      u1 -= pay; u2 += pay; v1 -= pay; v2 += pay;
      const geri = (u, v) => [u * cs - v * sn, u * sn + v * cs];
      return { q: [geri(u1, v1), geri(u2, v1), geri(u2, v2), geri(u1, v2)], m: geri((u1 + u2) / 2, (v1 + v2) / 2), yuk: v2 - v1 };
    });
    // Okuma sırası
    const satirH = dortgenler.length ? Math.min(...dortgenler.map(d => d.yuk)) * 0.5 : 0;
    dortgenler.sort((x, y) => (Math.abs(x.m[1] - y.m[1]) < satirH ? x.m[0] - y.m[0] : x.m[1] - y.m[1]));
    return { dortgenler: dortgenler.map(d => d.q), ayrinti: { kumeler: F.map(f => f.ls.map(l => [l.x1, l.y1, l.x2, l.y2])), karakter: K.length, hm, satir: S.length, fis: F.length, baglar, satirlar: S.map(l => [l.x1, l.y1, l.x2, l.y2]) } };
  }

  /** Görüntü kenarına değmeyen bölgeler (büyükten küçüğe); masa genellikle kenara değer */
  function icBilesenler(m, w, h) {
    const etiket = new Int32Array(w * h), yigin = new Int32Array(w * h);
    const out = [];
    let no = 0;
    for (let s = 0; s < m.length; s++) {
      if (!m[s] || etiket[s]) continue;
      no++;
      let n = 0, top = 0, kenar = 0;
      yigin[top++] = s; etiket[s] = no;
      while (top) {
        const p = yigin[--top], x = p % w, y = (p / w) | 0;
        n++;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) kenar++;
        if (x > 0 && m[p - 1] && !etiket[p - 1]) { etiket[p - 1] = no; yigin[top++] = p - 1; }
        if (x < w - 1 && m[p + 1] && !etiket[p + 1]) { etiket[p + 1] = no; yigin[top++] = p + 1; }
        if (y > 0 && m[p - w] && !etiket[p - w]) { etiket[p - w] = no; yigin[top++] = p - w; }
        if (y < h - 1 && m[p + w] && !etiket[p + w]) { etiket[p + w] = no; yigin[top++] = p + w; }
      }
      if (kenar <= 2 && n >= w * h * 0.01) out.push({ no, n });
    }
    return out.sort((a, b) => b.n - a.n).slice(0, 8).map(c => ({ ...c, etiket }));
  }

  /** Görüntü kenarına değmeyen en büyük bölge (masa genellikle kenara değer) */
  function enBuyukIcBilesen(m, w, h, parlaklik) {
    const etiket = new Int32Array(w * h), yigin = new Int32Array(w * h);
    let enIyi = null, no = 0;
    for (let s = 0; s < m.length; s++) {
      if (!m[s] || etiket[s]) continue;
      no++;
      let n = 0, top = 0, kenar = 0, toplam = 0;
      yigin[top++] = s; etiket[s] = no;
      while (top) {
        const p = yigin[--top], x = p % w, y = (p / w) | 0;
        n++; toplam += parlaklik[p];
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) kenar++;
        if (x > 0 && m[p - 1] && !etiket[p - 1]) { etiket[p - 1] = no; yigin[top++] = p - 1; }
        if (x < w - 1 && m[p + 1] && !etiket[p + 1]) { etiket[p + 1] = no; yigin[top++] = p + 1; }
        if (y > 0 && m[p - w] && !etiket[p - w]) { etiket[p - w] = no; yigin[top++] = p - w; }
        if (y < h - 1 && m[p + w] && !etiket[p + w]) { etiket[p + w] = no; yigin[top++] = p + w; }
      }
      if (kenar > 2 || n < w * h * 0.03) continue;
      if (!enIyi || n > enIyi.n) enIyi = { no, n };
    }
    return enIyi ? { ...enIyi, etiket } : null;
  }

  /** Dikdörtgen hedeften dörtgen kaynağa homografi (8 bilinmeyenli doğrusal sistem) */
  function homografi(hedef, kaynak) {
    const A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = hedef[i], [u, v] = kaynak[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        B[r] -= f * B[c];
      }
    }
    return B.map((b, i) => b / A[i][i]);
  }

  /** Perspektif düzeltme + kırpma (çift doğrusal örnekleme) */
  function duzelt(g, w, h, q, hedefGenislik) {
    const sw = Math.max(uzaklik(q[0], q[1]), uzaklik(q[3], q[2]));
    const sh = Math.max(uzaklik(q[0], q[3]), uzaklik(q[1], q[2]));
    let o = Math.min(2.5, Math.max(0.5, hedefGenislik / sw));
    if (sw * sh * o * o > 14e6) o = Math.sqrt(14e6 / (sw * sh));
    const W = Math.max(8, Math.round(sw * o)), H = Math.max(8, Math.round(sh * o));
    const M = homografi([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], q);
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const d = M[6] * x + M[7] * y + 1;
        const u = (M[0] * x + M[1] * y + M[2]) / d, v = (M[3] * x + M[4] * y + M[5]) / d;
        const x0 = Math.floor(u), y0 = Math.floor(v);
        if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) { out[y * W + x] = 255; continue; }
        const fx = u - x0, fy = v - y0, p = y0 * w + x0;
        out[y * W + x] = (g[p] * (1 - fx) + g[p + 1] * fx) * (1 - fy) + (g[p + w] * (1 - fx) + g[p + w + 1] * fx) * fy;
      }
    }
    return { g: out, w: W, h: H };
  }

  /** Ölçekleme (kırpma yapılamadığında yazı boyutunu OCR için uygun hale getirmek için) */
  function olcekle(g, w, h, o) {
    if (Math.abs(o - 1) < 0.05) return { g, w, h };
    return duzelt(g, w, h, [[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]], w * o);
  }

  /** Gölge ve düzensiz aydınlatmayı giderir: arka plan (kâğıt) parlaklığı tahmin edilip bölünür */
  function golgeGider(g, w, h) {
    const f = Math.max(4, Math.round(Math.min(w, h) / 120));
    const W = Math.ceil(w / f), H = Math.ceil(h / f);
    let bg = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      // Blok içindeki parlak piksellerin (kâğıt) %90'lık dilimine yakın değer
      let m = 0, m2 = 0;
      for (let yy = y * f; yy < Math.min(h, y * f + f); yy++) for (let xx = x * f; xx < Math.min(w, x * f + f); xx++) {
        const v = g[yy * w + xx]; if (v > m) { m2 = m; m = v; } else if (v > m2) m2 = v;
      }
      bg[y * W + x] = m2 || m;
    }
    // Yazı bloklarını kapatmak için maksimum süzgeci, ardından yumuşatma
    for (let i = 0; i < 2; i++) {
      const t = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let m = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < W && yy < H && bg[yy * W + xx] > m) m = bg[yy * W + xx];
        }
        t[y * W + x] = m;
      }
      bg = t;
    }
    bg = kutuBulanik(bg, W, H, 3);
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const fy = Math.min(H - 1.001, Math.max(0, y / f - 0.5)), y0 = Math.floor(fy), ay = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.min(W - 1.001, Math.max(0, x / f - 0.5)), x0 = Math.floor(fx), ax = fx - x0;
        const p = y0 * W + x0;
        const b = (bg[p] * (1 - ax) + bg[p + 1] * ax) * (1 - ay) + (bg[p + W] * (1 - ax) + bg[p + W + 1] * ax) * ay;
        out[y * w + x] = Math.min(255, (g[y * w + x] * 255) / Math.max(b, 24));
      }
    }
    return out;
  }

  /** Yüzdelik dilimlere göre kontrast germe */
  function kontrast(g, alt = 0.01, ust = 0.5) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < g.length; i++) hist[g[i]]++;
    let lo = 0, hi = 255, s = 0;
    while (lo < 255 && (s += hist[lo]) < g.length * alt) lo++;
    s = 0; while (hi > lo + 1 && (s += hist[hi]) < g.length * ust) hi--;
    const lut = new Uint8Array(256);
    for (let i = 0; i < 256; i++) lut[i] = Math.max(0, Math.min(255, Math.round(((i - lo) * 255) / Math.max(1, hi - lo))));
    for (let i = 0; i < g.length; i++) g[i] = lut[g[i]];
    return g;
  }

  /** Hafif keskinleştirme (unsharp mask) */
  function keskinlestir(g, w, h, miktar = 0.6) {
    const b = kutuBulanik(g, w, h, 1);
    for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, g[i] + miktar * (g[i] - b[i])));
    return g;
  }

  /** Sauvola yerel eşikleme (ikinci okuma geçişi için) */
  function sauvola(g, w, h, r = 20, k = 0.25) {
    const I = integral(g, w, h);
    const sq = new Float64Array(g.length);
    for (let i = 0; i < g.length; i++) sq[i] = g[i] * g[i];
    const W = w + 1, I2 = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += sq[y * w + x]; I2[(y + 1) * W + x + 1] = I2[y * W + x + 1] + s; } }
    const out = new Uint8Array(g.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
      const n = (x1 - x0) * (y1 - y0);
      const t = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
      const t2 = I2[y1 * W + x1] - I2[y0 * W + x1] - I2[y1 * W + x0] + I2[y0 * W + x0];
      const m = t / n, sd = Math.sqrt(Math.max(0, t2 / n - m * m));
      out[y * w + x] = g[y * w + x] > m * (1 + k * (sd / 128 - 1)) ? 255 : 0;
    }
    return out;
  }

  /** Leptonica'nın doğrudan okuyabildiği gri PGM (P5) dosyası */
  function pgm(g, w, h) {
    const bas = new TextEncoder().encode(`P5\n${w} ${h}\n255\n`);
    const out = new Uint8Array(bas.length + g.length);
    out.set(bas, 0); out.set(g, bas.length);
    return out;
  }

  /**
   * Tam ön işleme. Girdi gri tonlu görüntü (Uint8Array).
   * @returns {{ g, w, h, dortgen, kirpildi, guven, ms }}
   */
  function isle(g, w, h, { hedefGenislik = 1300, dortgen = null } = {}) {
    const t0 = Date.now();
    let bul = dortgen ? { dortgen, guven: 'verilen', tumu: [dortgen] } : fisBul(g, w, h);
    // Birbirine değen / üst üste binen fişler kâğıt sınırıyla ayrılamaz: yazı düzeninden ayrılır
    if (!dortgen) {
      let mb = metinBloklari(g, w, h);
      if (mb.dortgenler.length < 5 && mb.ayrinti.hm <= 10 && mb.ayrinti.satir > 150) {
        const soluk=metinBloklari(g,w,h,0.92);
        if (soluk.dortgenler.length>=4) mb=soluk;
      }
      // Yalnızca yan yana fişler varsa (ızgara düzeni) kullanılır: tek bir uzun fişin bulanık ya da bantlı yerinden
      // yanlışlıkla bölünmesini önler. Aralarında boşluk olan alt alta fişleri kâğıt yöntemi (fisBul) zaten ayırır.
      const kutu = q => ({ x1: Math.min(...q.map(p => p[0])), x2: Math.max(...q.map(p => p[0])), y1: Math.min(...q.map(p => p[1])), y2: Math.max(...q.map(p => p[1])) });
      const K = mb.dortgenler.map(kutu);
      const yanYana = K.some((a, i) => K.some((b, j) => j > i && Math.min(a.x2, b.x2) <= Math.max(a.x1, b.x1) + 0.15 * Math.min(a.x2 - a.x1, b.x2 - b.x1)
        && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) >= 0.5 * Math.min(a.y2 - a.y1, b.y2 - b.y1)));
      if (mb.dortgenler.length >= 2 && yanYana && mb.dortgenler.length >= (bul?.tumu?.length ?? 0)) bul = { dortgen: mb.dortgenler[0], guven: 'metin', tumu: mb.dortgenler };
    }
    let r;
    if (bul) r = duzelt(g, w, h, bul.dortgen, hedefGenislik);
    else r = olcekle(g, w, h, Math.min(1.5, Math.max(0.6, hedefGenislik / (w * 0.7))));
    let s = golgeGider(r.g, r.w, r.h);
    s = kontrast(s);
    s = keskinlestir(s, r.w, r.h);
    return { g: s, w: r.w, h: r.h, dortgen: bul ? bul.dortgen : null, tumu: bul ? bul.tumu : [], kirpildi: !!bul, guven: bul ? bul.guven : 'yok', ms: Date.now() - t0 };
  }

  // Geniş integral tabloları yerine tek geçişli yerel eşikleme.
  function yerelEsik(g,w,h) {
    const ort=kutuBulanik(g,w,h,Math.max(6,Math.round(w/60)));
    const sonuc=new Uint8Array(g.length);
    for(let i=0;i<g.length;i++) sonuc[i]=g[i]<ort[i]-10?0:255;
    return sonuc;
  }

  const api = { yerelEsik, gri, kucult, fisBul, metinBloklari, duzelt, golgeGider, kontrast, keskinlestir, sauvola, pgm, isle, otsu };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  kok.AlpelloOnisleme = api;
})(typeof self !== 'undefined' ? self : globalThis);
