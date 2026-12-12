// LUCA aktarımı: LUCA "Fiş Detayı" ekranındaki örnek düzen, gruplama, dosya bölme ve onay imzası.
// Satıcılar, VKN'ler ve tutarlar sentetiktir (VKN'ler kontrol hanesinden geçecek şekilde üretildi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { xlsxBasliklar } from '../xlsx.js';
import {
  lucaHazirla, lucaOlustur, sablonImzasi, sablonDurumu, hesapAdlariOku, hesapAdlariYaz,
  ORNEK_SABLON, LUCA_EKRAN_SABLONU, LUCA_DOSYA_FIS_SINIRI, LUCA_SECENEK_VARSAYILAN,
} from '../export.js';
import { normalize } from '../parser.js';

mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
const out = ad => new URL('./out/' + ad, import.meta.url);

const MUKELLEF = {
  id: 'm1', name: 'Deneme Müşteri', vkn: '1000095029',
  accounts: { gider: '770.01', kdv1: '191.108.01', kdv10: '191.108.10', kdv20: '191.108.20', kasa: '100.01', kart: '102.01' },
  accountNames: { '770.01': 'GENEL YÖNETİM GİDERLERİ', '191.108.01': '%1 İndirilecek KDV', '191.108.10': '%10 İndirilecek KDV', '191.108.20': '%20 İndirilecek KDV', '100.01': 'Kasa' },
};
const fis = (id, merchant, vkn, rate, base, vat, extra = {}) => ({
  id, taxpayerId: 'm1', status: 'onaylandi', onayKaynak: 'kullanici',
  fis: normalize({ merchant, date: '2026-12-01', receiptNo: id.replace(/\D/g, '') || '1', vkn, totalCents: base + vat, vatCents: vat,
    vatLines: [{ rate, baseCents: base, vatCents: vat }], payment: 'nakit', ...extra }),
});
// LUCA ekranındaki örnekle aynı tutarlar: her biri 1.000,00 TL, %1 / %10 / %20
const ORNEK = [
  fis('a1', 'Birinci Market', '1000126705', 1, 99010, 990),
  fis('a2', 'İkinci Market', '1000134624', 10, 90909, 9091),
  fis('a3', 'Üçüncü Market', '10000000078', 20, 83333, 16667),
];
const onayla = s => ({ ...s, onay: { tarih: '2026-12-12T00:00:00Z', not: 'birim testi' } });

test('LUCA Fiş Detayı düzeni: ekrandaki örnek fişle satır satır aynı', () => {
  const h = lucaHazirla(ORNEK, MUKELLEF, LUCA_EKRAN_SABLONU, 1);
  assert.equal(h.fisler.length, 1, 'üç fiş tek muhasebe fişinde');
  assert.deepEqual(h.haric, []);
  const s = h.fisler[0].satirlar;
  assert.deepEqual(s.map(x => [x.hesapKodu, x.borc, x.alacak]), [
    ['770.01', 99010, 0], ['191.108.01', 990, 0], ['100.01', 0, 100000],
    ['770.01', 90909, 0], ['191.108.10', 9091, 0], ['100.01', 0, 100000],
    ['770.01', 83333, 0], ['191.108.20', 16667, 0], ['100.01', 0, 100000],
  ]);
  assert.equal(h.borc, 300000); assert.equal(h.alacak, 300000);
  assert.equal(h.kdv, 26748, 'LUCA ekranındaki "191 Toplam: 267,48"');
  // TC/Vergi No ve BaBs yalnızca gider satırında; açıklama yalnızca satıcı adı; BT "YZ"
  assert.deepEqual(s.map(x => x.vkn), ['1000126705', '', '', '1000134624', '', '', '10000000078', '', '']);
  assert.deepEqual(s.map(x => x.giderSatiri), [true, false, false, true, false, false, true, false, false]);
  assert.deepEqual([...new Set(s.map(x => x.belgeTuru))], ['YZ']);
  assert.deepEqual(s.slice(0, 3).map(x => x.aciklama), ['Birinci Market', 'Birinci Market', 'Birinci Market']);
  assert.deepEqual(s.slice(0, 3).map(x => x.hesapAdi), ['GENEL YÖNETİM GİDERLERİ', '%1 İndirilecek KDV', 'Kasa']);
  assert.ok(s.every(x => x.fisNo === 1 && x.fisTarihi === '2026-12-01' && x.evrakTarihi === '2026-12-01'));
});

test('BA/BS değeri yalnızca gider satırına yazılır', () => {
  const h = lucaHazirla(ORNEK, MUKELLEF, { ...LUCA_EKRAN_SABLONU, babsDegeri: 'E' }, 1);
  assert.deepEqual(h.fisler[0].satirlar.map(x => x.babs), ['E', '', '', 'E', '', '', 'E', '', '']);
});

