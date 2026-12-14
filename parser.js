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
  // Gelecek yıllar OCR hatasıdır ("2026" → "2076"): yanlış tarih yazmak yerine okunamadı sayılır
  if (y < 2000 || y > new Date().getFullYear() + 1 || a < 1 || a > 12 || g < 1) return false;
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

const TUTAR = /[*₺]?\s?(\d{1,3}(?:[.\s]\d{3})+[.,]\s?\d{2}|\d+[.,]\s?\d{2})(?!\d)/g;
function tutarlar(satir) {
  return [...satir.matchAll(TUTAR)].map(m => kurus(m[1])).filter(n => n !== null);
}
const sonTutar = s => { const t = tutarlar(s); return t.length ? t[t.length - 1] : null; };
const sadeceTutar = s => /^[*₺\s]*\d[\d.,\s]*(?:TL|TRY|₺)?\s*$/i.test(s) && tutarlar(s).length > 0;

/**
 * Satırdaki son tutarın olası değerleri. Fişlerde tutarın önündeki "*" işaretini OCR sık sık "4", "1" ya da "7" okur
 * ("*250,00" → "4250,00"); işaret okunmadıysa ve tutar bu rakamlardan biriyle başlıyorsa ilk rakamsız değer de adaydır.
 */
function tutarAdaylari(satir) {
  const m = satir.match(/([*#+«“"'₺])?\s?(\d[\d.\s]*[.,]\s?\d{2})\s*[-|)!/.,]*\s*$/);
  if (!m) return [];
  const ham = m[2].replace(/\s/g, '');
  const v = kurus(ham);
  if (v === null) return [];
  const a = [v];
  if (!m[1] && /^[417]/.test(ham)) {
    const k = kurus(ham.slice(1).replace(/^[.]/, ''));
    if (k !== null && k > 0) a.push(k);
  }
  return a;
}

// Etiket kalıpları (sade metin üzerinde; OCR'ın 0/O, 1/I karışıklıklarına toleranslı)
const RE = {
  kdvToplam: /\bT[O0]P\s*\.?\s*K[D0O]V\b|T[O0]PLAM\s*K[D0O]V|K[D0O]V\s*T[O0]PLAM|^K[D0O]V\s*TUTAR[I1]\b|^\s*T[O0]PKDV/,
  toplam: /\b(GENEL\s*T[O0]PLAM|T[O0]PLAM\s*TUTAR|[O0]DENECEK(\s*TUTAR)?|T[O0]PLAM|T[O0]P)\b/,
  toplamDegil: /ARA\s*T[O0]P|K[D0O]V|IND[I1]R[I1]M|ADET|MIKTAR|PARA\s*USTU|ODENEN|NAKIT\s*T[O0]P/,
  vergiEtiket: /V\s*\.?\s*K\s*\.?\s*N|VERG[I1]\s*(N[O0]|K[I1]ML[I1]K|DA[I1]RES[I1])|\bV\s*\.?\s*D\b\.?|T\s*\.?\s*C\s*\.?\s*K\s*\.?\s*N|T\s*\.?\s*C\s*\.?\s*K[I1]ML[I1]K/,
  vergiDegil: /\b(TEL|FAX|FAKS|GSM|Z\s*N[O0]|EK[UÜ]|MERS[I1]S|SAAT|ADET)\b/,
  fisNo: /(?:^|[^A-Z])(?:[FPR][I1L|!][S5$]|BELGE)\s*(?:N[O0]|NUMARASI|#)\s*[:.]?\s*([0-9OIl|]{1,10})\b/,
  banner: /\*{2,}|H[O0]S\s*GELD|TESEKKUR|IY[I1]\s*GUNLER|MAL[I1]\s*DEGER|BILGI\s*FISI|E-?ARS[I1]V|E-?FATURA|SATIS\s*FISI/,
  adres: /\b(CAD|CADDE|SOK|SOKAK|MAH|MAHALLE|BUL|BULVAR|APT|KAT|NO\s*:|D\s*:|PLAZA|SITE)\b|\/\s*[A-Z]+$/,
  sirket: /\b(LTD|STI|A\s*\.?\s*S\s*\.?|AS|TIC|SAN|KOLL|SIRKETI|ANONIM|LIMITED|TICARET|PAZARLAMA|GIDA|MARKET|MAGAZA|AKARYAKIT|PETROL|ECZANE(SI)?|RESTORAN|LOKANTA)\b/,
  oranSatir: /(?:%|&|\bX)\s?(0?1|0?8|10|18|20)\b/,
  kv: /K[O0]NAKLAMA\s*VERG|K[O0U]NAK\.?\s*VERG|K[O0U]N\.?\s*VERG|K[O0]NAKLAMA\s*V\.?\s*(?:%|\*|$)|\bK\.?\s*VERG[I1]S[I1]\b|^\s*T[O0]P\s*K[O0]?NV\b/,
  kvToplam: /^\s*T[O0]P\s*K[O0]?NV\b|T[O0]PLAM\s*K[O0]NAKLAMA/,
  /** Etiketi yalnızca "KDV" olan toplam KDV satırı ("KDV *40,00"); oran içeren satırlar hariç */
  kdvYalin: /^K[D0O]V\s*[:.]?\s*[*₺]?\s*\d[\d.,\s]*(?:TL|TRY|₺)?\s*$/,
  bilgiFisi: /B[I1]LG[I1]\s*F[I1][S5]|E-?\s?ARS[I1]V\s*FATURA/,
};
// Ürün satırı: "EKMEK %1 *12,00". OCR "%" işaretini “ ” " ' ° & X 5 96 okuyabilir ya da hiç okumaz.
const ORAN_KALEM = /(?:^|\s)(?:[%&“”"'°º‰X×sSWw$#@4]|96|5)?\s?(0|0?1|0?8|10|18|20)\s+[([{|]?[*₺×xX“”"']?\s?(\d{1,3}(?:[.\s]\d{3})*[.,]\s?\d{2})\s*$/;


/**
 * Ham OCR metninden fiş alanlarını çıkarır.
 * @returns {{ merchant, date, receiptNo, vkn, totalCents, vatCents, vatLines, payment, notlar: string[] }}
 */
export function metindenAyristir(text) {
  const satirlar = String(text || '').split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // Ayrı satırda tek başına gelen fiş numarası. Z No ve EKÜ gibi etiketleri birleştirme.
  for (let i=0;i+1<satirlar.length;i++) {
    if (/^(?:F[I1]S|BELGE)\s*N[O0]\s*[:.]?$/.test(sade(satirlar[i])) && /^\d{1,10}$/.test(satirlar[i+1]))
      satirlar[i]+=' '+satirlar.splice(i+1,1)[0];
  }
  const S = satirlar.map(sade);
  const notlar = [];
  const out = { merchant: '', date: null, receiptNo: '', vkn: '', totalCents: null, vatCents: null, vatLines: [], kvCents: null, kvRate: null, payment: '', notlar };

  // Yalnız etiketli tutar alanında 0/O ve 1/I karışıklıklarını düzelt.
  for (let i=0;i<S.length;i++) {
    if (!(RE.kdvToplam.test(S[i]) || (RE.toplam.test(S[i]) && !RE.toplamDegil.test(S[i])) || /^KDV\s/.test(S[i]))) continue;
    const m=satirlar[i].match(/(?:^|[\s*:₺])([0-9OoIl]{1,9}[.,][0-9OoIl]{2})(?:\s*(?:TL|₺))?$/);
    if (!m || !/\d/.test(m[1]) || !/[OoIl]/.test(m[1])) continue;
    satirlar[i]=satirlar[i].replace(m[1],m[1].replace(/[Oo]/g,'0').replace(/[Il]/g,'1'));
    S[i]=sade(satirlar[i]);
    out.tutarDuzeltildi=true;
    notlar.push('Tutardaki OCR karakteri düzeltildi. Asıl fişle karşılaştırın.');
  }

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
      else {
        const okunabilir = satirlar[i].match(/\d[.,]\s?([0-9IOl]{2})(?:\s*(?:TL|TRY|₺))?$/i);
        if (okunabilir && /[IOl]/i.test(okunabilir[1])) {
          const duz = okunabilir[1].replace(/o/gi, '0').replace(/[il]/gi, '1');
          const aday = sonTutar(satirlar[i].replace(okunabilir[0], okunabilir[0].replace(okunabilir[1], duz)));
          if (aday !== null) {
            out.vatCents = aday;
            out.tutarDuzeltildi = true;
            notlar.push('KDV kuruş hanesindeki OCR karakteri düzeltildi; fişle karşılaştırın.');
          }
        }
      }
    }
  }
  if (out.vatCents === null) {
    const i = S.findIndex(s => RE.kdvYalin.test(s) || /^K[D0O]V\s*[:.]?$/.test(s));
    if (i > -1) {
      const k = sonTutar(satirlar[i]) ?? (S[i + 1] && sadeceTutar(satirlar[i + 1]) ? sonTutar(satirlar[i + 1]) : null);
      if (k !== null) out.vatCents = k;
    }
  }
  if (RE.bilgiFisi.test(S.join(' '))) out.bilgiFisi = true;
  const toplamAday = [];
  for (let i = 0; i < S.length; i++) {
    if (RE.toplam.test(S[i]) && !RE.toplamDegil.test(S[i])) {
      const k = sonTutar(satirlar[i]) ?? (S[i + 1] && sadeceTutar(satirlar[i + 1]) ? sonTutar(satirlar[i + 1]) : null);
      if (k !== null && k > 0) toplamAday.push(k);
    }
  }
  if (toplamAday.length) out.totalCents = Math.max(...toplamAday);
  else {
    // Toplam satırı okunamadıysa ödeme satırı (NAKİT / KREDİ KARTI) yedek olarak kullanılır
    const odeme = S.findIndex(s => /NAKIT|KRED[I1]\s*KART|BANKA\s*KART/.test(s) && !/PARA\s*USTU/.test(s));
    if (odeme > -1) {
      const k = sonTutar(satirlar[odeme]);
      if (k !== null && k > 0) { out.totalCents = k; notlar.push('Toplam, ödeme satırından alındı.'); }
    }
  }

  // Konaklama vergisi: KDV hariç bedel üzerinden ayrı hesaplanır, KDV matrahına girmez; genel toplama dahildir
  const kvTopIdx = S.findIndex(s => RE.kvToplam.test(s));
  for (let i = 0; i < S.length; i++) {
    if (!RE.kv.test(S[i])) continue;
    if (kvTopIdx > -1 && i !== kvTopIdx) continue; // "TOPKNV" varsa ürün bölümündeki vergi satırı tekrar sayılmaz
    const temiz = satirlar[i].replace(/(?:%|&)\s?\d{1,2}\b/, '');
    const k = sonTutar(temiz) ?? (S[i + 1] && sadeceTutar(satirlar[i + 1]) ? sonTutar(satirlar[i + 1]) : null);
    if (k === null) continue;
    out.kvCents = (out.kvCents || 0) + k;
    const m = S[i].match(/(?:%|&)\s?(\d)\b/);
    if (m) out.kvRate = Number(m[1]);
  }
  if (out.kvCents !== null) {
    notlar.push('Konaklama vergisi satırı bulundu.');
    // KV = (Toplam − KDV) × oran / (100 + oran). OCR değeri bu hesaba birkaç kuruş yakınsa rakam okuma hatası sayılır.
    const { oran, kesin } = konaklamaOrani(out.date);
    const brutHaric = out.totalCents !== null && out.vatCents !== null ? out.totalCents - out.vatCents : null;
    const ima = brutHaric === null ? null : [1, 2].find(r => Math.abs(Math.round(brutHaric * r / (100 + r)) - out.kvCents) <= 1);
    if (ima) out.kvRate ||= ima;
    else if (oran && kesin && brutHaric !== null) {
      const hesap = Math.round(brutHaric * oran / (100 + oran));
      const fark = Math.abs(hesap - out.kvCents);
      // Aynı uzunlukta ve en fazla 2 rakamı farklıysa da OCR rakam hatası sayılır (ör. 120,00 → 126,06)
      const a1 = String(hesap), a2 = String(out.kvCents);
      const rakamFarki = a1.length === a2.length ? [...a1].filter((c, i) => c !== a2[i]).length : 99;
      if (fark > 0 && (fark <= Math.max(10, Math.round(hesap * 0.005)) || rakamFarki <= 2)) {
        notlar.push(`Konaklama vergisi ${tl(out.kvCents)} okundu, toplam ve KDV'den %${oran} ile ${tl(hesap)} hesaplandı.`);
        out.kvCents = hesap;
        out.kvDuzeltildi = true; // otomatik onaylanmaz; kullanıcı görür
      }
    }
  }
  // Tutar oylaması: toplam fişte birkaç kez yazılır (ürün satırı, ARATOPLAM, TOPLAM, NAKİT/KART) ve KDV ona kuruşu kuruşuna uyar.
  // Okunan toplam bu satırların çoğunluğuyla ve KDV ile tutmuyorsa çoğunluğun değeri alınır. Konaklama vergili fişte yapılmaz.
  if (out.kvCents === null) {
    const roller = { toplam: [], ara: [], odeme: [], kalem: [] }, kdvAday = new Set();
    const kalemSatir = [];
    for (let i = 0; i < S.length; i++) {
      const s = S[i], a = tutarAdaylari(satirlar[i]);
      if (!a.length) continue;
      if (RE.kdvToplam.test(s) || RE.kdvYalin.test(s)) a.forEach(x => kdvAday.add(x));
      else if (/ARA\s*T[O0]P/.test(s)) roller.ara.push(a);
      else if (RE.toplam.test(s) && !RE.toplamDegil.test(s)) roller.toplam.push(a);
      else if (/NAK[I1]T|KRED[I1]|KART/.test(s) && !/PARA\s*USTU/.test(s)) roller.odeme.push(a);
      else if (ORAN_KALEM.test(satirlar[i].replace(/\s*[|!)\-]+\s*$/, '')) || /\s[%&\/7]?\s?[0-9]?(?:10|20|01|1)\s+\S*\d+[.,]\d{2}\W*$/.test(satirlar[i])) kalemSatir.push(a);
    }
    if (kalemSatir.length === 1) roller.kalem.push(kalemSatir[0]);
    const oranlar = [1, 10, 20, 8, 18];
    const kdvUyar = t => [...kdvAday].find(v => oranlar.some(r => Math.round(t * r / (100 + r)) === v));
    const adaylar = new Set([...roller.toplam, ...roller.odeme, ...roller.ara, ...roller.kalem].flat());
    const puanla = t => {
      const destek = Object.values(roller).filter(l => l.some(a => a.includes(t))).length;
      return { t, destek, kdv: kdvUyar(t), puan: destek + (kdvUyar(t) !== undefined ? 2 : 0) };
    };
    const sirali = [...adaylar].map(puanla).sort((x, y) => y.puan - x.puan);
    const enIyi = sirali[0], mevcut = out.totalCents !== null ? puanla(out.totalCents) : { puan: 0, destek: 0 };
    if (enIyi && enIyi.kdv !== undefined && enIyi.destek >= 2 && enIyi.puan > mevcut.puan && (sirali[1]?.puan ?? 0) < enIyi.puan) {
      if (enIyi.t !== out.totalCents || enIyi.kdv !== out.vatCents) {
        notlar.push(`Tutarlar ${enIyi.destek} satırın çoğunluğu ve KDV ile belirlendi: toplam ${tl(enIyi.t)}, KDV ${tl(enIyi.kdv)}` +
          (out.totalCents !== null && out.totalCents !== enIyi.t ? ` (okunan toplam ${tl(out.totalCents)})` : '') +
          (out.vatCents !== null && out.vatCents !== enIyi.kdv ? ` (okunan KDV ${tl(out.vatCents)})` : '') + '.');
        if (enIyi.destek < 3) out.tutarDuzeltildi = true; // az destekli düzeltme otomatik onaylanmaz
      }
      out.totalCents = enIyi.t; out.vatCents = enIyi.kdv;
    } else if (out.totalCents !== null && mevcut.destek >= 2) {
      // Toplam çoğunlukla doğrulandı; KDV okuması ("*22,73" → "422,73") ya da tek rakamı yanlış ("22,79") ise düzeltilir
      const v = kdvUyar(out.totalCents);
      if (v !== undefined && v !== out.vatCents) {
        notlar.push(`KDV ${out.vatCents === null ? 'okunamadı' : tl(out.vatCents) + ' okundu'}; toplamla tutan ${tl(v)} alındı.`);
        out.vatCents = v;
        if (mevcut.destek < 3) out.tutarDuzeltildi = true;
      } else if (v === undefined && out.vatCents !== null && mevcut.destek >= 3) {
        const tek = oranlar.map(r => Math.round(out.totalCents * r / (100 + r)))
          .filter(c => { const a1 = String(c), a2 = String(out.vatCents); return a1.length === a2.length && [...a1].filter((x, i) => x !== a2[i]).length === 1; });
        if (tek.length === 1) {
          notlar.push(`KDV ${tl(out.vatCents)} okundu; toplamla tutan ${tl(tek[0])} alındı (bir rakam farklı).`);
          out.vatCents = tek[0]; out.tutarDuzeltildi = true;
        }
      }
    }
  }

  /** KDV dahil mal/hizmet toplamı: genel toplamdan konaklama vergisi düşülür */
  let net = out.totalCents === null ? null : out.totalCents - (out.kvCents || 0);

  // Oran bazında KDV: 1) açık KDV satırları ("KDV %20 *x", "%20 KDV *x", "KDV MATRAHI %20 *x").
  //    OCR "%" işaretini sık sık "5", "96", "&" ya da hiç okumaz: "KDV 510 *5,00" = "KDV %10 *5,00".
  //    Böyle okunan oran, aşağıdaki matrah × oran ve toplam kontrolleriyle ayrıca doğrulanır.
  const acik = {};
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    if (!/K[D0O]V/.test(s) || RE.kdvToplam.test(s)) continue;
    const m = s.match(/(?:[%&“”"°º])\s?(\d{1,2})\b|\b(\d{1,2})\s?%/)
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
    // Ürün bölgesi: fiş no / tarih satırından TOPKDV'ye kadar. Oranı okunamayan ürün satırı varsa
    // oran kümesi eksik olabilir; o durumda TOPLAM/TOPKDV'den çıkarım yapılmaz (yanlış dağılım üretmemek için).
    const basla = Math.max(S.findIndex(s => RE.fisNo.test(s)), S.findIndex(s => tarih(s) && /SAAT|TAR[I1]H|\d{2}[.:]\d{2}\s*$/.test(s)));
    const bitis = S.findIndex(s => RE.kdvToplam.test(s) || RE.kdvYalin.test(s));
    let taninmayan = 0;
    let acikOranliKalem = 0, kalemSayisi = 0;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      if (RE.kdvToplam.test(s) || RE.toplam.test(s) || RE.kv.test(s) || /K[D0O]V|NAKIT|KART|PARA\s*USTU/.test(s)) continue;
      const m = satirlar[i].replace(/\s*[|!]+\s*$/, '').replace(/(\s)[X%&][Il](?=\s)/, '$1%1').match(ORAN_KALEM);
      if (!m) {
        const urunBolgesi = i > basla && (bitis < 0 || i < bitis);
        if (urunBolgesi && /[*“”"'₺]\s?\d[\d.,\s]*\d\s*$/.test(satirlar[i]) && !/\bX\b|\bLT\b.*\bX\b|ADET|KG\s*X/.test(s)) taninmayan++;
        continue;
      }
      const oran = Number(m[1]);
      const k = kurus(m[2].replace(/([.,])\s(\d{2})$/, '$1$2'));
      if (k === null || k <= 0) continue;
      brut[oran] = (brut[oran] || 0) + k;
      kalemSayisi++;
      if (/%\s?(?:0|0?1|0?8|10|18|20)\s/.test(satirlar[i])) acikOranliKalem++;
    }
    const hesap = Object.entries(brut).map(([o, b]) => {
      const r = Number(o);
      const kdv = Math.round(b * r / (100 + r));
      return { rate: r, baseCents: b - kdv, vatCents: kdv };
    }).sort((a, b) => a.rate - b.rate);
    if (Object.keys(brut).length > 1 || (taninmayan && Object.keys(brut).length)) out._cokOranIpucu = true;
    if (Object.keys(brut).length === 1) out._tekTanınan = Number(Object.keys(brut)[0]);
    if (taninmayan) notlar.push(`${taninmayan} ürün satırının KDV oranı okunamadı.`);
    // Toplam yoksa yalnızca açık oranlı ürün satırları ve ayrıca okunan TOPKDV uyuştuğunda
    // hesaplanan brütü öner. Birden çok oran da desteklenir; otomatik onay verilmez.
    if (!(out.totalCents > 0) && out.kvCents === null && !S.some(s => RE.kv.test(s) || RE.bilgiFisi.test(s))
        && out.vatCents > 0 && hesap.length && !taninmayan && basla >= 0 && bitis > basla
        && kalemSayisi === acikOranliKalem && hesap.every(x => x.rate > 0)
        && hesap.reduce((a, x) => a + x.vatCents, 0) === out.vatCents) {
      net = hesap.reduce((a, x) => a + x.baseCents + x.vatCents, 0);
      out.totalCents = net;
      out.tutarDuzeltildi = true;
      notlar.push('Toplam okunamadı; açık oranlı ürünlerin toplamı ve okunan TOPKDV ile hesaplandı. Fişle karşılaştırın.');
    }
    // Aynı brüt tutar ve açık ürün oranları bağımsız geçişlerde doğrulanabilir.
    if (out.vatCents === null && net > 0 && hesap.length && !taninmayan &&
        kalemSayisi === acikOranliKalem && hesap.every(x => x.rate > 0) &&
        hesap.reduce((a, x) => a + x.baseCents + x.vatCents, 0) === net) {
      out.vatLines = hesap;
      out.vatCents = hesap.reduce((a, x) => a + x.vatCents, 0);
      out.tutarDuzeltildi = true;
      // Sadece toplamın ayrıca basılı toplam satırından okunduğu ve konaklama/iskonto
      // bulunmadığı fişler bağımsız geçişle otomatik doğrulamaya adaydır.
      if (basla >= 0 && bitis > basla && toplamAday.includes(out.totalCents) &&
          !S.some(s => RE.kv.test(s) || RE.bilgiFisi.test(s) || /IND[I1]R[I1]M|ISKONTO|IADE/.test(s))) {
        out.kdvHesapKaniti = true;
      }
      notlar.push('KDV toplamı okunamadı; açık oranlı ürün satırlarından hesaplandı.');
    }
    if (hesap.length && out.vatCents !== null) {
      const fark = Math.abs(hesap.reduce((a, x) => a + x.vatCents, 0) - out.vatCents);
      const brutToplam = hesap.reduce((a, x) => a + x.baseCents + x.vatCents, 0);
      const toplamTutar = net === null || Math.abs(brutToplam - net) <= hesap.length * 2;
      if (fark <= hesap.length + 1 && toplamTutar) {
        // Kuruş yuvarlama farkını en yüksek orana yansıt
        const son = hesap[hesap.length - 1];
        const d = out.vatCents - hesap.reduce((a, x) => a + x.vatCents, 0);
        son.vatCents += d; son.baseCents -= d;
        out.vatLines = hesap;
        notlar.push('KDV oran dağılımı ürün satırlarından hesaplandı.');
      } else if (net !== null && taninmayan === 0) {
        // Ürün satırlarından biri eksik/yanlış okunmuş olabilir: oranlar biliniyor, TOPLAM ve TOPKDV'den çöz
        const cozum = hesap.length === 2 ? ikiOranCoz(hesap[0].rate, hesap[1].rate, net, out.vatCents)
          : birOranTamamla(Object.fromEntries(hesap.map(x => [x.rate, x.baseCents + x.vatCents])), net, out.vatCents);
        if (cozum) { out.vatLines = cozum; notlar.push('KDV oran dağılımı TOPLAM ve TOPKDV\'den hesaplandı (bir ürün satırı okunamadı).'); }
      }
    }
  }
  // KDV'siz fiş: TOPKDV açıkça 0,00 okunduysa (okunamayan KDV'den ayrı tutulur)
  if (!out.vatLines.length && out.vatCents === 0 && net > 0) {
    out.vatLines = [{ rate: 0, baseCents: net, vatCents: 0 }];
    notlar.push('TOPKDV 0,00: KDV\'siz fiş.');
  }
  // 3) Tek oran çıkarımı: KDV / matrah oranı bilinen bir orana denk geliyorsa.
  //    Okunan ürün oranları tek bir orandaysa ve toplam bu orana kuruşu kuruşuna uyuyorsa okunamayan satırlar da o orandadır.
  if (!out.vatLines.length && out._tekTanınan !== undefined && out.vatCents > 0 && net > out.vatCents
      && Math.round(net * out._tekTanınan / (100 + out._tekTanınan)) === out.vatCents) {
    out.vatLines = [{ rate: out._tekTanınan, baseCents: net - out.vatCents, vatCents: out.vatCents }];
    notlar.push(`Okunan ürün oranları %${out._tekTanınan}; toplam ve KDV bu orana kuruşu kuruşuna uyuyor.`);
  }
  if (!out.vatLines.length && out.vatCents > 0 && net > out.vatCents && !out._cokOranIpucu) {
    const tek = tekOranBul(net, out.vatCents);
    if (tek !== null) {
      out.vatLines = [{ rate: tek, baseCents: net - out.vatCents, vatCents: out.vatCents }];
      notlar.push(`KDV oranı %${tek} olarak toplamdan çıkarıldı.`);
    }
  }
  // Matrahı yazmayan açık satırlar için matrah hesapla (tek oranlı fişte toplam − KDV kesin değerdir)
  if (out.vatLines.length === 1 && out.vatLines[0].baseCents === null && net !== null && out.vatCents !== null) {
    out.vatLines[0].baseCents = net - out.vatCents;
  }
  for (const x of out.vatLines) if (x.baseCents === null && x.rate > 0) x.baseCents = Math.round(x.vatCents * 100 / x.rate);

  if (!out.vatLines.length && out._cokOranIpucu && out.vatCents > 0) out.oranBelirsiz = true;
  delete out._cokOranIpucu; delete out._tekTanınan;
  const tum = S.join(' ');
  if (/KRED[I1]\s*KART|BANKA\s*KART|\bKART\b|POS|TEMASSIZ/.test(tum)) out.payment = 'kart';
  else if (/NAKIT/.test(tum)) out.payment = 'nakit';
  return out;
}

/**
 * İki KDV oranı biliniyorsa brüt tutarları kesin çözer:  G1 + G2 = T,  G1·r1/(100+r1) + G2·r2/(100+r2) = V
 * Sonuç negatif ya da yuvarlamayla tutarsızsa null döner (uydurma yapılmaz).
 */
export function ikiOranCoz(r1, r2, T, V) {
  const a = r1 / (100 + r1), b = r2 / (100 + r2);
  if (Math.abs(a - b) < 1e-9) return null;
  const G2 = Math.round((V - a * T) / (b - a)), G1 = T - G2;
  if (G1 <= 0 || G2 <= 0) return null;
  const v1 = Math.round(G1 * a), v2 = V - v1;
  if (Math.abs(v2 - Math.round(G2 * b)) > 1 || v2 < 0) return null;
  return [{ rate: r1, baseCents: G1 - v1, vatCents: v1 }, { rate: r2, baseCents: G2 - v2, vatCents: v2 }].sort((x, y) => x.rate - y.rate);
}

/**
 * Çok oranlı fişte tek bir oranın brüt toplamı yanlışsa: o oran TOPLAM'dan geriye hesaplanır ve TOPKDV ile sınanır.
 * Yalnızca tek bir tutarlı çözüm varsa sonuç döner; birden fazla olasılık varsa null (tahmin yapılmaz).
 */
export function birOranTamamla(brut, T, V) {
  const oranlar = Object.keys(brut).map(Number);
  if (oranlar.length < 2) return null;
  const adaylar = [];
  for (const bilinmeyen of oranlar) {
    const g = { ...brut };
    g[bilinmeyen] = T - oranlar.filter(r => r !== bilinmeyen).reduce((a, r) => a + brut[r], 0);
    if (g[bilinmeyen] <= 0) continue;
    const satir = oranlar.map(r => { const k = Math.round(g[r] * r / (100 + r)); return { rate: r, baseCents: g[r] - k, vatCents: k }; });
    const fark = V - satir.reduce((a, x) => a + x.vatCents, 0);
    if (Math.abs(fark) <= oranlar.length) { const son = satir.sort((a, b) => a.rate - b.rate)[satir.length - 1]; son.vatCents += fark; son.baseCents -= fark; adaylar.push(satir); }
  }
  return adaylar.length === 1 ? adaylar[0] : null;
}

/** Toplam ve KDV'den tek bir KDV oranı çıkarılabiliyorsa onu döndürür */
export function tekOranBul(totalCents, vatCents, tarihIso, tolerans = 2) {
  const matrah = totalCents - vatCents;
  if (matrah <= 0 || vatCents <= 0) return null;
  let adaylar = [1, 10, 20, 8, 18];
  if (tarihIso && tarihIso >= ORAN_DEGISIM_TARIHI) adaylar = [1, 10, 20];
  for (const r of adaylar) {
    const beklenen = Math.round(totalCents * r / (100 + r));
    if (Math.abs(beklenen - vatCents) <= tolerans) return r;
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
  const f = {
    merchant: String(r.merchant || '').trim().slice(0, 180),
    date: tarih(r.date) || null,
    receiptNo: String(r.receiptNo ?? '').trim().slice(0, 50),
    vkn: String(r.vkn || '').replace(/\D/g, ''),
    totalCents: sayi(r.totalCents ?? r.total),
    vatCents: sayi(r.vatCents ?? r.vat),
    kvCents: sayi(r.kvCents ?? r.kv ?? null),
    kvRate: r.kvRate === null || r.kvRate === undefined || r.kvRate === '' ? null : Number(r.kvRate),
    vatLines,
    payment: p.includes('kart') ? 'kart' : p.includes('nakit') ? 'nakit' : '',
  };
  // Oran satırı yoksa ve KDV/toplam tek bir orana kuruşu kuruşuna uyuyorsa dağılım otomatik hesaplanır
  if (r.oranBelirsiz && !f.vatLines.length) f.oranBelirsiz = true;
  if (r.kvDuzeltildi) f.kvDuzeltildi = true;
  if (r.bilgiFisi) f.bilgiFisi = true;
  if (r.tutarDuzeltildi) f.tutarDuzeltildi = true;
  if (r.okumaCakismasi) f.okumaCakismasi = true;
  if (r.kdvHesapKaniti) f.kdvHesapKaniti = true;
  if (r.kdvHesapDogrulandi) f.kdvHesapDogrulandi = true;
  const netT = f.totalCents === null ? null : f.totalCents - (f.kvCents || 0);
  if (!f.vatLines.length && f.vatCents > 0 && netT > f.vatCents && !f.oranBelirsiz) {
    const r = tekOranBul(netT, f.vatCents, f.date, 1);
    if (r !== null) f.vatLines = [{ rate: r, baseCents: netT - f.vatCents, vatCents: f.vatCents }];
  }
  return f;
}

/**
 * Fişi kontrol eder. [{ alan, seviye: 'hata'|'uyari', mesaj }]
 * Boş liste = tüm kontroller geçti.
 */
export function dogrula(f, { bugunIso = bugun() } = {}) {
  const u = [];
  const e = (alan, seviye, mesaj, gerekce) => u.push(gerekce ? { alan, seviye, mesaj, gerekce: true } : { alan, seviye, mesaj });

  if (!f.merchant) e('merchant', 'hata', 'Satıcı adı boş.');
  if (!f.date) e('date', 'hata', 'Tarih okunamadı.');
  else {
    if (f.date > bugunIso) e('date', 'hata', 'Fiş tarihi ileri bir gün.');
    const [y, a, g] = bugunIso.split('-').map(Number);
    if (f.date < iso(y - 2, a, Math.min(g, 28))) e('date', 'uyari', 'Fiş 2 yıldan eski.');
  }
  // Belgede gerçekten bulunmayabilir (otopark makbuzu, bazı gider belgeleri): gerekçe yazılarak onaylanabilir
  if (!f.receiptNo) e('receiptNo', 'hata', 'Fiş numarası yok.', true);

  if (!f.vkn) e('vkn', 'hata', 'Satıcı VKN/TCKN yok.', true);
  else if (f.vkn.length !== 10 && f.vkn.length !== 11) e('vkn', 'hata', 'VKN 10, TCKN 11 haneli olmalı.');
  else if (!vergiNoGecerli(f.vkn)) e('vkn', 'hata', f.vkn.length === 10 ? 'VKN kontrol hanesi tutmuyor; rakamları fişle karşılaştırın.' : 'TCKN geçersiz; rakamları fişle karşılaştırın.');

  if (f.totalCents === null) e('totalCents', 'hata', 'Toplam tutar yok.');
  else if (f.totalCents <= 0) e('totalCents', 'hata', 'Toplam sıfırdan büyük olmalı.');

  if (f.vatCents === null) e('vatCents', 'hata', 'KDV tutarı yok.');
  else if (f.vatCents < 0) e('vatCents', 'hata', 'KDV negatif olamaz.');
  else if (f.totalCents > 0) {
    const net = f.totalCents - (f.kvCents || 0);
    if (f.vatCents >= net) e('vatCents', 'hata', 'KDV, toplamdan küçük olmalı.');
    else if (f.vatCents * 120 > net * 20 + 120) e('vatCents', 'hata', 'KDV, %20 oranının üzerinde çıkıyor.');
  }

  // Konaklama vergisi: KDV hariç bedel × oran; KDV matrahına girmez
  if (f.kvCents !== null && f.kvCents !== undefined) {
    if (f.kvCents < 0) e('kvCents', 'hata', 'Konaklama vergisi negatif olamaz.');
    else if (f.kvCents > 0 && f.totalCents !== null && f.vatCents !== null) {
      const kdvHaric = f.totalCents - f.vatCents - f.kvCents;
      const { oran, kesin } = konaklamaOrani(f.date);
      if (oran === null) e('kvCents', 'uyari', 'Konaklama vergisi oranı için fiş tarihi gerekli.');
      else if (oran === 0) e('kvCents', 'hata', 'Konaklama vergisi 01.01.2023 öncesi fişte olamaz.');
      else {
        const beklenen = Math.round(kdvHaric * oran / 100);
        const belgeOrani = [1, 2].find(r => Math.abs(Math.round(kdvHaric * r / 100) - f.kvCents) <= 2);
        if (belgeOrani && belgeOrani !== oran) e('kvCents', 'uyari', `Belgede %${belgeOrani} konaklama vergisi hesaplanmış; ${tarihTR(f.date)} tarihinde yürürlükteki oran %${oran}. Gider kaydı belgedeki tutarla yapılır; düzenleyiciyle kontrol edin.`);
        else if (f.kvCents > beklenen + 2) e('kvCents', 'hata', `Konaklama vergisi, KDV hariç bedelin %${oran}'inden (${tl(beklenen)}) büyük.`);
        else if (f.kvCents < beklenen - 2) e('kvCents', 'uyari', `Konaklama vergisi beklenenden (${tl(beklenen)}) düşük; bedelin bir kısmı vergi dışı olabilir, kontrol edin.`);
        if (f.kvRate && f.kvRate !== oran && !belgeOrani) e('kvCents', 'uyari', `Fişte %${f.kvRate} yazıyor; ${tarihTR(f.date)} için oran %${oran}.`);
        if (!kesin) e('kvCents', 'uyari', `${f.date.slice(0, 4)} için konaklama vergisi oranını güncel mevzuattan kontrol edin.`);
      }
    }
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
    const t = L.reduce((a, x) => a + x.vatCents + x.baseCents, 0) + (f.kvCents || 0);
    if (Math.abs(t - f.totalCents) > L.length * 2) e('vatLines', 'hata', 'Matrah + KDV' + (f.kvCents ? ' + konaklama vergisi' : '') + ' genel toplamı tutmuyor.');
  }
  // Tek oranlı fişte KDV, toplamdan kuruşu kuruşuna hesaplanır; fark TOPLAM ya da KDV'nin son rakamlarının yanlış okunduğunu gösterir
  if (L.length === 1 && L[0].rate > 0 && f.totalCents > 0 && f.vatCents > 0) {
    const net = f.totalCents - (f.kvCents || 0), r = L[0].rate;
    const fark = Math.round(net * r / (100 + r)) - f.vatCents;
    if (fark !== 0 && Math.abs(fark) <= 3) e('totalCents', 'uyari', `Toplam ve KDV %${r} oranıyla ${Math.abs(fark)} kuruş tutmuyor; toplamın ve KDV'nin son rakamlarını fişle karşılaştırın.`);
  }
  if (f.okumaCakismasi) e('totalCents', 'uyari', 'Okuma geçişleri farklı bilgiler verdi; orijinal fişle karşılaştırın.');
  if (f.bilgiFisi) e('merchant', 'uyari', 'Bu bir bilgi fişi: gider belgesi e-Arşiv faturadır. Faturanın ayrıca alındığını kontrol edin.');
  // KDV 0,00 ise fiş KDV'siz kabul edilir (oran satırı gerekmez); KDV okunamadıysa yukarıda "KDV tutarı yok" hatası verilir
  if (!L.length && f.vatCents > 0) e('vatLines', 'hata', 'KDV oran dağılımı (%1/%10/%20) girilmedi.');
  return u;
}

/**
 * Otomatik onay kararı (uygulama ve ölçüm araçları aynı kuralı kullanır). Hepsi gerekir:
 *  - doğrulamada hiç hata ve uyarı yok
 *  - sayfanın OCR güveni ≥ 70 ve tarih kelimesinin OCR güveni ≥ 85 (tarih hesapla doğrulanamayan tek alan)
 *  - hiçbir değer hesapla onarılmamış ya da az destekle oylanmamış
 * Gerçek fiş fotoğraflarında (Aralık 2026, 37 fiş) yanlış tarihli 2 fiş yalnızca tarih güveniyle ayırt edilebildi.
 */
export function otomatikOnay(f, uyarilar, { guven = 0, tarihGuven = null } = {}) {
  if (uyarilar.length) return false;
  if ((guven ?? 0) < 70) return false;
  if (tarihGuven === null || tarihGuven === undefined || tarihGuven < 85) return false;
  if (f.kvDuzeltildi || f.okumaCakismasi) return false;
  if (f.tutarDuzeltildi && !f.kdvHesapDogrulandi) return false;
  return true;
}

/** Hataların tamamı gerekçeyle aşılabilir türdense (fiş no / VKN belgede yok) true */
export const gerekceyleOnaylanabilir = u => u.some(x => x.seviye === 'hata') && u.filter(x => x.seviye === 'hata').every(x => x.gerekce);

/** KDV durumu: okunamayan KDV ile gerçekten KDV'siz fişi ayırır */
export function kdvDurumu(f) {
  if (f.vatCents === null) return 'okunamadi';
  if (f.vatCents === 0) return 'kdvsiz';
  return (f.vatLines || []).length ? 'dagitildi' : 'dagitilmadi';
}

export const hataVar = u => u.some(x => x.seviye === 'hata');
/** KDV matrahı = genel toplam − KDV − konaklama vergisi */
export const matrah = f => (!(f.totalCents > 0) || f.vatCents === null || f.vatCents < 0 || f.totalCents < f.vatCents + (f.kvCents || 0) ? null : f.totalCents - f.vatCents - (f.kvCents || 0));

/**
 * Konaklama vergisi oranı (hizmetin sunulduğu tarihe göre). Kaynak: 6802 s. GVK md. 34,
 * 11263 s. CK (01.05.2026–31.12.2026 %1), 12059 s. CK (2027 yılı %1). 2028'den itibaren yeni karar yoksa kanuni %2.
 * @returns {{ oran: number|null, kesin: boolean }}
 */
export function konaklamaOrani(tarihIso) {
  if (!tarihIso) return { oran: null, kesin: false };
  if (tarihIso < '2023-01-01') return { oran: 0, kesin: true };
  if (tarihIso < '2026-05-01') return { oran: 2, kesin: true };
  if (tarihIso <= '2027-12-31') return { oran: 1, kesin: true };
  return { oran: 2, kesin: false };
}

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
  const kv = f.kvCents || 0;
  if (vat > 0 && !L.length) {
    const r = tekOranBul(f.totalCents - kv, vat, f.date);
    if (r === null) throw new Error('KDV oran dağılımı yok.');
    L = [{ rate: r, baseCents: f.totalCents - kv - vat, vatCents: vat }];
  }
  const kdvHesap = r => h['kdv' + r] || h.kdv;
  for (const x of L) if (!kdvHesap(x.rate)) throw new Error(`%${x.rate} KDV hesap kodu tanımlı değil.`);

  const ac = [f.merchant, f.receiptNo ? 'Fiş ' + f.receiptNo : ''].filter(Boolean).join(' - ');
  const s = [];
  const matrahToplam = f.totalCents - vat - kv;
  if (L.length > 1) {
    let kalan = matrahToplam;
    L.forEach((x, i) => {
      const m = i === L.length - 1 ? kalan : (x.baseCents ?? Math.round(x.vatCents * 100 / x.rate));
      kalan -= m;
      s.push({ hesap: gider, aciklama: `${ac} (%${x.rate} matrah)`, borc: m, alacak: 0, oran: x.rate, tur: 'gider' });
    });
  } else {
    s.push({ hesap: gider, aciklama: ac, borc: matrahToplam, alacak: 0, oran: L[0]?.rate ?? null, tur: 'gider' });
  }
  let kdvKalan = vat;
  L.forEach((x, i) => {
    const k = i === L.length - 1 ? kdvKalan : x.vatCents;
    kdvKalan -= k;
    s.push({ hesap: kdvHesap(x.rate), aciklama: `${ac} (%${x.rate} KDV)`, borc: k, alacak: 0, oran: x.rate, tur: 'kdv' });
  });
  // Alıcı için konaklama vergisi indirilemez; gider niteliğindedir (ayrı hesap tanımlıysa oraya)
  if (kv > 0) s.push({ hesap: h.kv || gider, aciklama: `${ac} (konaklama vergisi)`, borc: kv, alacak: 0, oran: null, tur: 'kv' });
  s.push({ hesap: kasa, aciklama: ac, borc: 0, alacak: f.totalCents, oran: null, tur: 'odeme' });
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

// ---------------------------------------------------------------- Okuma kalitesi ve geçiş birleştirme

/** Okumada eksik kalan anahtar alanlar (ikinci OCR geçişine karar vermek için) */
export function okumaEksikleri(f) {
  const e = [];
  if (!f.merchant) e.push('merchant');
  if (!f.date) e.push('date');
  if (!f.receiptNo) e.push('receiptNo');
  if (!f.vkn || !vergiNoGecerli(f.vkn)) e.push('vkn');
  if (!(f.totalCents > 0)) e.push('totalCents');
  if (f.vatCents === null || f.vatCents < 0) e.push('vatCents');
  if (f.vatCents !== null && f.vatCents > 0 && !(f.vatLines || []).length) e.push('vatLines');
  if (kurusFarki(f)) e.push('totalCents');
  return e;
}

/**
 * Bir fotoğraftan ayrılan bölge mali fiş mi? Kredi kartı slipi (POS) ve yazısız/kesik parçalar kayıt oluşturmaz.
 * @returns {{ fis: boolean, neden: string }}
 */
export function fisMi(metin, f) {
  const S = sade(String(metin || ''));
  const kdvVar = /K[D0O]V/.test(S) || f.vatCents !== null;
  const pos = /SAT[I1][S5]/.test(S) && /[O0]NAY\s*K[O0]D|P[O0]S\s*N[O0]|[I1]SYER[I1]\s*N[O0]|KART\s*HAM[I1]L|BU\s*BELGEY[I1]/.test(S);
  if (pos && !kdvVar && !/T[O0]PLAM/.test(S)) return { fis: false, neden: 'kredi kartı slipi' };
  if (f.totalCents === null && f.vatCents === null && !f.date && !f.vkn) return { fis: false, neden: 'okunabilir fiş bilgisi yok' };
  return { fis: true, neden: '' };
}

/** Tek oranlı fişte toplam ile KDV arasındaki kuruş farkı (0 = tam uyum, null = hesaplanamaz) */
export function kurusFarki(f) {
  const L = f.vatLines || [];
  if (L.length !== 1 || !(L[0].rate > 0) || !(f.totalCents > 0) || !(f.vatCents > 0)) return null;
  const net = f.totalCents - (f.kvCents || 0), r = L[0].rate;
  return Math.round(net * r / (100 + r)) - f.vatCents;
}

/**
 * İki OCR geçişinin sonuçlarını alan alan birleştirir: ilk geçişte eksik/geçersiz olan alan,
 * ikinci geçişte geçerli okunmuşsa alınır. İki geçiş toplamda çelişirse ilk geçiş korunur.
 */
/** Yalnızca farklı görüntü geçişlerinden gelen iki bağımsız hesap kanıtı için çağrılır.
 * Tüm oran/matrah/KDV satırları ve belge kimliği birebir aynı olmalı.
 */
export function kdvHesabiDogrula(a,b) {
  if (!a.kdvHesapKaniti || !b.kdvHesapKaniti || a.okumaCakismasi || b.okumaCakismasi ||
      a.kvDuzeltildi || b.kvDuzeltildi || !a.date || !a.receiptNo || !vergiNoGecerli(a.vkn)) return false;
  if (!['date','receiptNo','vkn','totalCents','vatCents','kvCents'].every(k=>a[k]===b[k])) return false;
  const imza = f => JSON.stringify((f.vatLines||[]).map(x=>[x.rate,x.baseCents,x.vatCents]).sort((x,y)=>x[0]-y[0]));
  return a.totalCents>0 && a.vatCents>0 && a.vatLines.length>0 && imza(a)===imza(b) &&
    !dogrula(a).length && !dogrula(b).length;
}

export function okumaBirlestir(a, b) {
  const f = { ...a, vatLines: [...(a.vatLines || [])] };
  if (!f.merchant && b.merchant) f.merchant = b.merchant;
  if (!f.date && b.date) f.date = b.date;
  if (!f.receiptNo && b.receiptNo) f.receiptNo = b.receiptNo;
  if ((!f.vkn || !vergiNoGecerli(f.vkn)) && b.vkn && vergiNoGecerli(b.vkn)) f.vkn = b.vkn;
  if (!f.payment && b.payment) f.payment = b.payment;
  if (f.kvCents === null && b.kvCents !== null && b.kvCents !== undefined) { f.kvCents = b.kvCents; f.kvRate = b.kvRate; }
  if (b.bilgiFisi) f.bilgiFisi = true;
  if (a.tutarDuzeltildi || b.tutarDuzeltildi) f.tutarDuzeltildi = true;
  if (a.kvDuzeltildi || b.kvDuzeltildi) f.kvDuzeltildi = true;
  if (a.kdvHesapKaniti || b.kdvHesapKaniti) f.kdvHesapKaniti = true;
  if (a.kdvHesapDogrulandi || b.kdvHesapDogrulandi) f.kdvHesapDogrulandi = true;
  if (a.vatLines?.length && b.vatLines?.length && a.vatCents === b.vatCents &&
      JSON.stringify(a.vatLines.map(x=>[x.rate,x.baseCents,x.vatCents]).sort((x,y)=>x[0]-y[0])) !==
      JSON.stringify(b.vatLines.map(x=>[x.rate,x.baseCents,x.vatCents]).sort((x,y)=>x[0]-y[0]))) f.okumaCakismasi = true;
  const mevcut = v => v !== null && v !== undefined && v !== '';
  if (a.okumaCakismasi || b.okumaCakismasi || ['date','receiptNo','vatCents','kvCents'].some(k => mevcut(a[k]) && mevcut(b[k]) && a[k] !== b[k]) || (a.totalCents > 0 && b.totalCents > 0 && a.totalCents !== b.totalCents) || (vergiNoGecerli(a.vkn) && vergiNoGecerli(b.vkn) && a.vkn !== b.vkn)) f.okumaCakismasi = true;
  // 1. okumada toplam KDV'yi kuruşu kuruşuna tutmuyor, 2. okumada aynı KDV ile tam tutuyorsa 2. okumanın toplamı alınır
  if (kurusFarki(f) && b.totalCents !== null && b.vatCents === f.vatCents && b.totalCents !== f.totalCents
      && kurusFarki({ ...f, totalCents: b.totalCents, kvCents: b.kvCents ?? f.kvCents }) === 0) {
    (f.notlar ||= []).push(`Toplam 2. okumayla düzeltildi (${tl(f.totalCents)} → ${tl(b.totalCents)}).`);
    f.totalCents = b.totalCents;
    if (f.vatLines.length === 1) f.vatLines = [{ ...f.vatLines[0], baseCents: f.totalCents - (f.kvCents || 0) - f.vatCents }];
  }
  const toplamUyumlu = !(f.totalCents > 0) || !(b.totalCents > 0) || f.totalCents === b.totalCents;
  if (!(f.totalCents > 0) && b.totalCents > 0) f.totalCents = b.totalCents;
  if (f.vatCents === null && b.vatCents !== null && toplamUyumlu) f.vatCents = b.vatCents;
  if (!f.vatLines.length && (b.vatLines || []).length && toplamUyumlu && b.vatCents === f.vatCents) f.vatLines = b.vatLines.map(x => ({ ...x }));
  return f;
}
