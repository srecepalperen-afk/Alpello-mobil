import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  kurus, tl, tarih, vknGecerli, tcknGecerli, metindenAyristir, normalize, dogrula, hataVar,
  yevmiyeSatirlari, mukerrerBul, tekOranBul,
} from '../parser.js';

const BUGUN = '2026-12-11';

test('kuruş ayrıştırma ve biçim', () => {
  assert.equal(kurus('1.234,56'), 123456);
  assert.equal(kurus('*1.234,56 TL'), 123456);
  assert.equal(kurus('1,234.56'), 123456);
  assert.equal(kurus('12,5'), 1250);
  assert.equal(kurus('12.50'), 1250);
  assert.equal(kurus('1.500'), 150000);
  assert.equal(kurus('0,10'), 10);
  assert.equal(kurus(0.1 + 0.2), 30);
  assert.equal(kurus('abc'), null);
  assert.equal(kurus(''), null);
  assert.equal(tl(123456), '1.234,56');
  assert.equal(tl(5), '0,05');
});

test('tarih', () => {
  assert.equal(tarih('TARİH : 11.12.2026 SAAT 13:05'), '2026-12-11');
  assert.equal(tarih('12.12.26'), '2026-12-12');
  assert.equal(tarih('11/12/2026'), '2026-12-11');
  assert.equal(tarih('31.02.2026'), null);
  assert.equal(tarih('SAAT 13:05'), null);
});

test('VKN ve TCKN kontrol haneleri', () => {
  assert.ok(vknGecerli('1234567890'));
  for (const v of ['9876543210', '1111111111', '5550005555', '4440004444', '1234567891']) assert.ok(!vknGecerli(v), v);
  assert.ok(tcknGecerli('10000000146'));
  assert.ok(!tcknGecerli('10000000147'));
  assert.ok(!tcknGecerli('00000000146'));
});

// v0.1 incelemesinde başarısız olan örnekler
test('A: "KADIKÖY V.D. 1234567890" biçiminde VKN okunur', () => {
  const f = metindenAyristir(`ÖRNEK GIDA SAN. TİC. LTD. ŞTİ.
ATATÜRK CAD. NO:5 KADIKÖY/İSTANBUL
KADIKÖY V.D. 1234567890
TARİH : 11.12.2026  SAAT : 13:05
FİŞ NO : 0042
EKMEK            %1    *10,00
DETERJAN         %20  *120,00
TOPKDV                 *20,10
TOPLAM                *130,00
NAKİT                 *130,00`);
  assert.equal(f.vkn, '1234567890');
  assert.equal(f.merchant, 'ÖRNEK GIDA SAN. TİC. LTD. ŞTİ.');
  assert.equal(f.date, '2026-12-11');
  assert.equal(f.receiptNo, '42');
  assert.equal(f.totalCents, 13000);
  assert.equal(f.vatCents, 2010);
  assert.deepEqual(f.vatLines, [{ rate: 1, baseCents: 990, vatCents: 10 }, { rate: 20, baseCents: 10000, vatCents: 2000 }]);
  assert.equal(f.payment, 'nakit');
  assert.deepEqual(dogrula(normalize(f), { bugunIso: BUGUN }), []);
});

test('D: karşılama satırı satıcı olmaz, "VD: BEŞİKTAŞ" VKN okunur, oran satırından KDV', () => {
  const f = metindenAyristir(`*** HOŞGELDİNİZ ***
KAFE LTD ŞTİ
VD: BEŞİKTAŞ 4440004444
12.12.26
FİŞ NO 3
ARA TOPLAM *50,00
KDV %10 *4,55
TOPLAM *50,00`);
  assert.equal(f.merchant, 'KAFE LTD ŞTİ');
  assert.equal(f.vkn, '4440004444'); // okunur ama…
  const u = dogrula(normalize(f), { bugunIso: '2026-12-12' });
  assert.ok(u.some(x => x.alan === 'vkn' && x.seviye === 'hata')); // …kontrol hanesi hatası verilir
  assert.equal(f.vatCents, 455);
  assert.deepEqual(f.vatLines, [{ rate: 10, baseCents: 4545, vatCents: 455 }]);
  assert.equal(f.totalCents, 5000);
});

test('F: OCR harf hataları (F1Ş N0, nokta ondalık)', () => {
  const f = metindenAyristir(`DÖNER EVİ
V.D.NO: 5550005555
11.12.2026
F1Ş N0: 15
TOPKDV *3.33
TOPLAM *200.00`);
  assert.equal(f.receiptNo, '15');
  assert.equal(f.totalCents, 20000);
  assert.equal(f.vatCents, 333);
});

