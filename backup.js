// ALPELLO Mobil — şifreli, parçalı yedek (v2) ve v0.1 yedeklerini içe alma
//
// Dosya biçimi (.alpbak):
//   "ALPELLO-YEDEK-2\n" | u32 başlık uzunluğu | başlık JSON (şifresiz: biçim, tuz, parça no)
//   ardından bloklar: u8 tip | u32 uzunluk | iv(12) + AES-GCM şifreli içerik
//   tip 1 = veri (mükellefler + fişler JSON), tip 2 = fotoğraf (u16 id uzunluğu | id | u8 tür | JPEG)
// Büyük arşivler birden çok parçaya bölünür; her parça tek başına okunabilir.
// Geri yükleme dosyayı parça parça okur, tümünü belleğe almaz.
import { parolaAnahtari, sifrele, coz, rastgele, b64, b64coz } from './crypto.js';

const SIHIR = 'ALPELLO-YEDEK-2\n';
const enc = new TextEncoder();
const dec = new TextDecoder();
const TUR = { full: 0, thumb: 1, crop: 2 };
const TUR_AD = ['full', 'thumb', 'crop'];

const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };

/**
 * @param {{ mukellefler, kayitlar, fotoOku: (id, tur) => Promise<Blob|null> }} veri
 * @param {string} parola
 * @param {{ parcaBoyutu?: number, ilerleme?: (metin) => void, ad?: string }} secenek
 * @returns {Promise<File[]>}
 */
export async function yedekOlustur(veri, parola, secenek = {}) {
  const limit = secenek.parcaBoyutu || 80 * 1024 * 1024;
  const ilerleme = secenek.ilerleme || (() => {});
  const tuz = rastgele(16);
  const anahtar = await parolaAnahtari(parola, tuz);
  const yedekId = b64(rastgele(9)).replace(/[+/=]/g, '');
  const ek = 'alpello-yedek:' + yedekId;
  const dogrulama = await sifrele(anahtar, enc.encode('ALPELLO'), ek);
  const tarih = new Date().toISOString();
  const dosyalar = [];
  let parca = [], boyut = 0, no = 0;

  const parcaAc = () => {
    no++;
    const baslik = enc.encode(JSON.stringify({
      bicim: 'alpello-yedek', v: 2, yedekId, parca: no, olusturma: tarih,
      sifre: { alg: 'AES-GCM-256', kdf: 'PBKDF2-SHA256', tekrar: 600000, tuz: b64(tuz) },
      dogrulama: { iv: b64(dogrulama.iv), ct: b64(dogrulama.ct) },
    }));
    parca = [enc.encode(SIHIR), u32(baslik.length), baslik];
    boyut = parca.reduce((t, x) => t + x.length, 0);
  };
  const parcaKapat = () => {
    if (!parca.length) return;
    dosyalar.push(new File(parca, `${secenek.ad || 'Alpello_yedek'}_${tarih.slice(0, 10)}_parca${no}.alpbak`, { type: 'application/octet-stream' }));
    parca = [];
  };
  const blok = async (tip, ic) => {
    const s = await sifrele(anahtar, ic, ek);
    const govde = new Uint8Array(12 + s.ct.length);
    govde.set(s.iv, 0); govde.set(s.ct, 12);
    if (boyut > 1024 && boyut + govde.length > limit) { parcaKapat(); parcaAc(); }
    parca.push(new Uint8Array([tip]), u32(govde.length), govde);
    boyut += 5 + govde.length;
  };

  parcaAc();
  const fotoIdler = [];
  await blok(1, enc.encode(JSON.stringify({
    mukellefler: veri.mukellefler,
    kayitlar: veri.kayitlar,
    fotoAdedi: veri.kayitlar.filter(k => k.hasPhoto && !k.fotoKaynak).length, // çoklu fotoğraftan ayrılanlar kaynağı paylaşır
  })));
  let i = 0;
  for (const k of veri.kayitlar) {
    if (!k.hasPhoto) continue;
    for (const tur of TUR_AD) {
      const b = await veri.fotoOku(k.id, tur);
      if (!b) continue;
      const id = enc.encode(k.id);
      const jpeg = new Uint8Array(await b.arrayBuffer());
      const ic = new Uint8Array(3 + id.length + jpeg.length);
      new DataView(ic.buffer).setUint16(0, id.length, true);
      ic.set(id, 2); ic[2 + id.length] = TUR[tur]; ic.set(jpeg, 3 + id.length);
      await blok(2, ic);
    }
    fotoIdler.push(k.id);
    if (++i % 10 === 0) ilerleme(`Fotoğraflar: ${i}`);
  }
  parcaKapat();
  return dosyalar;
}

async function oku(dosya, bas, uz) {
  return new Uint8Array(await dosya.slice(bas, bas + uz).arrayBuffer());
}

