import assert from 'node:assert/strict';
import test from 'node:test';
import { lucaOlustur, lucaOnizle, ORNEK_SABLON } from '../export.js';
import { normalize } from '../parser.js';

const mukellef = { accounts: { gider: '770.01', kasa: '100.01', kdv1: '191.108.01', kdv10: '191.108.10', kdv20: '191.108.20' } };
const ornekler = [[1, 99010, 990], [10, 90909, 9091], [20, 83333, 16667]];
const belgeler = ornekler.map(([rate, baseCents, vatCents], i) => ({
  id: String(i + 1), status: 'onaylandi', onayNotu: 'Sentetik test belgesinde VKN yok.',
  fis: normalize({ merchant: 'Test marketi', date: '2025-12-01', receiptNo: String(i + 1),
    payment: 'nakit', totalCents: 100000, vatCents, vatLines: [{ rate, baseCents, vatCents }] }),
}));

test('%1, %10 ve %20 belgeleri doğru hesaplara kuruşu kuruşuna dağıtılır', () => {
  const p = lucaOnizle(belgeler, mukellef, 7);
  assert.deepEqual(p.haric, []);
  assert.deepEqual(p.fisler.map(f => f.no), [7, 8, 9]);
  for (const [i, [oran, matrah, kdv]] of ornekler.entries()) {
    const satirlar = p.fisler[i].satirlar;
    assert.deepEqual(satirlar.map(s => [s.hesap, s.borc, s.alacak]), [
      ['770.01', matrah, 0],
      ['191.108.' + String(oran).padStart(2, '0'), kdv, 0],
      ['100.01', 0, 100000],
    ]);
  }
  const cikti = lucaOlustur(belgeler, mukellef, { ...ORNEK_SABLON, onay: { tarih: 'test' } }, 7);
  assert.ok(cikti.dosya.length);
  assert.deepEqual(cikti.dahil, ['1', '2', '3']);
  assert.equal(cikti.satirSayisi, 9);
  assert.equal(cikti.sonrakiNo, 10);
});

test('önizleme şablon olmadan çalışır, Excel onaylı şablon gerektirir', () => {
  const kontrol = { ...belgeler[0], status: 'kontrol' };
  assert.match(lucaOnizle([kontrol], mukellef, 1).haric[0].neden, /Onaylanmamış/);
  assert.match(lucaOnizle(belgeler, { accounts: {} }, 1).haric[0].neden, /Gider hesap kodu/);
  assert.throws(() => lucaOlustur(belgeler, mukellef, ORNEK_SABLON, 1), /Şablon henüz doğrulanmadı/);
});

test('günlük gruplama aynı günün üç belgesini aynı fişe toplar ve farklı günü ayırır', () => {
  const ertesi = { ...belgeler[0], id: '4', fis: { ...belgeler[0].fis, date: '2025-12-02' } };
  const sablon = { ...ORNEK_SABLON, gruplama: 'gun', onay: { tarih: 'test' } };
  const plan = lucaOnizle([...belgeler, ertesi], mukellef, 7, sablon);
  assert.deepEqual(plan.fisler.map(f => f.no), [7, 7, 7, 8]);
  assert.equal(plan.sonrakiNo, 9);
  const cikti = lucaOlustur(belgeler, mukellef, sablon, 7);
  assert.equal(cikti.satirSayisi, 9);
  assert.equal(cikti.sonrakiNo, 8);
});
