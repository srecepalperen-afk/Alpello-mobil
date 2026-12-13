import assert from 'node:assert/strict';
import test from 'node:test';
import { metindenAyristir } from '../parser.js';

function oku(oran, kdv) {
  return metindenAyristir(`ÖRNEK MARKET\nFiş No 15\n01.12.2026\nÜRÜN %${oran} *1.000,00\n${kdv}\nTOPLAM *1.000,00\nNAKİT *1.000,00`);
}

test('OCR para birimi, satıra düşen tutar ve KDV TUTARI etiketini okur', () => {
  for (const [oran, satir, beklenen] of [
    [1, 'TOPKDV\n*9,90 TL', 990],
    [10, 'KDV TUTARI *90,91 TL', 9091],
    [20, 'KDV: *166, 67 TRY', 16667],
  ]) {
    const f = oku(oran, satir);
    assert.equal(f.totalCents, 100000);
    assert.equal(f.vatCents, beklenen);
    assert.deepEqual(f.vatLines, [{ rate: oran, baseCents: 100000 - beklenen, vatCents: beklenen }]);
  }
});

test('KDV kuruşundaki OCR harfini doldurur ve düzeltmeyi işaretler', () => {
  const f = oku(10, 'TOPKDV *90,9I');
  assert.equal(f.vatCents, 9091);
  assert.equal(f.tutarDuzeltildi, true);
  assert.match(f.notlar.join(' '), /OCR karakteri/);
  const eksik = oku(10, 'TOPKDV okunamadı');
  assert.equal(eksik.vatCents, 9091);
  assert.equal(eksik.tutarDuzeltildi, true);
});


test('KDV eksikse tutarsız veya açık oranı olmayan kalemden KDV uydurmaz', () => {
  const oku = kalem => metindenAyristir('ÖRNEK MARKET\nFiş No 15\n01.12.2026\n' + kalem + '\nTOPKDV okunamadı\nTOPLAM *110,00');
  assert.equal(oku('YEMEK %10 *100,00').vatCents, null);
  assert.equal(oku('YEMEK 10 *110,00').vatCents, null);
  assert.equal(oku('YEMEK %10 *110,00').vatCents, 1000);
});