test('B, C, E: v0.1 de geçen örnekler geçmeye devam eder', () => {
  const b = metindenAyristir(`MARKET A.Ş.\nVKN: 9876543210\n11/12/2026 FIS NO:12\nTOPLAM KDV *16,67\nTOPLAM *100,00`);
  assert.deepEqual([b.merchant, b.date, b.receiptNo, b.vkn, b.totalCents, b.vatCents], ['MARKET A.Ş.', '2026-12-11', '12', '9876543210', 10000, 1667]);
  assert.deepEqual(b.vatLines, [{ rate: 20, baseCents: 8333, vatCents: 1667 }]); // tek oran çıkarımı
  const c = metindenAyristir(`AKARYAKIT LTD\nVERGİ NO 1111111111\n10.12.2026\nFİŞ NO: 77\nTOPKDV *250,00\nTOPLAM *1.500,00`);
  assert.deepEqual([c.totalCents, c.vatCents, c.receiptNo], [150000, 25000, '77']);
  const e = metindenAyristir(`BÜFE\n11.12.2026\nFİŞ NO: 9\nTOPKDV\n*1,98\nTOPLAM\n*11,90`);
  assert.deepEqual([e.totalCents, e.vatCents, e.receiptNo], [1190, 198, '9']);
});

test('Gerçek yerel OCR çıktısı (tesseract-core + tur.traineddata)', () => {
  const f = metindenAyristir(readFileSync(new URL('./ocr-ornek-1.txt', import.meta.url), 'utf8'));
  assert.equal(f.merchant, 'ÖRNEK GIDA SAN. TİC. LTD. ŞTİ.');
  assert.equal(f.vkn, '1234567890');
  assert.equal(f.date, '2026-12-11');
  assert.equal(f.receiptNo, '42');
  assert.equal(f.totalCents, 13000);
  assert.equal(f.vatCents, 2010);
  // OCR "%1" → "&1", "%20" → "20" okudu; ürün satırlarından hesaplanan dağılım TOPKDV ile tuttuğu için kabul edilir
  assert.deepEqual(f.vatLines, [{ rate: 1, baseCents: 990, vatCents: 10 }, { rate: 20, baseCents: 10000, vatCents: 2000 }]);
  assert.deepEqual(dogrula(normalize(f), { bugunIso: BUGUN }), []);
});

test('Telefon numarası VKN sanılmaz; etiketsiz geçerli numara not ile alınır', () => {
  const f = metindenAyristir(`ABC LTD\nTEL 2161234567\nTARİH 11.12.2026\nTOPLAM *10,00`);
  assert.equal(f.vkn, '');
  const g = metindenAyristir(`ABC LTD\n1234567890\nTOPLAM *10,00`);
  assert.equal(g.vkn, '1234567890');
  assert.ok(g.notlar.length);
});

test('Çok oranlı açık KDV satırları ve matrah satırları', () => {
  const f = metindenAyristir(`XYZ MARKET A.Ş.
TARİH 01.12.2026
FİŞ NO: 120
KDV MATRAHI %1 *99,01
KDV %1 *0,99
KDV MATRAHI %10 *200,00
KDV %10 *20,00
KDV MATRAHI %20 *500,00
KDV %20 *100,00
TOPKDV *120,99
TOPLAM *920,00
KREDİ KARTI *920,00`);
  assert.deepEqual(f.vatLines, [
    { rate: 1, baseCents: 9901, vatCents: 99 },
    { rate: 10, baseCents: 20000, vatCents: 2000 },
    { rate: 20, baseCents: 50000, vatCents: 10000 },
  ]);
  assert.equal(f.payment, 'kart');
  assert.deepEqual(dogrula(normalize({ ...f, vkn: '1234567890' }), { bugunIso: BUGUN }), []);
});

test('Doğrulama: ileri tarih, aşırı KDV, tutarsız oran satırları, eski oran', () => {
  const u = dogrula(normalize({ merchant: 'X', date: '20.12.2026', vkn: '1234567890', total: '100', vat: '30' }), { bugunIso: BUGUN });
  assert.ok(u.some(x => x.alan === 'date' && x.seviye === 'hata'));
  assert.ok(u.some(x => x.alan === 'vatCents' && x.seviye === 'hata'));
  const v = dogrula(normalize({ merchant: 'X', date: '10.12.2026', vkn: '1234567890', totalCents: 12000, vatCents: 2000,
    vatLines: [{ rate: 18, baseCents: 10000, vatCents: 1800 }] }), { bugunIso: BUGUN });
  assert.ok(v.some(x => x.mesaj.includes('%18')));
  assert.ok(hataVar(v)); // 1800 ≠ 2000
});