test('Varsayılanlar v0.6 davranışını korur (her fiş ayrı muhasebe fişi, ayrıntılı açıklama, VKN her satırda)', () => {
  const h = lucaHazirla(ORNEK, MUKELLEF, ORNEK_SABLON, 5);
  assert.deepEqual(h.fisler.map(f => f.no), [5, 6, 7]);
  assert.equal(h.sonrakiNo, 8);
  assert.equal(h.fisler[0].satirlar[1].aciklama, 'Birinci Market - Fiş 1 (%1 KDV)');
  assert.deepEqual(h.fisler[0].satirlar.map(x => x.vkn), ['1000126705', '1000126705', '1000126705']);
  assert.equal(h.fisler[0].aciklama, 'Birinci Market fiş no 1');
});

test('Günlük gruplama: aynı günün fişleri bir muhasebe fişi, evrak tarihi fişin kendi tarihi', () => {
  const k = [...ORNEK, fis('b4', 'Dördüncü Market', '1000126705', 20, 10000, 2000, { date: '2026-12-03' })];
  const h = lucaHazirla(k, MUKELLEF, { ...ORNEK_SABLON, gruplama: 'gun' }, 1);
  assert.deepEqual(h.fisler.map(f => [f.no, f.tarih, f.satirlar.length]), [[1, '2026-12-01', 9], [2, '2026-12-03', 3]]);
  assert.equal(h.fisler[0].aciklama, '3 gider fişi 01.12.2026');
  const t = lucaHazirla(k, MUKELLEF, { ...ORNEK_SABLON, gruplama: 'toplu' }, 1);
  assert.equal(t.fisler.length, 1);
  assert.equal(t.fisler[0].tarih, '2026-12-03', 'toplu fişin tarihi son fiş tarihi');
  assert.equal(t.fisler[0].aciklama, '4 gider fişi 01.12.2026-03.12.2026');
  assert.equal(t.fisler[0].satirlar.at(-1).evrakTarihi, '2026-12-03');
  for (const f of [...h.fisler, ...t.fisler]) {
    assert.equal(f.satirlar.reduce((a, x) => a + x.borc, 0), f.satirlar.reduce((a, x) => a + x.alacak, 0), 'her muhasebe fişi dengeli');
  }
});

test('Onaysız, hatalı ya da hesap kodu eksik fiş alınmaz; gruplama bunu değiştirmez', () => {
  const k = [...ORNEK,
    { ...fis('c5', 'Kontrol Bekleyen', '1000126705', 20, 1000, 200), status: 'kontrol' },
    fis('c6', 'Oransız', '1000126705', 8, 1000, 80),
  ];
  const h = lucaHazirla(k, { ...MUKELLEF, accounts: { ...MUKELLEF.accounts } }, LUCA_EKRAN_SABLONU, 1);
  assert.deepEqual(h.dahil, ['a1', 'a2', 'a3']);
  assert.deepEqual(h.haric.map(x => x.id).sort(), ['c5', 'c6']);
});

test('Dosyalar en çok 50 muhasebe fişinde bölünür', async () => {
  const k = Array.from({ length: 120 }, (_, i) => fis('d' + (i + 1), 'Market ' + (i + 1), '1000126705', 20, 1000, 200));
  const l = lucaOlustur(k, MUKELLEF, onayla(ORNEK_SABLON), 10);
  assert.equal(LUCA_DOSYA_FIS_SINIRI, 50);
  assert.deepEqual(l.dosyalar.map(d => [d.ilkNo, d.sonNo, d.fisSayisi]), [[10, 59, 50], [60, 109, 50], [110, 129, 20]]);
  assert.equal(l.sonrakiNo, 130);
  assert.equal(l.fisSayisi, 120);
  assert.equal(l.dosya, l.dosyalar[0].dosya);
  // Toplu modda tek muhasebe fişi tek dosyadır
  const t = lucaOlustur(k, MUKELLEF, onayla({ ...ORNEK_SABLON, gruplama: 'toplu' }), 1);
  assert.equal(t.dosyalar.length, 1);
  assert.equal(t.satirSayisi, 360);
});

test('LUCA ekran düzeniyle dosya: başlıklar birebir, ilk satır doğru', async () => {
  assert.equal(sablonDurumu(LUCA_EKRAN_SABLONU).hazir, false, 'doğrulanmamış düzenle dosya üretilmez');
  assert.throws(() => lucaOlustur(ORNEK, MUKELLEF, LUCA_EKRAN_SABLONU, 1), /doğrulanmadı/);
  const k = [...ORNEK, fis('e9', '=HYPERLINK("http://x")', '1000126705', 20, 1000, 200)];
  const l = lucaOlustur(k, MUKELLEF, onayla(LUCA_EKRAN_SABLONU), 1);
  writeFileSync(out('luca-ekran.xlsx'), l.dosya);
  const { basliklar, ornek } = await xlsxBasliklar(l.dosya);
  assert.deepEqual(basliklar, ['Fiş No', 'Fiş Tarihi', 'Fiş Açıklama', 'Hesap Kodu', 'Hesap Adı', 'Evrak No', 'Evrak Tarihi', 'BT', 'TC/Vergi No', 'Açıklama', 'Borç', 'Alacak', 'Miktar', 'BaBs']);
  assert.equal(ornek[3], '770.01');
  assert.equal(ornek[4], 'GENEL YÖNETİM GİDERLERİ');
  assert.equal(ornek[7], 'YZ');
  assert.equal(ornek[8], '1000126705');
});

