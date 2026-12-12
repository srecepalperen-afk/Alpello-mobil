// ALPELLO Mobil — CSV, Excel ve LUCA aktarım dosyaları
import { xlsxOlustur } from './xlsx.js';
import { matrah, oranKdv, dogrula, hataVar, yevmiyeSatirlari, tarihTR, tl } from './parser.js';

const DURUM = { bekliyor: 'Sırada', okunuyor: 'Okunuyor', kontrol: 'Kontrol bekliyor', onaylandi: 'Onaylı', okunamadi: 'Okunamadı' };

function sirala(kayitlar) {
  return [...kayitlar].sort((a, b) => (a.fis.date || '').localeCompare(b.fis.date || '') ||
    String(a.fis.receiptNo).localeCompare(String(b.fis.receiptNo), 'tr', { numeric: true }));
}

// ---------------------------------------------------------------- CSV (v0.1 ile uyumlu sütunlar + yeni sütunlar)
const hucre = v => {
  let s = String(v ?? '');
  if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s; // Excel formül enjeksiyonuna karşı
  return '"' + s.replace(/"/g, '""') + '"';
};
export function csvOlustur(kayitlar, mukellefAdi) {
  const t = k => (k === null || k === undefined ? '' : tl(k).replace(/\./g, ''));
  const satirlar = [['Mükellef', 'Satıcı', 'Tarih', 'Fiş No', 'VKN/TCKN', 'Toplam TL', 'KDV TL', 'Matrah TL', 'Açıklama',
    'KDV %1', 'KDV %10', 'KDV %20', 'Ödeme', 'Durum', 'Konaklama V. TL']];
  for (const r of sirala(kayitlar)) {
    const f = r.fis;
    satirlar.push([mukellefAdi(r.taxpayerId), f.merchant, f.date || '', f.receiptNo, f.vkn, t(f.totalCents), t(f.vatCents), t(matrah(f)),
      r.note || '', t(oranKdv(f, 1)), t(oranKdv(f, 10)), t(oranKdv(f, 20)), f.payment, DURUM[r.status] || r.status, t(f.kvCents || null)]);
  }
  return '﻿' + satirlar.map(s => s.map(hucre).join(';')).join('\r\n');
}

// ---------------------------------------------------------------- Excel
export function excelOlustur(kayitlar, mukellefler) {
  const mk = Object.fromEntries(mukellefler.map(m => [m.id, m]));
  const kolon = [
    ['Mükellef', 'metin', 28], ['Mükellef VKN', 'metin', 13], ['Tarih', 'tarih', 11], ['Fiş No', 'metin', 9],
    ['Satıcı', 'metin', 32], ['Satıcı VKN/TCKN', 'metin', 14], ['Matrah', 'tutar', 12],
    ['KDV %1', 'tutar', 10], ['KDV %10', 'tutar', 10], ['KDV %20', 'tutar', 10], ['KDV (diğer/dağıtılmamış)', 'tutar', 14],
    ['KDV Toplam', 'tutar', 12], ['Konaklama V.', 'tutar', 11], ['Toplam', 'tutar', 12], ['Ödeme', 'metin', 8], ['Gider Hesabı', 'metin', 12],
    ['Durum', 'metin', 15], ['Onay', 'metin', 30], ['Uyarılar', 'metin', 40], ['Açıklama', 'metin', 28],
  ].map(([baslik, tip, genislik]) => ({ baslik, tip, genislik }));
  const satirlar = sirala(kayitlar).map(r => {
    const f = r.fis, m = mk[r.taxpayerId] || {};
    const k1 = oranKdv(f, 1), k10 = oranKdv(f, 10), k20 = oranKdv(f, 20);
    const diger = f.vatCents !== null ? f.vatCents - (k1 || 0) - (k10 || 0) - (k20 || 0) : null;
    const u = dogrula(f).map(x => x.mesaj).join(' ');
    return [m.name || '', m.vkn || '', f.date, f.receiptNo, f.merchant, f.vkn, matrah(f), k1, k10, k20, diger || null,
      f.vatCents, f.kvCents || null, f.totalCents, f.payment === 'kart' ? 'Kart' : f.payment === 'nakit' ? 'Nakit' : '',
      r.expenseAccount || m.accounts?.gider || '', DURUM[r.status] || r.status,
      r.status !== 'onaylandi' ? '' : r.onayKaynak === 'otomatik' ? 'Otomatik (tüm kontroller geçti)' : r.onayKaynak === 'gerekce' ? 'Gerekçeli: ' + (r.onayNotu || '') : 'Kullanıcı',
      u, r.note || ''];
  });
  const ozet = {};
  for (const r of kayitlar) {
    const o = ozet[r.taxpayerId] ||= { adet: 0, matrah: 0, k1: 0, k10: 0, k20: 0, kdv: 0, kv: 0, toplam: 0 };
    o.adet++; o.matrah += matrah(r.fis) || 0; o.kdv += r.fis.vatCents || 0; o.kv += r.fis.kvCents || 0; o.toplam += r.fis.totalCents || 0;
    o.k1 += oranKdv(r.fis, 1) || 0; o.k10 += oranKdv(r.fis, 10) || 0; o.k20 += oranKdv(r.fis, 20) || 0;
  }
  const oz = Object.entries(ozet).map(([id, o]) => [mk[id]?.name || '(mükellefsiz)', mk[id]?.vkn || '', o.adet, o.matrah, o.k1, o.k10, o.k20, o.kdv, o.kv, o.toplam]);
  return xlsxOlustur([
    { ad: 'Fişler', kolonlar: kolon, satirlar },
    { ad: 'Özet', kolonlar: [['Mükellef', 'metin', 30], ['VKN', 'metin', 13], ['Fiş', 'sayi', 7], ['Matrah', 'tutar'], ['KDV %1', 'tutar'], ['KDV %10', 'tutar'], ['KDV %20', 'tutar'], ['KDV Toplam', 'tutar'], ['Konaklama V.', 'tutar'], ['Toplam', 'tutar']].map(([baslik, tip, genislik]) => ({ baslik, tip, genislik })), satirlar: oz },
  ]);
}

// ---------------------------------------------------------------- LUCA
export const LUCA_ALANLARI = {
  bos: '(boş bırak)',
  fisNo: 'Muhasebe fiş no',
  fisTarihi: 'Muhasebe fiş tarihi',
  fisAciklama: 'Fiş açıklaması',
  hesapKodu: 'Hesap kodu',
  hesapAdi: 'Hesap adı',
  evrakNo: 'Evrak / belge no',
  evrakTarihi: 'Evrak tarihi',
  aciklama: 'Satır açıklaması',
  borc: 'Borç',
  alacak: 'Alacak',
  miktar: 'Miktar (0)',
  belgeTuru: 'Belge türü (BT)',
  vkn: 'Satıcı VKN/TCKN',
  unvan: 'Satıcı ünvanı',
  kdvOrani: 'KDV oranı',
  babs: 'BA/BS işareti',
};
const ONERI = [
  [/BOR[CÇ]/i, 'borc'], [/ALACAK/i, 'alacak'], [/HESAP\s*AD/i, 'hesapAdi'], [/HESAP/i, 'hesapKodu'],
  [/EVRAK\s*TAR|BELGE\s*TAR/i, 'evrakTarihi'], [/EVRAK\s*NO|BELGE\s*NO/i, 'evrakNo'], [/BELGE\s*T[UÜ]R|^\s*BT\s*$/i, 'belgeTuru'],
  [/F[İI]Ş\s*TAR|YEVM[İI]YE\s*TAR|^TAR[İI]H/i, 'fisTarihi'], [/F[İI]Ş\s*A[CÇ]/i, 'fisAciklama'],
  [/F[İI]Ş\s*NO|YEVM[İI]YE\s*NO|MAHSUP/i, 'fisNo'], [/DETAY|SATIR|A[CÇ]IKLAMA/i, 'aciklama'],
  [/VKN|VERG[İI]\s*NO|TCKN|TC\s*\//i, 'vkn'], [/[ÜU]NVAN|F[İI]RMA|CAR[İI]/i, 'unvan'], [/ORAN/i, 'kdvOrani'],
  [/^\s*BA\s*\/?\s*BS\s*$/i, 'babs'], [/M[İI]KTAR/i, 'miktar'],
];
/** Başlık adından alan önerisi */
export function alanOner(baslik) {
  for (const [re, alan] of ONERI) if (re.test(String(baslik))) return alan;
  return 'bos';
}

/**
 * Çıktıyı değiştiren seçenekler ve varsayılanları. Varsayılanlar v0.6 davranışını birebir korur;
 * eski kayıtlı şablonlar ve yedekler bu alanlar olmadan da aynı dosyayı üretir.
 *  gruplama:       'belge' her fiş ayrı muhasebe fişi ('fis' eşanlamlı) | 'gun' aynı günün fişleri tek muhasebe fişi
 *                  | 'toplu' seçimdeki fişler tek muhasebe fişi — ay bazında (bir muhasebe fişi iki ayı/dönemi kapsamaz)
 *  aciklamaBicimi: 'ayrintili' "Satıcı - Fiş 12 (%20 KDV)" | 'sade' yalnızca satıcı adı
 *  vknSatiri:      'hepsi' VKN her satıra | 'gider' yalnızca fişin ilk gider (matrah) satırına
 *  babsDegeri:     BA/BS sütununa fişin ilk gider satırında yazılacak değer (LUCA şablonundaki değer; boşsa boş kalır).
 *                  Çok oranlı fişte birden fazla gider satırı olur; belge bir kez sayılsın diye yalnızca ilkine yazılır.
 *                  LUCA'nın BA/BS'yi satırdan mı belgeden mi saydığı doğrulanmadı.
 */
export const LUCA_SECENEK_VARSAYILAN = Object.freeze({ gruplama: 'belge', aciklamaBicimi: 'ayrintili', vknSatiri: 'hepsi', babsDegeri: '' });
const GRUPLAMA = { belge: 'belge', fis: 'belge', gun: 'gun', toplu: 'toplu' };
const secenek = s => {
  const o = { ...LUCA_SECENEK_VARSAYILAN, ...Object.fromEntries(Object.entries(s || {}).filter(([k, v]) => k in LUCA_SECENEK_VARSAYILAN && v !== undefined && v !== null)) };
  o.gruplama = GRUPLAMA[o.gruplama] || 'belge';
  return o;
};

/** LUCA bir yüklemede en çok 50 fiş kabul eder (masaüstü ALPELLO ile aynı sınır); dosyalar 50 muhasebe fişinde bölünür. */
export const LUCA_DOSYA_FIS_SINIRI = 50;

/** LUCA Excel Veri Aktarımı başlıklarına göre başlangıç ayarları (masaüstü ALPELLO ile aynı başlıklar). DOĞRULANMAMIŞTIR. */
export const ORNEK_SABLON = {
  ad: 'Örnek (doğrulanmamış)',
  kaynak: 'ornek',
  kolonlar: [
    ['Fiş No', 'fisNo'], ['Fiş Tarihi', 'fisTarihi'], ['Fiş Açıklama', 'fisAciklama'], ['Hesap Kodu', 'hesapKodu'],
    ['Evrak No', 'evrakNo'], ['Evrak Tarihi', 'evrakTarihi'], ['Detay Açıklama', 'aciklama'], ['Borç', 'borc'],
    ['Alacak', 'alacak'], ['Miktar', 'bos'], ['Belge Türü', 'belgeTuru'],
    ['Para Birimi', 'bos'], ['Kur', 'bos'], ['Döviz Tutar', 'bos'],
  ].map(([baslik, alan]) => ({ baslik, alan })),
  tarihBicimi: 'egik',
  tutarBicimi: 'sayi',
  belgeTuru: 'MF',
  onay: null,
};

/**
 * LUCA "Fiş Detayı" ekranındaki sütun sırası ve elle girilmiş örnek fişin düzeni (12.12.2026 ekrandan okundu):
 * her fiş gider + oran başına KDV + kasa satırı, açıklamada satıcı adı, TC/Vergi No ve BaBs yalnızca gider satırında,
 * BT "YZ", birden fazla fiş tek muhasebe fişinde. Excel aktarım şablonu bu ekrandan farklı olabilir: DOĞRULANMAMIŞTIR.
 */
export const LUCA_EKRAN_SABLONU = {
  ad: 'LUCA Fiş Detayı düzeni (doğrulanmamış)',
  kaynak: 'luca-ekran',
  kolonlar: [
    ['Fiş No', 'fisNo'], ['Fiş Tarihi', 'fisTarihi'], ['Fiş Açıklama', 'fisAciklama'], ['Hesap Kodu', 'hesapKodu'],
    ['Hesap Adı', 'hesapAdi'], ['Evrak No', 'evrakNo'], ['Evrak Tarihi', 'evrakTarihi'], ['BT', 'belgeTuru'],
    ['TC/Vergi No', 'vkn'], ['Açıklama', 'aciklama'], ['Borç', 'borc'], ['Alacak', 'alacak'], ['Miktar', 'miktar'], ['BaBs', 'babs'],
  ].map(([baslik, alan]) => ({ baslik, alan })),
  tarihBicimi: 'tarih',
  tutarBicimi: 'sayi',
  belgeTuru: 'YZ',
  gruplama: 'toplu',
  aciklamaBicimi: 'sade',
  vknSatiri: 'gider',
  babsDegeri: '',
  onay: null,
};

/** Şablonun çıktıyı belirleyen her şeyi; bu değişirse eski onay geçersizdir. */
export function sablonImzasi(s) {
  if (!s) return '';
  const o = secenek(s);
  return JSON.stringify([(s.kolonlar || []).map(k => [k.baslik, k.alan]), s.tarihBicimi || 'tarih', s.tutarBicimi || 'sayi',
    s.belgeTuru || '', o.gruplama, o.aciklamaBicimi, o.vknSatiri, o.babsDegeri]);
}

/** Şablon onaylı ve kullanılabilir mi? */
export function sablonDurumu(s) {
  if (!s || !Array.isArray(s.kolonlar) || !s.kolonlar.length) return { hazir: false, neden: 'LUCA şablonu tanımlı değil.' };
  const alanlar = s.kolonlar.map(k => k.alan);
  for (const z of ['hesapKodu', 'borc', 'alacak']) if (!alanlar.includes(z)) return { hazir: false, neden: `Şablonda "${LUCA_ALANLARI[z]}" sütunu eşleştirilmedi.` };
  if (!s.onay) return { hazir: false, neden: 'Şablon henüz doğrulanmadı. LUCA\'da bir test aktarımı yapıp Ayarlar → LUCA şablonu ekranından onaylayın.' };
  return { hazir: true, neden: '' };
}

/**
 * Hesap adları metnini okur. Her satır: "kod ad" (boşluk, sekme, ";" ya da "=" ile ayrılmış).
 * LUCA hesap planından kopyalanan iki sütunlu metin doğrudan yapıştırılabilir.
 */
export function hesapAdlariOku(metin) {
  const out = {};
  for (const satir of String(metin || '').split(/\r?\n/)) {
    // Kod ile ad arasında ayırıcı zorunlu: "7701 Ad" 770 + "1 Ad" diye bölünmez, kod 7701 olur.
    const m = satir.trim().match(/^([0-9]{3,}(?:[.\-][0-9A-Za-z]+)*)(?:\s*[\t;=]\s*|\s+)(.+)$/);
    if (m && m[2].trim()) out[m[1]] = m[2].trim().slice(0, 120);
  }
  return out;
}
export const hesapAdlariYaz = adlar => Object.entries(adlar || {}).sort(([a], [b]) => a.localeCompare(b, 'tr', { numeric: true })).map(([k, v]) => `${k} ${v}`).join('\n');

/**
 * LUCA satırlarını hazırlar (şablon onayı gerekmez; önizleme ve dosya aynı satırları kullanır).
 * Sadece onaylı ve hatasız fişler alınır. Tutarlar kuruş tamsayıdır.
 * @returns {{ fisler: {no, tarih, aciklama, satirlar: object[], kayitlar: string[]}[], dahil, haric, satirSayisi, sonrakiNo, borc, alacak, kdv }}
 */
export function lucaHazirla(kayitlar, mukellef, sablon, baslangicNo) {
  const o = secenek(sablon);
  const h = mukellef?.accounts || {};
  const adlar = mukellef?.accountNames || {};
  const haric = [], dahil = [];
  const gruplar = new Map();
  for (const r of sirala(kayitlar)) {
    if (r.status !== 'onaylandi') { haric.push({ id: r.id, neden: 'Onaylanmamış.' }); continue; }
    // Gerekçeyle onaylanmış eksikler (fiş no / VKN belgede yok) dışındaki her hata aktarımı engeller
    const u = dogrula(r.fis).filter(x => x.seviye === 'hata' && !(x.gerekce && r.onayNotu));
    if (u.length) { haric.push({ id: r.id, neden: u[0].mesaj }); continue; }
    if (!r.fis.date) { haric.push({ id: r.id, neden: 'Fiş tarihi yok.' }); continue; }
    let ys;
    try { ys = yevmiyeSatirlari(r.fis, h, r.expenseAccount); } catch (e) { haric.push({ id: r.id, neden: e.message }); continue; }
    const anahtar = o.gruplama === 'toplu' ? 'ay:' + r.fis.date.slice(0, 7) : o.gruplama === 'gun' ? r.fis.date : r.id;
    if (!gruplar.has(anahtar)) gruplar.set(anahtar, []);
    gruplar.get(anahtar).push({ r, ys });
    dahil.push(r.id);
  }
  let no = Number.isInteger(baslangicNo) && baslangicNo > 0 ? baslangicNo : 1;
  const fisler = [];
  let borc = 0, alacak = 0, kdv = 0;
  for (const grup of gruplar.values()) {
    const tarihler = grup.map(g => g.r.fis.date).sort();
    // Toplu fişin tarihi seçimdeki son fiş tarihidir; her satırın evrak tarihi kendi fişinin tarihidir.
    const fisTarihi = tarihler[tarihler.length - 1];
    const tek = grup.length === 1 ? grup[0].r.fis : null;
    const fisAciklama = tek ? `${tek.merchant || 'Gider'}${tek.receiptNo ? ' fiş no ' + tek.receiptNo : ''}`
      : tarihler[0] === fisTarihi ? `${grup.length} gider fişi ${tarihTR(fisTarihi)}` : `${grup.length} gider fişi ${tarihTR(tarihler[0])}-${tarihTR(fisTarihi)}`;
    const satirlar = [];
    for (const { r, ys } of grup) {
      const f = r.fis;
      let ilkGider = true;
      for (const s of ys) {
        const giderSatiri = s.tur === 'gider';
        const belgeSatiri = giderSatiri && ilkGider; // VKN (gider modunda) ve BA/BS yalnızca bu satırda
        if (giderSatiri) ilkGider = false;
        satirlar.push({
          fisNo: no, fisTarihi, fisAciklama: fisAciklama.slice(0, 250), hesapKodu: s.hesap, hesapAdi: adlar[s.hesap] || '',
          evrakNo: f.receiptNo || '', evrakTarihi: f.date,
          aciklama: (o.aciklamaBicimi === 'sade' ? (f.merchant || 'Gider') : s.aciklama).slice(0, 250),
          borc: s.borc, alacak: s.alacak, miktar: 0, belgeTuru: sablon?.belgeTuru || '',
          vkn: o.vknSatiri === 'gider' && !belgeSatiri ? '' : (f.vkn || ''), unvan: f.merchant || '', kdvOrani: s.oran ?? '',
          babs: belgeSatiri ? o.babsDegeri : '', giderSatiri, belgeSatiri, kayitId: r.id,
        });
        borc += s.borc; alacak += s.alacak;
        if (s.tur === 'kdv') kdv += s.borc;
      }
    }
    fisler.push({ no, tarih: fisTarihi, aciklama: fisAciklama, satirlar, kayitlar: grup.map(g => g.r.id) });
    no++;
  }
  return { fisler, dahil, haric, satirSayisi: fisler.reduce((t, f) => t + f.satirlar.length, 0), sonrakiNo: no, borc, alacak, kdv };
}

/**
 * Belge başına önizleme (v0.6.2 arayüzü): her onaylı fiş için muhasebe fişi numarası ve yevmiye satırları.
 * lucaHazirla ile aynı denetim ve gruplamayı kullanır.
 * @returns {{ fisler: {id, no, fis, satirlar: {hesap, borc, alacak, oran}[]}[], haric, sonrakiNo }}
 */
export function lucaOnizle(kayitlar, mukellef, baslangicNo, sablon = {}) {
  const h = lucaHazirla(kayitlar, mukellef, sablon, baslangicNo);
  const kayit = Object.fromEntries(kayitlar.map(r => [r.id, r]));
  const fisler = h.fisler.flatMap(f => f.kayitlar.map(id => ({
    id, no: f.no, fis: kayit[id].fis,
    satirlar: f.satirlar.filter(s => s.kayitId === id).map(s => ({ hesap: s.hesapKodu, borc: s.borc, alacak: s.alacak, oran: s.kdvOrani === '' ? null : s.kdvOrani })),
  })));
  return { fisler, haric: h.haric, sonrakiNo: h.sonrakiNo };
}

/**
 * LUCA aktarım dosyalarını hazırlar. Şablon onaylı olmalıdır. Her dosyada en çok 50 muhasebe fişi bulunur.
 * @returns {{ dosya: Uint8Array|null, dosyalar: {dosya: Uint8Array, ilkNo, sonNo, fisSayisi}[], dahil, haric, satirSayisi, sonrakiNo, fisSayisi }}
 */
export function lucaOlustur(kayitlar, mukellef, sablon, baslangicNo) {
  const d = sablonDurumu(sablon);
  if (!d.hazir) throw new Error(d.neden);
  const h = lucaHazirla(kayitlar, mukellef, sablon, baslangicNo);
  const tutar = k => (k ? (sablon.tutarBicimi === 'metin' ? tl(k).replace(/\./g, '') : k) : null);
  const tarih = t => (sablon.tarihBicimi === 'egik' ? tarihTR(t).replaceAll('.', '/') : sablon.tarihBicimi === 'metin' ? tarihTR(t) : t);
  const deger = (s, alan) => {
    switch (alan) {
      case 'borc': case 'alacak': return tutar(s[alan]);
      case 'fisTarihi': case 'evrakTarihi': return tarih(s[alan]);
      case 'bos': return '';
      default: return s[alan] ?? '';
    }
  };
  const tip = alan => (alan === 'borc' || alan === 'alacak') && sablon.tutarBicimi !== 'metin' ? 'tutar'
    : (alan === 'fisTarihi' || alan === 'evrakTarihi') && !['metin', 'egik'].includes(sablon.tarihBicimi) ? 'tarih'
      : alan === 'fisNo' || alan === 'miktar' ? 'sayi' : 'metin';
  const kolonlar = sablon.kolonlar.map(k => ({ baslik: k.baslik, tip: tip(k.alan), genislik: /ciklama/.test(k.alan) ? 34 : k.alan === 'hesapAdi' ? 30 : 14 }));
  const dosyalar = [];
  for (let i = 0; i < h.fisler.length; i += LUCA_DOSYA_FIS_SINIRI) {
    const parca = h.fisler.slice(i, i + LUCA_DOSYA_FIS_SINIRI);
    const satirlar = parca.flatMap(f => f.satirlar.map(s => sablon.kolonlar.map(k => deger(s, k.alan))));
    dosyalar.push({ dosya: xlsxOlustur([{ ad: 'Fiş Aktarım Şablon', kolonlar, satirlar }]), ilkNo: parca[0].no, sonNo: parca[parca.length - 1].no, fisSayisi: parca.length });
  }
  return { dosya: dosyalar[0]?.dosya || null, dosyalar, dahil: h.dahil, haric: h.haric, satirSayisi: h.satirSayisi, sonrakiNo: h.sonrakiNo, fisSayisi: h.fisler.length };
}

/** Dosya adı: yalnızca harf, rakam, boşluk, nokta, alt çizgi ve tire */
export function dosyaAdi(on, mukellef, uzanti) {
  const temiz = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '_').slice(0, 40);
  const d = new Date();
  const t = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${on}${mukellef ? '_' + temiz(mukellef.name) : ''}_${t}.${uzanti}`;
}