test('Tek oran çıkarımı', () => {
  assert.equal(tekOranBul(12000, 2000), 20);
  assert.equal(tekOranBul(11000, 1000), 10);
  assert.equal(tekOranBul(10100, 100), 1);
  assert.equal(tekOranBul(10000, 1234), null);
  assert.equal(tekOranBul(11800, 1800, '2026-01-01'), null);
  assert.equal(tekOranBul(11800, 1800, '2022-01-01'), 18);
});

test('Yevmiye satırları dengeli; hesap/oran eksikse kayıt üretmez', () => {
  const h = { gider: '770.01', kdv: '191.01', kdv20: '191.20', kasa: '100.01', kart: '102.01' };
  const durumlar = [
    { totalCents: 13000, vatCents: 2010, vatLines: [{ rate: 1, baseCents: 990, vatCents: 10 }, { rate: 20, baseCents: 10000, vatCents: 2000 }], payment: 'nakit' },
    { totalCents: 9999, vatCents: 1667, vatLines: [], payment: 'kart' },
    { totalCents: 5000, vatCents: 0, vatLines: [] },
    { totalCents: 33333, vatCents: 3111, vatLines: [{ rate: 10, baseCents: null, vatCents: 1000 }, { rate: 20, baseCents: null, vatCents: 2110 }] },
  ];
  for (const d of durumlar) {
    const s = yevmiyeSatirlari({ merchant: 'M', receiptNo: '1', ...d }, h);
    assert.equal(s.reduce((a, x) => a + x.borc, 0), s.reduce((a, x) => a + x.alacak, 0));
    assert.equal(s.at(-1).alacak, d.totalCents);
    assert.ok(s.every(x => x.borc >= 0));
  }
  const kart = yevmiyeSatirlari({ merchant: 'M', ...durumlar[1] }, h);
  assert.equal(kart.at(-1).hesap, '102.01');
  assert.equal(kart.find(x => x.oran === 20 && x.borc === 1667).hesap, '191.20');
  assert.throws(() => yevmiyeSatirlari({ merchant: 'M', totalCents: 10000, vatCents: 1234, vatLines: [] }, h), /oran/);
  assert.throws(() => yevmiyeSatirlari({ merchant: 'M', totalCents: 10000, vatCents: 0, vatLines: [] }, { kasa: '100' }), /Gider/);
});

test('Mükerrer kayıt', () => {
  const a = { id: 'a', taxpayerId: 't1', fis: normalize({ merchant: 'Örnek Gıda', date: '2026-12-11', receiptNo: '42', vkn: '1234567890', totalCents: 13000 }) };
  const b = { id: 'b', taxpayerId: 't1', fis: { ...a.fis } };
  const c = { id: 'c', taxpayerId: 't2', fis: { ...a.fis } };
  const d = { id: 'd', taxpayerId: 't1', fis: { ...a.fis, receiptNo: '', vkn: '', merchant: 'ÖRNEK GIDA' } };
  assert.equal(mukerrerBul(b, [a])[0].seviye, 'hata');
  assert.equal(mukerrerBul(c, [a])[0].seviye, 'uyari');
  assert.equal(mukerrerBul(d, [a])[0].seviye, 'uyari');
  assert.deepEqual(mukerrerBul({ ...b, fis: { ...a.fis, receiptNo: '43' } }, [a]), []);
});

test('Gerçek OCR çıktısı: "KDV %10" → "KDV 510" okunması', () => {
  const f = metindenAyristir(readFileSync(new URL('./ocr-ornek-2.txt', import.meta.url), 'utf8'));
  assert.equal(f.merchant, 'KAFE LTD ŞTİ');
  assert.equal(f.vkn, '10000000146');
  assert.equal(f.totalCents, 5500);
  assert.equal(f.vatCents, 500);
  assert.deepEqual(f.vatLines, [{ rate: 10, baseCents: 5000, vatCents: 500 }]);
  assert.deepEqual(dogrula(normalize(f), { bugunIso: BUGUN }), []);
});

test('OCR oran karışıklığı yanlış dağılım üretmez (TOPKDV ile tutmazsa alınmaz)', () => {
  const f = metindenAyristir(`ABC LTD\nSU 5 *10,00\nÇAY 20 *30,00\nTOPKDV *3,00\nTOPLAM *40,00`);
  assert.deepEqual(f.vatLines, []);
  // Açık satırdan yanlış oran okunursa doğrulama yakalar
  const g = normalize({ merchant: 'X', date: '2026-12-01', vkn: '1234567890', totalCents: 5500, vatCents: 500, vatLines: [{ rate: 20, baseCents: 5000, vatCents: 500 }] });
  assert.ok(dogrula(g, { bugunIso: BUGUN }).some(x => x.mesaj.includes('matrah × oran')));
});
