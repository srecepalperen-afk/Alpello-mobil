import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { kasaOlustur, kasaAc, kasaParolaDegistir, sifreleJSON, cozJSON, parolaZayif } from '../crypto.js';
import { yedekOlustur, yedekOku } from '../backup.js';
import { xlsxBasliklar } from '../xlsx.js';
import { excelOlustur, csvOlustur, lucaOlustur, sablonDurumu, ORNEK_SABLON, alanOner } from '../export.js';
import { normalize } from '../parser.js';

mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
const out = ad => new URL('./out/' + ad, import.meta.url);

test('kasa: oluştur, aç, yanlış parola, parola değiştir', async () => {
  const { kasa, anahtar } = await kasaOlustur('gizli1234');
  const kutu = await sifreleJSON(anahtar, { a: 1, ş: 'ğüş' }, 'kayitlar:x');
  const a2 = await kasaAc(kasa, 'gizli1234');
  assert.deepEqual(await cozJSON(a2, kutu, 'kayitlar:x'), { a: 1, ş: 'ğüş' });
  await assert.rejects(() => cozJSON(a2, kutu, 'kayitlar:y'), /çözülemedi/); // başka kayda taşınamaz
  await assert.rejects(() => kasaAc(kasa, 'yanlis1234'), /Parola yanlış/);
  const yeni = await kasaParolaDegistir(kasa, 'gizli1234', 'yeniParola9');
  const a3 = await kasaAc(yeni, 'yeniParola9');
  assert.deepEqual(await cozJSON(a3, kutu, 'kayitlar:x'), { a: 1, ş: 'ğüş' }); // veri yeniden şifrelenmeden açılır
  assert.ok(parolaZayif('kisa'));
  assert.equal(parolaZayif('uzunParola1'), '');
});

function ornekVeri(n) {
  const mukellefler = [{ id: 'm1', name: 'Örnek Müşteri Ltd. Şti.', vkn: '1234567890', accounts: {} }];
  const kayitlar = [], fotolar = {};
  for (let i = 0; i < n; i++) {
    const id = 'k' + i;
    kayitlar.push({ id, taxpayerId: 'm1', status: 'onaylandi', hasPhoto: true, updated: i, fis: normalize({ merchant: 'Satıcı ' + i, totalCents: 1000 + i }) });
    fotolar[id + 'full'] = new Blob([new Uint8Array(30000).fill(i % 255)], { type: 'image/jpeg' });
    fotolar[id + 'thumb'] = new Blob([new Uint8Array(500).fill(7)], { type: 'image/jpeg' });
  }
  return { mukellefler, kayitlar, fotoOku: async (id, tur) => fotolar[id + tur] };
}

test('şifreli yedek: çok parçalı, geri yükleme, yanlış parola, eksik parça', async () => {
  const v = ornekVeri(12);
  const parcalar = await yedekOlustur(v, 'yedekParola1', { parcaBoyutu: 100 * 1024 });
  assert.ok(parcalar.length >= 3, 'birden çok parça');
  for (const p of parcalar) assert.ok(p.size <= 100 * 1024 + 40000);
  // Şifreli içerikte düz metin geçmemeli
  const ham = Buffer.from(await parcalar[0].arrayBuffer()).toString('latin1');
  assert.ok(!ham.includes('Satıcı') && !ham.includes('Satici') && !ham.includes('1234567890'));

  let veri = null; const gelen = {};
  const ozet = await yedekOku(parcalar.reverse(), 'yedekParola1', {
    veri: async x => { veri = x; }, foto: async (id, tur, b) => { gelen[id + tur] = b.size; },
  });
  assert.equal(ozet.kayitAdedi, 12);
  assert.equal(ozet.fotoAdedi, 12);
  assert.equal(ozet.beklenenFoto, 12);
  assert.equal(veri.kayitlar[3].fis.merchant, 'Satıcı 3');
  assert.equal(gelen.k5full, 30000);

  await assert.rejects(() => yedekOku(parcalar, 'yanlisParola1', { veri: async () => {}, foto: async () => {} }), /parolası yanlış/);
  const eksik = await yedekOku(parcalar.slice(1), 'yedekParola1', { veri: async () => {}, foto: async () => {} });
  assert.ok(eksik.fotoAdedi < 12); // uygulama bunu "eksik parça" olarak bildirir
  const yarim = new File([(await parcalar[0].arrayBuffer()).slice(0, parcalar[0].size - 100)], 'y.alpbak');
  await assert.rejects(() => yedekOku([yarim], 'yedekParola1', { veri: async () => {}, foto: async () => {} }), /eksik/);
});

