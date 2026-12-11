// ALPELLO Mobil — fiş ayrıştırma ve doğrulama
// Tüm tutarlar kuruş cinsinden tam sayıdır (ör. 130,00 TL = 13000).
// Tarayıcıda ve Node'da (testler) çalışır; dış bağımlılık yoktur.

export const KDV_ORANLARI = [0, 1, 8, 10, 18, 20];
/** 10.07.2023'ten itibaren %8 → %10, %18 → %20 */
export const ORAN_DEGISIM_TARIHI = '2023-07-10';

// ---------------------------------------------------------------- Tutar / tarih

/** "1.234,56" | "*1.234,56 TL" | "1,234.56" | "12,5" | 12.5 → kuruş (123456) ya da null */
export function kurus(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : null;
  let s = String(v).replace(/[₺*\s]|TL/gi, '').replace(/[^\d.,-]/g, '');
  if (!/\d/.test(s)) return null;
  const neg = s.startsWith('-');
  s = s.replace(/-/g, '');
  const sv = s.lastIndexOf(','), sn = s.lastIndexOf('.');
  if (sv > -1 && sn > -1) {
    s = sv > sn ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (sv > -1) {
    const ondalik = s.length - sv - 1;
    s = (s.match(/,/g).length === 1 && ondalik <= 2) ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (sn > -1) {
    const ondalik = s.length - sn - 1;
    if (!(s.match(/\./g).length === 1 && ondalik <= 2)) s = s.replace(/\./g, '');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [tam, ond = ''] = s.split('.');
  if (tam.length > 12) return null;
  const k = Number(tam) * 100 + Number((ond + '00').slice(0, 2));
  return neg ? -k : k;
}

/** 13000 → "130,00" */
export function tl(k) {
  if (k === null || k === undefined || !Number.isFinite(k)) return '';
  const neg = k < 0; k = Math.abs(k);
  const tam = Math.floor(k / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '-' : '') + tam + ',' + String(k % 100).padStart(2, '0');
}

/** Metindeki ilk geçerli tarih → "YYYY-AA-GG" */
export function tarih(v) {
  if (!v) return null;
  const s = String(v);
  let m = s.match(/(?<!\d)(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?!\d)/);
  if (m && gecerliGun(+m[1], +m[2], +m[3])) return iso(+m[1], +m[2], +m[3]);
  const re = /(?<!\d)(\d{1,2})\s?[./,-]\s?(\d{1,2})\s?[./,-]\s?(\d{4}|\d{2})(?!\d)/g;
  while ((m = re.exec(s))) {
    let y = +m[3]; if (y < 100) y += 2000;
    if (gecerliGun(y, +m[2], +m[1])) return iso(y, +m[2], +m[1]);
  }
  return null;
}
function gecerliGun(y, a, g) {
  if (y < 2000 || y > 2099 || a < 1 || a > 12 || g < 1) return false;
  const d = new Date(Date.UTC(y, a - 1, g));
  return d.getUTCMonth() === a - 1 && d.getUTCDate() === g;
}
const iso = (y, a, g) => `${y}-${String(a).padStart(2, '0')}-${String(g).padStart(2, '0')}`;
export const tarihTR = s => (s ? s.split('-').reverse().join('.') : '');

/** Yerel saatle bugünün tarihi ("YYYY-AA-GG") */
export function bugun(d = new Date()) {
  return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

// ---------------------------------------------------------------- VKN / TCKN

/** 10 haneli Vergi Kimlik Numarası kontrol algoritması */
export function vknGecerli(v) {
  const s = String(v || '');
  if (!/^\d{10}$/.test(s)) return false;
  let t = 0;
  for (let i = 0; i < 9; i++) {
    const x = (Number(s[i]) + 9 - i) % 10;
    let y = (x * 2 ** (9 - i)) % 9;
    if (x !== 0 && y === 0) y = 9;
    t += y;
  }
  return (10 - (t % 10)) % 10 === Number(s[9]);
}

/** 11 haneli T.C. Kimlik No kontrol algoritması */
export function tcknGecerli(v) {
  const s = String(v || '');
  if (!/^[1-9]\d{10}$/.test(s)) return false;
  const d = [...s].map(Number);
  const h10 = ((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7) - (d[1] + d[3] + d[5] + d[7])) % 10 + 10) % 10;
  return h10 === d[9] && d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

export function vergiNoGecerli(v) {
  const s = String(v || '');
  return s.length === 10 ? vknGecerli(s) : s.length === 11 ? tcknGecerli(s) : false;
}

// ---------------------------------------------------------------- Metin ayrıştırma

/** Türkçe harfleri sadeleştirip büyütür; OCR'ın sık karıştırdığı işaretleri düzeltir */
function sade(s) {
  return s.toLocaleUpperCase('tr-TR')
    .replace(/[İIı]/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G')
    .replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
}

const TUTAR = /[*₺]?\s?(\d{1,3}(?:[.\s]\d{3})+[.,]\d{2}|\d+[.,]\d{2})(?!\d)/g;
function tutarlar(satir) {
  return [...satir.matchAll(TUTAR)].map(m => kurus(m[1])).filter(n => n !== null);
}
const sonTutar = s => { const t = tutarlar(s); return t.length ? t[t.length - 1] : null; };
const sadeceTutar = s => /^[*₺\s]*\d[\d.,\s]*$/.test(s) && tutarlar(s).length > 0;

// Etiket kalıpları (sade metin üzerinde; OCR'ın 0/O, 1/I karışıklıklarına toleranslı)
const RE = {
  kdvToplam: /\bT[O0]P\s*\.?\s*K[D0O]V\b|T[O0]PLAM\s*K[D0O]V|K[D0O]V\s*T[O0]PLAM|K[D0O]V\s*TUTARI\s*T[O0]P|^\s*T[O0]PKDV/,
  toplam: /\b(GENEL\s*T[O0]PLAM|T[O0]PLAM\s*TUTAR|[O0]DENECEK(\s*TUTAR)?|T[O0]PLAM|T[O0]P)\b/,
  toplamDegil: /ARA\s*T[O0]P|K[D0O]V|IND[I1]R[I1]M|ADET|MIKTAR|PARA\s*USTU|ODENEN|NAKIT\s*T[O0]P/,
  vergiEtiket: /V\s*\.?\s*K\s*\.?\s*N|VERG[I1]\s*(N[O0]|K[I1]ML[I1]K|DA[I1]RES[I1])|\bV\s*\.?\s*D\b\.?|T\s*\.?\s*C\s*\.?\s*K\s*\.?\s*N|T\s*\.?\s*C\s*\.?\s*K[I1]ML[I1]K/,
  vergiDegil: /\b(TEL|FAX|FAKS|GSM|Z\s*N[O0]|EK[UÜ]|MERS[I1]S|SAAT|ADET)\b/,
  fisNo: /(?:^|[^A-Z])(?:F[I1L|!][S5$]|BELGE)\s*(?:N[O0]|NUMARASI|#)\s*[:.]?\s*([0-9OIl|]{1,10})\b/,
  banner: /\*{2,}|H[O0]S\s*GELD|TESEKKUR|IY[I1]\s*GUNLER|MAL[I1]\s*DEGER|BILGI\s*FISI|E-?ARS[I1]V|E-?FATURA|SATIS\s*FISI/,
  adres: /\b(CAD|CADDE|SOK|SOKAK|MAH|MAHALLE|BUL|BULVAR|APT|KAT|NO\s*:|D\s*:|PLAZA|SITE)\b|\/\s*[A-Z]+$/,
  sirket: /\b(LTD|STI|A\s*\.?\s*S\s*\.?|AS|TIC|SAN|KOLL|SIRKETI|ANONIM|LIMITED|TICARET|PAZARLAMA|GIDA|MARKET|MAGAZA|AKARYAKIT|PETROL|ECZANE(SI)?|RESTORAN|LOKANTA)\b/,
  oranSatir: /(?:%|&|\bX)\s?(0?1|0?8|10|18|20)\b/,
};

/**
 * Ham OCR metninden fiş alanlarını çıkarır.
 * @returns {{ merchant, date, receiptNo, vkn, totalCents, vatCents, vatLines, payment, notlar: string[] }}
 */
export function metindenAyristir(text) {
  const satirlar = String(text || '').split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const S = satirlar.map(sade);
  const notlar = [];
  const out = { merchant: '', date: null, receiptNo: '', vkn: '', totalCents: null, vatCents: null, vatLines: [], payment: '', notlar };

  // Tarih: önce "TARİH" etiketli satır
  const tIdx = S.findIndex(s => /TAR[I1]H/.test(s) && tarih(s));
  out.date = tIdx > -1 ? tarih(satirlar[tIdx]) : tarih(satirlar.join('\n'));

  // Fiş no
  for (const s of S) {
    if (/\bZ\s*N[O0]|EK[UÜ]\s*N[O0]/.test(s) && !/F[I1L|][S5]/.test(s)) continue;
    const m = s.match(RE.fisNo);
    if (m) {
      const no = m[1].replace(/O/g, '0').replace(/[Il|]/g, '1').replace(/^0+(?=\d)/, '');
      if (/^\d+$/.test(no)) { out.receiptNo = no; break; }
    }
  }

  // VKN / TCKN
  const adaylar = [];
  S.forEach((s, i) => {
    const etiketli = RE.vergiEtiket.test(s);
    const bitisik = [s, etiketli ? (S[i + 1] || '') : ''];
    for (const parca of bitisik) {
      const temiz = parca.replace(/(\d)\s(?=\d)/g, '$1');
      for (const m of temiz.matchAll(/(?<!\d)(\d{10,11})(?!\d)/g)) {
        adaylar.push({ no: m[1], etiketli, gecerli: vergiNoGecerli(m[1]), yasakli: RE.vergiDegil.test(s) && !etiketli });
      }
    }
  });
  const secim = adaylar.find(a => a.etiketli && a.gecerli)
    || adaylar.find(a => a.etiketli)
    || adaylar.find(a => a.gecerli && !a.yasakli);
  if (secim) {
    out.vkn = secim.no;
    if (!secim.etiketli) notlar.push('VKN etiketli bir satırda bulunamadı; fişteki numarayla karşılaştırın.');
  }

  // Satıcı adı
  const ilk = satirlar.slice(0, 7).map((l, i) => ({ l, s: S[i] }))
    .filter(x => !RE.banner.test(x.s) && !tarih(x.l) && !/^\W*$/.test(x.l));
  const harfOrani = l => (l.match(/\p{L}/gu) || []).length / l.length;
  const sirket = ilk.find(x => RE.sirket.test(x.s) && !RE.adres.test(x.s) && !RE.vergiEtiket.test(x.s));
  const uygun = ilk.find(x => x.l.length >= 3 && harfOrani(x.l) > 0.6 && !RE.adres.test(x.s) && !RE.vergiEtiket.test(x.s));
  out.merchant = ((sirket || uygun)?.l || '').replace(/^[*\-=\s]+|[*\-=\s]+$/g, '');

  // KDV toplamı ve genel toplam
  for (let i = 0; i < S.length; i++) {
    if (RE.kdvToplam.test(S[i]) && out.vatCents === null) {
      const k = sonTutar(satirlar[i]) ?? (S[i + 1] && sadeceTutar(satirlar[i + 1]) ? sonTutar(satirlar[i + 1]) : null);
      if (k !== null) out.vatCents = k;
    }
  }
  const toplamAday = [];
  for (let i = 0; i < S.length; i++) {
    if (RE.toplam.test(S[i]) && !RE.toplamDegil.test(S[i])) {
      const k = sonTutar(satirlar[i]) ?? (S[i + 1] && sadeceTutar(satirlar[i + 1]) ? sonTutar(satirlar[i + 1]) : null);
      if (k !== null) toplamAday.push(k);
    }
  }
  if (toplamAday.length) out.totalCents = Math.max(...toplamAday);
  else {
    // Toplam satırı okunamadıysa ödeme satırı (NAKİT / KREDİ KARTI) yedek olarak kullanılır
    const odeme = S.findIndex(s => /NAKIT|KRED[I1]\s*KART|BANKA\s*KART/.test(s) && !/PARA\s*USTU/.test(s));
    if (odeme > -1) {
      const k = sonTutar(satirlar[odeme]);
      if (k !== null) { out.totalCents = k; notlar.push('Toplam, ödeme satırından alındı.'); }
    }
  }

  // Oran bazında KDV: 1) açık KDV satırları ("KDV %20 *x", "%20 KDV *x", "KDV MATRAHI %20 *x").
  //    OCR "%" işaretini sık sık "5", "96", "&" ya da hiç okumaz: "KDV 510 *5,00" = "KDV %10 *5,00".
  //    Böyle okunan oran, aşağıdaki matrah × oran ve toplam kontrolleriyle ayrıca doğrulanır.
  const acik = {};
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    if (!/K[D0O]V/.test(s) || RE.kdvToplam.test(s)) continue;
    const m = s.match(/(?:%|&)\s?(\d{1,2})\b|\b(\d{1,2})\s?%/)
      || s.match(/K[D0O]V(?:\s*MATRAH[I1]?)?\s*[(:]?\s*(?:96|5|9)?(0?1|0?8|10|18|20)\b(?![.,]\d)/);
    if (!m) continue;
    const oran = Number(m[1] ?? m[2]);
    if (!KDV_ORANLARI.includes(oran)) continue;
    const k = sonTutar(satirlar[i].slice(m.index + m[0].length));
    if (k === null) continue;
    acik[oran] ||= { rate: oran, baseCents: null, vatCents: null };
    if (/MATRAH/.test(s)) acik[oran].baseCents = k; else acik[oran].vatCents = k;
  }
  let satirlar_ = Object.values(acik).filter(x => x.vatCents !== null);
  if (satirlar_.length) {
    out.vatLines = satirlar_.sort((a, b) => a.rate - b.rate);
    if (out.vatCents === null) out.vatCents = out.vatLines.reduce((a, x) => a + x.vatCents, 0);
  } else {
    // 2) Ürün satırlarındaki oranlardan hesaplama ("EKMEK %01 *10,00"); yalnızca TOPKDV ile tutarsa kabul edilir.
    //    OCR'ın "%" işaretini "&", "5", "96" okuması ya da hiç okumaması da hesaba katılır.
    const brut = {};
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      if (RE.kdvToplam.test(s) || RE.toplam.test(s) || /K[D0O]V|NAKIT|KART|PARA\s*USTU/.test(s)) continue;
      const m = satirlar[i].match(/(?:^|\s)(?:%|&|X|96|5)?\s?(0?1|0?8|10|18|20)\s+[*₺]\s?(\d{1,3}(?:[.\s]\d{3})*[.,]\d{2})\s*$/);
      if (!m) continue;
      const oran = Number(m[1]);
      const k = kurus(m[2]);
      if (k === null || k <= 0) continue;
      brut[oran] = (brut[oran] || 0) + k;
    }
    const hesap = Object.entries(brut).map(([o, b]) => {
      const r = Number(o);
      const kdv = Math.round(b * r / (100 + r));
      return { rate: r, baseCents: b - kdv, vatCents: kdv };
    }).sort((a, b) => a.rate - b.rate);
    if (hesap.length && out.vatCents !== null) {
      const fark = Math.abs(hesap.reduce((a, x) => a + x.vatCents, 0) - out.vatCents);
      if (fark <= hesap.length + 1) {
        // Kuruş yuvarlama farkını en yüksek orana yansıt
        const son = hesap[hesap.length - 1];
        const d = out.vatCents - hesap.reduce((a, x) => a + x.vatCents, 0);
        son.vatCents += d; son.baseCents -= d;
        out.vatLines = hesap;
        notlar.push('KDV oran dağılımı ürün satırlarından hesaplandı.');
      }
    }
  }
  // 3) Tek oran çıkarımı: KDV / matrah oranı bilinen bir orana denk geliyorsa
  if (!out.vatLines.length && out.vatCents > 0 && out.totalCents > out.vatCents) {
    const tek = tekOranBul(out.totalCents, out.vatCents);
    if (tek !== null) {
      out.vatLines = [{ rate: tek, baseCents: out.totalCents - out.vatCents, vatCents: out.vatCents }];
      notlar.push(`KDV oranı %${tek} olarak toplamdan çıkarıldı.`);
    }
  }
  // Matrahı yazmayan açık satırlar için matrah hesapla (tek oranlı fişte toplam − KDV kesin değerdir)
  if (out.vatLines.length === 1 && out.vatLines[0].baseCents === null && out.totalCents !== null && out.vatCents !== null) {
    out.vatLines[0].baseCents = out.totalCents - out.vatCents;
  }
  for (const x of out.vatLines) if (x.baseCents === null && x.rate > 0) x.baseCents = Math.round(x.vatCents * 100 / x.rate);

  const tum = S.join(' ');
  if (/KRED[I1]\s*KART|BANKA\s*KART|\bKART\b|POS|TEMASSIZ/.test(tum)) out.payment = 'kart';
  else if (/NAKIT/.test(tum)) out.payment = 'nakit';
  return out;
}

/** Toplam ve KDV'den tek bir KDV oranı çıkarılabiliyorsa onu döndürür */
export function tekOranBul(totalCents, vatCents, tarihIso) {
  const matrah = totalCents - vatCents;
  if (matrah <= 0 || vatCents <= 0) return null;
  let adaylar = [1, 10, 20, 8, 18];
  if (tarihIso && tarihIso >= ORAN_DEGISIM_TARIHI) adaylar = [1, 10, 20];
  for (const r of adaylar) {
    const beklenen = Math.round(totalCents * r / (100 + r));
    if (Math.abs(beklenen - vatCents) <= 2) return r;
  }
  return null;
}

// ---------------------------------------------------------------- Normalleştirme ve doğrulama

/** Formdan / eski kayıttan gelen değerleri tek tipe getirir */
export function normalize(r = {}) {
  const vatLines = (Array.isArray(r.vatLines) ? r.vatLines : [])
    .map(x => ({
      rate: x.rate === '' || x.rate === null || x.rate === undefined ? null : Number(x.rate),
      baseCents: typeof x.baseCents === 'number' ? x.baseCents : kurus(x.base ?? x.baseCents),
      vatCents: typeof x.vatCents === 'number' ? x.vatCents : kurus(x.vat ?? x.vatCents),
    }))
    .filter(x => x.rate !== null || x.vatCents !== null || x.baseCents !== null);
  const sayi = v => (typeof v === 'number' ? v : kurus(v));
  const p = String(r.payment || '').toLowerCase();
  return {
    merchant: String(r.merchant || '').trim().slice(0, 180),
    date: tarih(r.date) || null,
    receiptNo: String(r.receiptNo ?? '').trim().slice(0, 50),
    vkn: String(r.vkn || '').replace(/\D/g, ''),
    totalCents: sayi(r.totalCents ?? r.total),
    vatCents: sayi(r.vatCents ?? r.vat),
    vatLines,
    payment: p.includes('kart') ? 'kart' : p.includes('nakit') ? 'nakit' : '',
  };
}

/**
 * Fişi kontrol eder. [{ alan, seviye: 'hata'|'uyari', mesaj }]
 * Boş liste = tüm kontroller geçti.
 */
export function dogrula(f, { bugunIso = bugun() } = {}) {
  const u = [];
  const e = (alan, seviye, mesaj) => u.push({ alan, seviye, mesaj });

  if (!f.merchant) e('merchant', 'hata', 'Satıcı adı boş.');
  if (!f.date) e('date', 'hata', 'Tarih okunamadı.');
  else {
    if (f.date > bugunIso) e('date', 'hata', 'Fiş tarihi ileri bir gün.');
    const [y, a, g] = bugunIso.split('-').map(Number);
    if (f.date < iso(y - 2, a, Math.min(g, 28))) e('date', 'uyari', 'Fiş 2 yıldan eski.');
  }
  if (!f.receiptNo) e('receiptNo', 'hata', 'Fiş numarası yok.');

  if (!f.vkn) e('vkn', 'hata', 'Satıcı VKN/TCKN yok.');
  else if (f.vkn.length !== 10 && f.vkn.length !== 11) e('vkn', 'hata', 'VKN 10, TCKN 11 haneli olmalı.');
  else if (!vergiNoGecerli(f.vkn)) e('vkn', 'hata', f.vkn.length === 10 ? 'VKN kontrol hanesi tutmuyor; rakamları fişle karşılaştırın.' : 'TCKN geçersiz; rakamları fişle karşılaştırın.');

  if (f.totalCents === null) e('totalCents', 'hata', 'Toplam tutar yok.');
  else if (f.totalCents <= 0) e('totalCents', 'hata', 'Toplam sıfırdan büyük olmalı.');

  if (f.vatCents === null) e('vatCents', 'hata', 'KDV tutarı yok.');
  else if (f.vatCents < 0) e('vatCents', 'hata', 'KDV negatif olamaz.');
  else if (f.totalCents > 0) {
    if (f.vatCents >= f.totalCents) e('vatCents', 'hata', 'KDV, toplamdan küçük olmalı.');
    else if (f.vatCents * 120 > f.totalCents * 20 + 120) e('vatCents', 'hata', 'KDV, %20 oranının üzerinde çıkıyor.');
  }

  const L = f.vatLines || [];
  for (const x of L) {
    if (x.rate === null || !KDV_ORANLARI.includes(x.rate)) { e('vatLines', 'hata', `%${x.rate ?? '?'} geçerli bir KDV oranı değil.`); continue; }
    if (f.date && f.date >= ORAN_DEGISIM_TARIHI && (x.rate === 8 || x.rate === 18)) e('vatLines', 'uyari', `%${x.rate} oranı ${tarihTR(ORAN_DEGISIM_TARIHI)} sonrası fişte beklenmez.`);
    if (x.baseCents === null || x.baseCents < 0) e('vatLines', 'hata', 'Matrah eksik veya negatif.');
    if (x.vatCents !== null && (x.vatCents < 0 || (x.rate === 0 && x.vatCents !== 0))) e('vatLines', 'hata', 'KDV satırı geçersiz.');
    if (x.vatCents === null) e('vatLines', 'hata', `%${x.rate} satırında KDV tutarı yok.`);
    if (x.rate > 0 && x.baseCents !== null && x.vatCents !== null) {
      const beklenen = Math.round(x.baseCents * x.rate / 100);
      if (Math.abs(beklenen - x.vatCents) > Math.max(2, Math.round(x.vatCents * 0.01))) e('vatLines', 'hata', `%${x.rate} satırında matrah × oran, KDV'yi tutmuyor.`);
    }
  }
  if (L.length && f.vatCents !== null && L.every(x => x.vatCents !== null)) {
    const t = L.reduce((a, x) => a + x.vatCents, 0);
    if (Math.abs(t - f.vatCents) > 1) e('vatLines', 'hata', `Oran satırlarının KDV toplamı (${tl(t)}) KDV toplamına (${tl(f.vatCents)}) eşit değil.`);
  }
  if (L.length && f.totalCents !== null && L.every(x => x.vatCents !== null && x.baseCents !== null)) {
    const t = L.reduce((a, x) => a + x.vatCents + x.baseCents, 0);
    if (Math.abs(t - f.totalCents) > L.length * 2) e('vatLines', 'hata', 'Matrah + KDV satırları genel toplamı tutmuyor.');
  }
  if (!L.length && f.vatCents !== null) e('vatLines', 'hata', 'KDV oran dağılımı (%1/%10/%20) girilmedi.');
  return u;
}

export const hataVar = u => u.some(x => x.seviye === 'hata');
export const matrah = f => (f.totalCents === null || f.vatCents === null ? null : f.totalCents - f.vatCents);

/** Oran bazında KDV toplamı (Excel sütunları için) */
export function oranKdv(f, oran) {
  const t = (f.vatLines || []).filter(x => x.rate === oran).reduce((a, x) => a + (x.vatCents || 0), 0);
  return t || null;
}

// ---------------------------------------------------------------- Muhasebe kaydı

/**
 * Bir fiş için yevmiye satırları. Borç = alacak her zaman kuruşu kuruşuna eşittir.
 * hesaplar: { gider, kdv, kdv1, kdv10, kdv20, kasa, kart }, giderOzel: fişe özel gider hesabı
 * Oran dağılımı yoksa ve tek oran çıkarılamıyorsa hata fırlatır (yanlış kayıt üretmemek için).
 */
export function yevmiyeSatirlari(f, hesaplar, giderOzel) {
  const h = hesaplar || {};
  const gider = giderOzel || h.gider;
  if (!gider) throw new Error('Gider hesap kodu tanımlı değil.');
  const kasa = f.payment === 'kart' ? (h.kart || h.kasa) : h.kasa;
  if (!kasa) throw new Error('Ödeme (kasa/kart) hesap kodu tanımlı değil.');
  if (f.totalCents === null || f.totalCents <= 0) throw new Error('Toplam tutar yok.');
  const vat = f.vatCents || 0;
  let L = (f.vatLines || []).filter(x => x.vatCents > 0);
  if (vat > 0 && !L.length) {
    const r = tekOranBul(f.totalCents, vat, f.date);
    if (r === null) throw new Error('KDV oran dağılımı yok.');
    L = [{ rate: r, baseCents: f.totalCents - vat, vatCents: vat }];
  }
  const kdvHesap = r => h['kdv' + r] || h.kdv;
  for (const x of L) if (!kdvHesap(x.rate)) throw new Error(`%${x.rate} KDV hesap kodu tanımlı değil.`);

  const ac = [f.merchant, f.receiptNo ? 'Fiş ' + f.receiptNo : ''].filter(Boolean).join(' - ');
  const s = [];
  const matrahToplam = f.totalCents - vat;
  if (L.length > 1) {
    let kalan = matrahToplam;
    L.forEach((x, i) => {
      const m = i === L.length - 1 ? kalan : (x.baseCents ?? Math.round(x.vatCents * 100 / x.rate));
      kalan -= m;
      s.push({ hesap: gider, aciklama: `${ac} (%${x.rate} matrah)`, borc: m, alacak: 0, oran: x.rate });
    });
  } else {
    s.push({ hesap: gider, aciklama: ac, borc: matrahToplam, alacak: 0, oran: L[0]?.rate ?? null });
  }
  let kdvKalan = vat;
  L.forEach((x, i) => {
    const k = i === L.length - 1 ? kdvKalan : x.vatCents;
    kdvKalan -= k;
    s.push({ hesap: kdvHesap(x.rate), aciklama: `${ac} (%${x.rate} KDV)`, borc: k, alacak: 0, oran: x.rate });
  });
  s.push({ hesap: kasa, aciklama: ac, borc: 0, alacak: f.totalCents, oran: null });
  const b = s.reduce((a, x) => a + x.borc, 0), a = s.reduce((t, x) => t + x.alacak, 0);
  if (b !== a) throw new Error('Borç/alacak dengesi kurulamadı.');
  if (s.some(x => x.borc < 0)) throw new Error('Matrah dağılımı negatif çıktı; KDV satırlarını kontrol edin.');
  return s;
}

// ---------------------------------------------------------------- Mükerrer kontrolü

const nsade = s => sade(String(s || '')).replace(/[^A-Z0-9]/g, '');

/**
 * Aynı fişin tekrar girilip girilmediğini kontrol eder.
 * @returns {{ seviye, mesaj, id }[]}
 */
export function mukerrerBul(kayit, tumKayitlar) {
  const f = kayit.fis, out = [];
  for (const r of tumKayitlar) {
    if (r.id === kayit.id || !r.fis) continue;
    const g = r.fis;
    const ayniMukellef = r.taxpayerId === kayit.taxpayerId;
    const ayniBelge = f.vkn && f.receiptNo && f.date && g.vkn === f.vkn && g.receiptNo === f.receiptNo && g.date === f.date;
    if (ayniBelge) {
      out.push(ayniMukellef
        ? { seviye: 'hata', mesaj: 'Bu fiş zaten kayıtlı (aynı VKN, fiş no ve tarih).', id: r.id }
        : { seviye: 'uyari', mesaj: 'Aynı fiş başka bir mükellefte kayıtlı. Mükellef doğru mu?', id: r.id });
      continue;
    }
    if (ayniMukellef && f.date && g.date === f.date && f.totalCents !== null && g.totalCents === f.totalCents &&
        ((f.vkn && g.vkn === f.vkn) || (f.merchant && nsade(g.merchant) === nsade(f.merchant))) &&
        (!f.receiptNo || !g.receiptNo || f.receiptNo === g.receiptNo)) {
      out.push({ seviye: 'uyari', mesaj: 'Aynı gün, aynı satıcı ve aynı tutarda başka bir fiş var.', id: r.id });
    }
  }
  return out;
}