test('Onay imzası: çıktıyı değiştiren her seçenek imzayı değiştirir; eski şablon varsayılanlarla aynıdır', () => {
  const eski = structuredClone(ORNEK_SABLON); // v0.6'da kaydedilmiş şablonda yeni alanlar yoktur
  assert.equal(sablonImzasi(eski), sablonImzasi({ ...eski, ...LUCA_SECENEK_VARSAYILAN }));
  const imza = sablonImzasi(LUCA_EKRAN_SABLONU);
  for (const [k, v] of [['gruplama', 'gun'], ['aciklamaBicimi', 'ayrintili'], ['vknSatiri', 'hepsi'], ['babsDegeri', 'E'], ['belgeTuru', 'Fiş'], ['tarihBicimi', 'metin'], ['tutarBicimi', 'metin']]) {
    assert.notEqual(sablonImzasi({ ...LUCA_EKRAN_SABLONU, [k]: v }), imza, k);
  }
  const kolon = structuredClone(LUCA_EKRAN_SABLONU); kolon.kolonlar[4].alan = 'bos';
  assert.notEqual(sablonImzasi(kolon), imza);
  assert.equal(sablonImzasi({ ...LUCA_EKRAN_SABLONU, onay: { tarih: 'x', not: 'y' } }), imza, 'onayın kendisi imzaya girmez');
});

test('Hesap adları: LUCA hesap planından yapıştırılan metin okunur', () => {
  const a = hesapAdlariOku('770.01\tGENEL YÖNETİM GİDERLERİ\n191.108.20 %20 İndirilecek KDV - Yurtiçi\n100.01;Kasa\n\nbaşlık satırı\n102 = BANKALAR');
  assert.deepEqual(a, { '770.01': 'GENEL YÖNETİM GİDERLERİ', '191.108.20': '%20 İndirilecek KDV - Yurtiçi', '100.01': 'Kasa', '102': 'BANKALAR' });
  assert.deepEqual(hesapAdlariOku(hesapAdlariYaz(a)), a);
});

test('Toplu fiş ay sınırını aşmaz: farklı aylar ayrı muhasebe fişi', () => {
  const k = [...ORNEK, fis('f7', 'Kasım Sonu', '1000126705', 20, 1000, 200, { date: '2026-11-30' }), fis('f8', 'Ekim', '1000126705', 20, 1000, 200, { date: '2026-10-31' })];
  const h = lucaHazirla(k, MUKELLEF, LUCA_EKRAN_SABLONU, 1);
  assert.deepEqual(h.fisler.map(f => [f.no, f.tarih, f.kayitlar.length]), [[1, '2026-10-31', 1], [2, '2026-11-30', 1], [3, '2026-12-01', 3]]);
});

test('Çok oranlı ve konaklama vergili fiş: VKN ve BA/BS yalnızca ilk gider satırında, fiş dengeli', () => {
  // %10 konaklama (matrah 12.000, KDV 1.200, konaklama v. 120) + %1 ürün (matrah 100, KDV 1) — sentetik
  const otel = { id: 'g1', taxpayerId: 'm1', status: 'onaylandi', onayKaynak: 'kullanici',
    fis: normalize({ merchant: 'Deneme Otel', date: '2026-12-05', receiptNo: '55', vkn: '1000134624', payment: 'kart',
      totalCents: 1332000 + 10100, vatCents: 120000 + 100, kvCents: 12000,
      vatLines: [{ rate: 10, baseCents: 1200000, vatCents: 120000 }, { rate: 1, baseCents: 10000, vatCents: 100 }] }) };
  const h = lucaHazirla([otel], { ...MUKELLEF, accounts: { ...MUKELLEF.accounts, kv: '770.05' } }, { ...LUCA_EKRAN_SABLONU, babsDegeri: 'E' }, 1);
  assert.deepEqual(h.haric, []);
  const s = h.fisler[0].satirlar;
  assert.deepEqual(s.map(x => x.hesapKodu), ['770.01', '770.01', '191.108.10', '191.108.01', '770.05', '102.01']);
  assert.deepEqual(s.map(x => x.vkn), ['1000134624', '', '', '', '', '']);
  assert.deepEqual(s.map(x => x.babs), ['E', '', '', '', '', '']);
  assert.equal(s.reduce((a, x) => a + x.borc, 0), s.reduce((a, x) => a + x.alacak, 0));
  assert.equal(s.at(-1).alacak, 1342100);
  assert.equal(s[4].borc, 12000, 'konaklama vergisi ayrı satır');
});

test('Hesap adları: ayırıcısız satır bölünmez', () => {
  assert.deepEqual(hesapAdlariOku('7701 Ad\n770.01Bitişik'), { '7701': 'Ad' });
});
