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
  evrakNo: 'Evrak / belge no',
  evrakTarihi: 'Evrak tarihi',
  aciklama: 'Satır açıklaması',
  borc: 'Borç',
  alacak: 'Alacak',
  belgeTuru: 'Belge türü',
  vkn: 'Satıcı VKN/TCKN',
  unvan: 'Satıcı ünvanı',
  kdvOrani: 'KDV oranı',
};
const ONERI = [
  [/BOR[CÇ]/i, 'borc'], [/ALACAK/i, 'alacak'], [/HESAP\s*KOD/i, 'hesapKodu'],
  [/EVRAK\s*TAR|BELGE\s*TAR/i, 'evrakTarihi'], [/EVRAK\s*NO|BELGE\s*NO/i, 'evrakNo'], [/BELGE\s*T[UÜ]R/i, 'belgeTuru'],
  [/F[İI]Ş\s*TAR|YEVM[İI]YE\s*TAR|^TAR[İI]H/i, 'fisTarihi'], [/F[İI]Ş\s*A[CÇ]/i, 'fisAciklama'],
  [/F[İI]Ş\s*NO|YEVM[İI]YE\s*NO|MAHSUP/i, 'fisNo'], [/DETAY|SATIR|A[CÇ]IKLAMA/i, 'aciklama'],
  [/VKN|VERG[İI]\s*NO|TCKN/i, 'vkn'], [/[ÜU]NVAN|F[İI]RMA|CAR[İI]/i, 'unvan'], [/ORAN/i, 'kdvOrani'],
];
/** Başlık adından alan önerisi */
export function alanOner(baslik) {
  for (const [re, alan] of ONERI) if (re.test(String(baslik))) return alan;
  return 'bos';
}

/** Luca Excel Veri Aktarımı başlıklarına göre başlangıç ayarları. */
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

/** Şablon onaylı ve kullanılabilir mi? */
export function sablonDurumu(s) {
  if (!s || !Array.isArray(s.kolonlar) || !s.kolonlar.length) return { hazir: false, neden: 'LUCA şablonu tanımlı değil.' };
  const alanlar = s.kolonlar.map(k => k.alan);
  for (const z of ['hesapKodu', 'borc', 'alacak']) if (!alanlar.includes(z)) return { hazir: false, neden: `Şablonda "${LUCA_ALANLARI[z]}" sütunu eşleştirilmedi.` };
  if (!s.onay) return { hazir: false, neden: 'Şablon henüz doğrulanmadı. LUCA\'da bir test aktarımı yapıp Ayarlar → LUCA şablonu ekranından onaylayın.' };
  return { hazir: true, neden: '' };
}

/** Önizleme ile dosyanın ortak onay, hesap kodu ve muhasebe satırı denetimleri. */
export function lucaOnizle(kayitlar, mukellef, baslangicNo, { gruplama } = {}) {
  const h = mukellef.accounts || {};
  const haric = [], fisler = [];
  let no = Number.isInteger(baslangicNo) && baslangicNo > 0 ? baslangicNo : 1;
  let sonTarih;
  for (const r of sirala(kayitlar)) {
    if (r.status !== 'onaylandi') { haric.push({ id: r.id, neden: 'Onaylanmamış.' }); continue; }
    // Gerekçeyle onaylanmış eksikler (fiş no / VKN belgede yok) dışındaki her hata aktarımı engeller
    const u = dogrula(r.fis).filter(x => x.seviye === 'hata' && !(x.gerekce && r.onayNotu));
    if (u.length) { haric.push({ id: r.id, neden: u[0].mesaj }); continue; }
    let ys;
    try { ys = yevmiyeSatirlari(r.fis, h, r.expenseAccount); } catch (e) { haric.push({ id: r.id, neden: e.message }); continue; }
    if (gruplama !== 'gun' || sonTarih !== r.fis.date) no++;
    sonTarih = r.fis.date;
    fisler.push({ id: r.id, no: no - 1, fis: r.fis, satirlar: ys });
  }
  return { fisler, haric, sonrakiNo: no };
}

/** Onaylı şablon için doğrulanmış muhasebe satırlarından aktarım dosyası üretir. */
export function lucaOlustur(kayitlar, mukellef, sablon, baslangicNo) {
  const d = sablonDurumu(sablon);
  if (!d.hazir) throw new Error(d.neden);
  const { fisler, haric, sonrakiNo } = lucaOnizle(kayitlar, mukellef, baslangicNo, sablon);
  const satirlar = [];
  for (const { fis: f, no, satirlar: ys } of fisler) {
    const fisAc = sablon.gruplama === 'gun' ? 'Günlük gider fişleri' : `${f.merchant || 'Gider'}${f.receiptNo ? ' fiş no ' + f.receiptNo : ''}`;
    for (const s of ys) {
      const tutar = k => (k ? (sablon.tutarBicimi === 'metin' ? tl(k).replace(/\./g, '') : k) : null);
      const tarih = sablon.tarihBicimi === 'egik' ? tarihTR(f.date).replaceAll('.', '/')
        : sablon.tarihBicimi === 'metin' ? tarihTR(f.date) : f.date;
      const v = {
        bos: '', fisNo: no, fisTarihi: tarih, fisAciklama: fisAc, hesapKodu: s.hesap, evrakNo: f.receiptNo,
        evrakTarihi: tarih, aciklama: s.aciklama, borc: tutar(s.borc), alacak: tutar(s.alacak),
        belgeTuru: sablon.belgeTuru || '', vkn: f.vkn, unvan: f.merchant, kdvOrani: s.oran ?? '',
      };
      satirlar.push(sablon.kolonlar.map(k => v[k.alan] ?? ''));
    }
  }
  const tip = alan => (alan === 'borc' || alan === 'alacak') && sablon.tutarBicimi !== 'metin' ? 'tutar'
    : (alan === 'fisTarihi' || alan === 'evrakTarihi') && !['metin', 'egik'].includes(sablon.tarihBicimi) ? 'tarih'
      : alan === 'fisNo' ? 'sayi' : 'metin';
  const kolonlar = sablon.kolonlar.map(k => ({ baslik: k.baslik, tip: tip(k.alan), genislik: /ciklama/.test(k.alan) ? 34 : 14 }));
  return { dosya: satirlar.length ? xlsxOlustur([{ ad: 'Fiş Aktarım Şablon', kolonlar, satirlar }]) : null, dahil: fisler.map(f => f.id), haric, satirSayisi: satirlar.length, sonrakiNo };
}

/** Dosya adı: yalnızca harf, rakam, boşluk, nokta, alt çizgi ve tire */
export function dosyaAdi(on, mukellef, uzanti) {
  const temiz = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '_').slice(0, 40);
  const d = new Date();
  const t = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${on}${mukellef ? '_' + temiz(mukellef.name) : ''}_${t}.${uzanti}`;
}
