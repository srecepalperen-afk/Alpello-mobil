import assert from 'node:assert/strict';
import test from 'node:test';
import { metindenAyristir, normalize, okumaBirlestir, otomatikOnay, dogrula, okumaEksikleri, matrah, kdvHesabiDogrula, yevmiyeSatirlari, vergiNoGecerli } from '../parser.js';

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


test('okumalar çelişirse otomatik onay verilmez ve işaret korunur', () => {
  const a = normalize({merchant:'TEST', date:'2026-12-01', receiptNo:'1', totalCents:11000, vatCents:1000});
  const b = normalize({merchant:'TEST', date:'2026-12-02', receiptNo:'1', totalCents:22000, vatCents:2000});
  const f = normalize(okumaBirlestir(a,b));
  assert.equal(f.okumaCakismasi,true);
  assert.equal(otomatikOnay(f,[],{guven:99,tarihGuven:99}),false);
  assert.ok(dogrula(f).some(u=>/geçişleri/.test(u.mesaj)));
});
test('ikinci geçişin hesapla düzeltilmiş KDV bayrağı kaybolmaz', () => {
  const a = normalize({totalCents:11000});
  const b = normalize({totalCents:11000,vatCents:1000,tutarDuzeltildi:true});
  const f = okumaBirlestir(a,b);
  assert.equal(f.vatCents,1000);
  assert.equal(f.tutarDuzeltildi,true);
});


test('sıfır toplam yeniden okuma ile tamamlanır; negatif matrah gösterilmez', () => {
  const a = normalize({totalCents:0, vatCents:4545});
  const b = normalize({totalCents:50000, vatCents:4545});
  assert.ok(okumaEksikleri(a).includes('totalCents'));
  assert.equal(matrah(a),null);
  const f=okumaBirlestir(a,b);
  assert.equal(f.totalCents,50000);
  assert.equal(f.vatCents,4545);
  assert.equal(matrah(f),45455);
});
test('açık oranlı ürün ve okunan KDV ile kayıp toplam önerilir', () => {
  const p=metindenAyristir('TEST LOKANTA\nTARİH 01.12.2026\nFİŞ NO: 0001\nYEMEK %10 *500,00\nTOPKDV *45,45\nTOPLAM *0,00');
  assert.equal(p.totalCents,50000);
  assert.equal(p.tutarDuzeltildi,true);
});
test('yalnız KDV varsa toplam uydurulmaz', () => {
  const p=metindenAyristir('TEST LOKANTA\nTARİH 01.12.2026\nFİŞ NO: 0001\nTOPKDV *45,45\nTOPLAM *0,00');
  assert.equal(p.totalCents,null);
});
test('üç KDV oranı ayrı kalır', () => {
  const p=metindenAyristir('TEST MARKET\nTARİH 01.12.2026\nFİŞ NO: 0001\nEKMEK %1 *101,00\nYEMEK %10 *110,00\nTEMİZLİK %20 *120,00\nTOPKDV *31,00\nTOPLAM *331,00');
  assert.deepEqual(p.vatLines.map(x=>[x.rate,x.baseCents,x.vatCents]),[[1,10000,100],[10,10000,1000],[20,10000,2000]]);
});

test('1000 TL brüt KDV hesabı: %1, %10, %20', () => {
  for (const [oran,kdv] of [[1,990],[10,9091],[20,16667]]) {
    const p=oku(oran,'TOPKDV okunamadı');
    assert.equal(p.vatCents,kdv);
    assert.equal(p.vatLines[0].baseCents,100000-kdv);
  }
});
test('hesaplanan KDV iki bağımsız geçiş doğrulamadan otomatik onay almaz', () => {
  const vkn=Array.from({length:10},(_,i)=>'123456789'+i).find(x=>/^\d{10}$/.test(x) && vergiNoGecerli(x));
  const p=normalize(metindenAyristir('TEST LOKANTA\nVKN '+vkn+'\nTARİH 01.12.2026\nFİŞ NO: 0001\nYEMEK %10 *500,00\nTOPKDV okunamadı\nTOPLAM *500,00'));
  assert.equal(p.kdvHesapKaniti,true);
  assert.equal(otomatikOnay(p,[],{guven:95,tarihGuven:95}),false);
  assert.equal(kdvHesabiDogrula(p,{...p}),true);
  assert.equal(kdvHesabiDogrula(p,{...p,receiptNo:'2'}),false);
  assert.equal(kdvHesabiDogrula(p,{...p,vatLines:[{rate:20,baseCents:45455,vatCents:4545}]}),false);
  assert.equal(otomatikOnay({...p,kdvHesapDogrulandi:true},[],{guven:95,tarihGuven:95}),true);
});
test('karma KDV yevmiyesi 3 matrah, 3 KDV ve 1 ödeme satırı olarak dengelenir', () => {
  const p=normalize(metindenAyristir('TEST MARKET\nTARİH 01.12.2026\nFİŞ NO: 0001\nEKMEK %1 *101,00\nYEMEK %10 *110,00\nTEMİZLİK %20 *120,00\nTOPKDV *31,00\nTOPLAM *331,00\nNAKİT *331,00'));
  const rows=yevmiyeSatirlari(p,{gider:'770.01',kdv1:'191.01',kdv10:'191.10',kdv20:'191.20',kasa:'100.01'});
  assert.equal(rows.length,7);
  assert.deepEqual(rows.filter(x=>x.tur==='kdv').map(x=>[x.oran,x.borc]),[[1,100],[10,1000],[20,2000]]);
  assert.equal(rows.reduce((s,x)=>s+x.borc,0),33100);
  assert.equal(rows.reduce((s,x)=>s+x.alacak,0),33100);
});