test('v0.1 JSON yedeği okunur', async () => {
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 217]).toString('base64');
  const dosya = new File([JSON.stringify({ format: 'alpello-v1', receipts: [{ id: 'x', merchant: 'A', taxpayer: 'T', date: '2026-12-01', totalCents: 500, vatCents: null, photo: jpeg }] })], 'eski.json');
  let fisler;
  const o = await yedekOku([dosya], '', { v1: async f => { fisler = f; } });
  assert.equal(o.surum, 1);
  assert.equal(fisler[0].photo.size, 4);
});

test('LUCA şablon başlıkları okunur (sıkıştırılmış .xlsx)', async () => {
  const buf = new Uint8Array(readFileSync(new URL('./fixtures/sentetik-sablon.xlsx', import.meta.url)));
  const { basliklar, ornek } = await xlsxBasliklar(buf);
  assert.deepEqual(basliklar.slice(0, 4), ['Fiş No', 'Fiş Tarihi', 'Fiş Açıklama', 'Hesap Kodu']);
  assert.equal(ornek[3], '770.01');
  assert.deepEqual(basliklar.map(alanOner), ['fisNo', 'fisTarihi', 'fisAciklama', 'hesapKodu', 'evrakNo', 'evrakTarihi', 'aciklama', 'borc', 'alacak', 'miktar', 'belgeTuru']);
});

test('Excel, CSV ve LUCA', async () => {
  const m = { id: 'm1', name: 'Örnek Müşteri', vkn: '1234567890', accounts: { gider: '770.01', kdv: '191.01', kdv20: '191.20', kasa: '100.01', kart: '102.01' } };
  const kayitlar = [
    { id: 'a', taxpayerId: 'm1', status: 'onaylandi', note: '=CMD()', fis: normalize({ merchant: 'Şık <Gıda> & Co', date: '2026-12-10', receiptNo: '42', vkn: '1234567890', totalCents: 13000, vatCents: 2010, vatLines: [{ rate: 1, baseCents: 990, vatCents: 10 }, { rate: 20, baseCents: 10000, vatCents: 2000 }], payment: 'nakit' }) },
    { id: 'b', taxpayerId: 'm1', status: 'onaylandi', fis: normalize({ merchant: 'Akaryakıt', date: '2026-12-09', receiptNo: '7', vkn: '10000000146', totalCents: 120000, vatCents: 20000, payment: 'kart' }) },
    { id: 'c', taxpayerId: 'm1', status: 'kontrol', fis: normalize({ merchant: 'X', date: '2026-12-09', totalCents: 100 }) },
    { id: 'd', taxpayerId: 'm1', status: 'onaylandi', fis: normalize({ merchant: 'Y', date: '2026-12-09', vkn: '1111111111', totalCents: 1000, vatCents: 0 }) },
  ];
  writeFileSync(out('fisler.xlsx'), excelOlustur(kayitlar, [m]));
  const csv = csvOlustur(kayitlar, () => m.name);
  assert.ok(csv.includes(`"'=CMD()"`));
  assert.ok(csv.startsWith('﻿"Mükellef";"Satıcı"'));

  assert.equal(sablonDurumu(ORNEK_SABLON).hazir, false); // doğrulanmamış şablonla aktarım yapılmaz
  assert.throws(() => lucaOlustur(kayitlar, m, ORNEK_SABLON, 5), /doğrulanmadı/);
  const onayli = { ...ORNEK_SABLON, onay: { tarih: '2026-12-11', not: 'test' } };
  const l = lucaOlustur(kayitlar, m, onayli, 5);
  assert.deepEqual(l.dahil, ['b', 'a']);
  assert.deepEqual(l.haric.map(x => x.id).sort(), ['c', 'd']);
  assert.equal(l.satirSayisi, 3 + 5);
  assert.equal(l.sonrakiNo, 7);
  writeFileSync(out('luca.xlsx'), l.dosya);
});