/**
 * Yedek dosyalarını okur. v2 (.alpbak) ve v0.1 (alpello-v1 JSON) desteklenir.
 * @param {File[]} dosyalar
 * @param {string} parola  v2 için gerekli
 * @param {{ veri: (obj) => Promise<void>, foto: (id, tur, Blob) => Promise<void>, ilerleme? }} geri
 * @returns {Promise<{ surum: 1|2, mukellefAdedi, kayitAdedi, fotoAdedi, beklenenFoto }>}
 */
export async function yedekOku(dosyalar, parola, geri) {
  const ilerleme = geri.ilerleme || (() => {});
  const ozet = { surum: 2, mukellefAdedi: 0, kayitAdedi: 0, fotoAdedi: 0, beklenenFoto: 0 };
  const anahtarlar = new Map();
  let yedekId = null;
  const siralı = [...dosyalar].sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
  for (const dosya of siralı) {
    const bas = dec.decode(await oku(dosya, 0, SIHIR.length));
    if (bas !== SIHIR) {
      const ilk = dec.decode(await oku(dosya, 0, 64)).trimStart();
      if (ilk.startsWith('{')) { ozet.surum = 1; await v1Oku(dosya, geri, ozet); continue; }
      throw new Error(`${dosya.name}: ALPELLO yedeği değil.`);
    }
    let p = SIHIR.length;
    const bl = new DataView((await oku(dosya, p, 4)).buffer).getUint32(0, true); p += 4;
    if (bl > 1e6) throw new Error(`${dosya.name}: bozuk yedek başlığı.`);
    const baslik = JSON.parse(dec.decode(await oku(dosya, p, bl))); p += bl;
    if (baslik.bicim !== 'alpello-yedek' || baslik.v !== 2) throw new Error(`${dosya.name}: desteklenmeyen yedek sürümü.`);
    if (yedekId && baslik.yedekId !== yedekId) throw new Error('Seçilen dosyalar farklı yedeklere ait. Aynı yedeğin parçalarını seçin.');
    yedekId = baslik.yedekId;
    const ek = 'alpello-yedek:' + yedekId;
    let anahtar = anahtarlar.get(baslik.sifre.tuz);
    if (!anahtar) {
      anahtar = await parolaAnahtari(parola, b64coz(baslik.sifre.tuz), baslik.sifre.tekrar);
      try { await coz(anahtar, { iv: b64coz(baslik.dogrulama.iv), ct: b64coz(baslik.dogrulama.ct) }, ek); }
      catch { throw new Error('Yedek parolası yanlış.'); }
      anahtarlar.set(baslik.sifre.tuz, anahtar);
    }
    while (p < dosya.size) {
      const hb = await oku(dosya, p, 5);
      if (hb.length < 5) throw new Error(`${dosya.name}: dosya eksik (yarım kopyalanmış olabilir).`);
      const tip = hb[0], uz = new DataView(hb.buffer).getUint32(1, true); p += 5;
      const govde = await oku(dosya, p, uz); p += uz;
      if (govde.length < uz) throw new Error(`${dosya.name}: dosya eksik (yarım kopyalanmış olabilir).`);
      const ic = await coz(anahtar, { iv: govde.subarray(0, 12), ct: govde.subarray(12) }, ek);
      if (tip === 1) {
        const v = JSON.parse(dec.decode(ic));
        ozet.mukellefAdedi += v.mukellefler.length; ozet.kayitAdedi += v.kayitlar.length; ozet.beklenenFoto += v.fotoAdedi || 0;
        await geri.veri(v);
      } else if (tip === 2) {
        const il = new DataView(ic.buffer, ic.byteOffset).getUint16(0, true);
        const id = dec.decode(ic.subarray(2, 2 + il));
        const tur = TUR_AD[ic[2 + il]];
        await geri.foto(id, tur, new Blob([ic.slice(3 + il)], { type: 'image/jpeg' }));
        if (tur === 'full') { ozet.fotoAdedi++; if (ozet.fotoAdedi % 10 === 0) ilerleme(`Fotoğraflar: ${ozet.fotoAdedi}`); }
      }
    }
  }
  return ozet;
}

/** v0.1 "alpello-v1" JSON yedeği (doğrulama kuralları v0.1 ile aynı) */
async function v1Oku(dosya, geri, ozet) {
  if (dosya.size > 300 * 1024 * 1024) throw new Error('v0.1 yedeği çok büyük.');
  const data = JSON.parse(await dosya.text());
  if (data.format !== 'alpello-v1' || !Array.isArray(data.receipts)) throw new Error('Geçersiz v0.1 yedeği.');
  const fisler = [];
  for (const r of data.receipts) {
    if (!r || typeof r.id !== 'string' || typeof r.taxpayer !== 'string' || !Number.isSafeInteger(r.totalCents)) throw new Error('Yedekte geçersiz fiş var.');
    let foto = null;
    if (r.photo) {
      if (typeof r.photo !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.photo)) throw new Error('Yedekte geçersiz görsel var.');
      foto = new Blob([b64coz(r.photo.split(',')[1])], { type: 'image/jpeg' });
    }
    fisler.push({ ...r, photo: foto });
  }
  ozet.kayitAdedi += fisler.length;
  await geri.v1(fisler);
}
