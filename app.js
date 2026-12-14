// ALPELLO Mobil v0.9.0 — uygulama akışı
import {yerel, tablo, hazirla, anahtarAta, alanlar, sutunOner} from './import.js';
import * as store from './store.js';
import {ciftOku,guvenilir,turBul} from './vision.js';
import { ocr, griJpeg, griGoruntu } from './ocr.js';
import {
  metindenAyristir, normalize, dogrula, hataVar, mukerrerBul, kurus, tl, tarihTR, matrah,
  vergiNoGecerli, KDV_ORANLARI, tekOranBul, okumaEksikleri, okumaBirlestir, gerekceyleOnaylanabilir, kdvDurumu, konaklamaOrani,
  fisMi, otomatikOnay, kdvHesabiDogrula,
} from './parser.js';
import { parolaZayif } from './crypto.js';
import { yedekOlustur, yedekOku } from './backup.js';
import { csvOlustur, excelOlustur, lucaOlustur, lucaHazirla, sablonDurumu, sablonImzasi, hesapAdlariOku, hesapAdlariYaz, ORNEK_SABLON, LUCA_EKRAN_SABLONU, LUCA_SECENEK_VARSAYILAN, LUCA_ALANLARI, alanOner, dosyaAdi } from './export.js';
import { xlsxBasliklar } from './xlsx.js';

import { PdfYazici, parcala } from './archive.js';
const SURUM = '0.9.0';
const SAYFA = 60;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TL = k => (k === null || k === undefined ? '–' : tl(k) + ' TL');
const DURUM = { bekliyor: 'Sırada', okunuyor: 'Okunuyor', kontrol: 'Kontrol', onaylandi: 'Onaylı', okunamadi: 'Okunamadı' };

const D = {
  kayitlar: [], mukellefler: [], ayar: {},
  filtre: { durum: '', ara: '', bas: '', bit: '' }, gosterilen: SAYFA,
  detayId: null, detayListe: [], mukellefId: null, lucaTaslak: null,
  kuyrukCalisiyor: false, kuyrukDurdu: false, ocrMetin: '', ocrOran: 0,
  gizlendi: 0, v01Var: false,
};
const kucukURL = new Map();
let yetkiBekliyor=false;
let uzakHazir=false;
const uzak=()=>document.querySelector('meta[name="alpello-server"]')?.content==='remote';

// ------------------------------------------------------------------ yardımcılar
let bildirimZaman;
function bildir(m, sure = 2800) {
  const el = $('#bildirim'); el.textContent = m; el.classList.add('goster');
  clearTimeout(bildirimZaman); bildirimZaman = setTimeout(() => el.classList.remove('goster'), sure);
}

/** Uygulama içi diyalog. alanlar: [{ad, etiket, tip}] → değerler nesnesi ya da null */
function sor({ baslik = '', mesaj = '', alanlar = [], evet = 'Tamam', hayir = 'Vazgeç', dogrula: kontrol } = {}) {
  return new Promise(res => {
    $('#dialogBaslik').textContent = baslik;
    $('#dialogMesaj').textContent = mesaj;
    $('#dialogHata').textContent = '';
    $('#dialogAlanlar').innerHTML = alanlar.map(a =>
      `<label>${esc(a.etiket)}<input name="${a.ad}" type="${a.tip || 'text'}" ${a.tip === 'password' ? 'autocomplete="new-password"' : ''}></label>`).join('');
    $('#dialogEvet').textContent = evet;
    $('#dialogHayir').textContent = hayir;
    $('#dialogHayir').hidden = hayir === null;
    $('#dialog').hidden = false;
    setTimeout(() => $('#dialogAlanlar input')?.focus(), 50);
    const bitir = v => { $('#dialog').hidden = true; $('#dialogFormu').onsubmit = null; $('#dialogHayir').onclick = null; res(v); };
    $('#dialogHayir').onclick = () => bitir(null);
    $('#dialogFormu').onsubmit = e => {
      e.preventDefault();
      const v = Object.fromEntries(alanlar.map(a => [a.ad, $('#dialogFormu').elements[a.ad].value]));
      const h = kontrol ? kontrol(v) : '';
      if (h) { $('#dialogHata').textContent = h; return; }
      bitir(v);
    };
  });
}
const onayla = (mesaj, evet = 'Tamam', baslik = '') => sor({ baslik, mesaj, evet }).then(v => v !== null);

async function ayarYaz(degisen) {
  D.ayar = { ...D.ayar, ...degisen };
  await store.metaYaz('ayarlar', D.ayar);
}

const mukellef = id => D.mukellefler.find(m => m.id === id);
const mukellefAdi = id => mukellef(id)?.name || '(mükellef yok)';
const nsade = s => String(s || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();

function motorAdi(r) {
  if (!r.hasPhoto) return r.fileName?'Tablo':'Elle';
  if (r.status==='bekliyor') return 'Sırada';
  return (r.motor==='ai'?'Görsel yapay zekâ':'OCR')+(r.belgeTuru?' · '+r.belgeTuru:'');
}

function kayitUyarilari(r) {
  const u = [];
  if (r.belgeTuru==='pos') u.push({alan:'vatCents',seviye:'hata',mesaj:'POS slipi yalnız ödeme bilgisi içerir. Mali belgeyi yükleyin.'});
  if (!r.taxpayerId || !mukellef(r.taxpayerId)) u.push({ alan: 'taxpayerId', seviye: 'hata', mesaj: 'Mükellef seçilmedi.' });
  for (const m of mukerrerBul(r, D.kayitlar)) u.push({ alan: 'receiptNo', seviye: m.seviye, mesaj: m.mesaj });
  return u.concat(dogrula(r.fis));
}

// ------------------------------------------------------------------ görsel hazırlama
async function gorselHazirla(dosya) {
  const url = URL.createObjectURL(dosya);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = () => rej(new Error(/\.hei[cf]$/i.test(dosya.name || '') || /hei[cf]/i.test(dosya.type)
        ? 'HEIC fotoğraf açılamadı. iPhone Ayarlar → Kamera → Biçimler → "En Uyumlu" seçeneğini kullanın ya da fotoğrafı galeriden seçin.'
        : 'Fotoğraf açılamadı.'));
      img.src = url;
    });
    const ciz = (enfazla, kalite) => {
      const o = Math.min(1, enfazla / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * o));
      c.height = Math.max(1, Math.round(img.naturalHeight * o));
      const x = c.getContext('2d');
      if (!x) throw new Error('Görsel işlenemedi (bellek yetersiz olabilir).');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      return new Promise((res, rej) => c.toBlob(b => {
        c.width = c.height = 0; // iOS'ta canvas belleğini hemen bırak
        b ? res(b) : rej(new Error('JPEG dönüştürme başarısız.'));
      }, 'image/jpeg', kalite));
    };
    return { full: await ciz(2400, 0.85), thumb: await ciz(200, 0.7) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function ozet(dosya) {
  const h = await crypto.subtle.digest('SHA-256', await dosya.arrayBuffer());
  return [...new Uint8Array(h)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

const yeniId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// ------------------------------------------------------------------ yükleme ve v0.1 göçü
async function yukle() {
  [D.kayitlar, D.mukellefler] = await Promise.all([store.hepsi('kayitlar'), store.hepsi('mukellefler')]);
  // Kurallar sıkılaştıysa eski onayları kontrole al (gerekçeyle onaylananlar ve gerekçeyle aşılabilen hatalar hariç)
  for (const r of D.kayitlar.filter(x => x.status === 'onaylandi')) {
    const u = dogrula(r.fis);
    if (!hataVar(u) || (r.onayNotu && gerekceyleOnaylanabilir(u))) continue;
    r.status = 'kontrol'; delete r.approvedAt; delete r.onayKaynak;
    r.ocrNot = 'Onay kaldırıldı: güncel kontrollerde hata bulundu.';
    await kayitYaz(r);
  }
  D.mukellefler.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

/** Fotoğraf: çoklu fotoğraftan ayrılan kayıtlar orijinali kopyalamaz, kaynak kayda başvurur (depolama ve yedek şişmez) */
const fotoGetir = (r, tur) => store.fotoOku(tur === 'full' ? (r.fotoKaynak || r.id) : r.id, tur);

/** Kaydı siler; orijinal fotoğrafı başka kayıtlar kullanıyorsa fotoğraf önce onlardan birine taşınır */
async function kayitSilFotoKoru(id) {
  const bagli = D.kayitlar.filter(x => x.fotoKaynak === id);
  if (bagli.length) {
    const b = await store.fotoOku(id, 'full');
    const [ilk, ...diger] = bagli;
    if (b) await store.fotoParcaYaz(ilk.id, 'full', b);
    delete ilk.fotoKaynak; await kayitYaz(ilk);
    for (const d of diger) { d.fotoKaynak = ilk.id; await kayitYaz(d); }
  }
  await store.kayitSil(id);
  D.kayitlar = D.kayitlar.filter(r => r.id !== id);
}

async function kayitYaz(r, foto) {
  r.updated = Date.now();
  await store.kayitVeFotoYaz(r, foto);
  const i = D.kayitlar.findIndex(x => x.id === r.id);
  if (i > -1) D.kayitlar[i] = r; else D.kayitlar.push(r);
}

async function mukellefBulVeyaOlustur(ad) {
  const anahtar = nsade(ad) || '(adsız)';
  let m = D.mukellefler.find(x => nsade(x.name) === anahtar);
  if (!m) {
    m = { id: yeniId(), name: String(ad || '(adsız)').trim().slice(0, 150), vkn: '', accounts: {}, note: '', created: new Date().toISOString(), updated: Date.now() };
    await store.yaz('mukellefler', m);
    D.mukellefler.push(m);
  }
  return m;
}

/** v0.1 kayıtlarını yeni yapıya dönüştürür (fotoğraflar dahil) */
async function v1KayitlariAl(eski, kaynak) {
  let n = 0, hatali = 0;
  for (const o of eski) {
    if (D.kayitlar.some(r => r.id === o.id)) continue;
    const m = await mukellefBulVeyaOlustur(o.taxpayer);
    const fis = normalize({ merchant: o.merchant, date: o.date, receiptNo: o.receiptNo, vkn: o.vkn, totalCents: o.totalCents, vatCents: o.vatCents ?? null });
    const r = {
      id: o.id, taxpayerId: m.id, status: 'onaylandi', fis, raw: o.raw || '', note: o.note || '',
      created: o.created || new Date().toISOString(), source: kaynak, hasPhoto: !!o.photo,
    };
    if (hataVar(kayitUyarilari(r))) { r.status = 'kontrol'; r.ocrNot = 'v0.1\'den aktarıldı; yeni kontrollerde hata bulundu.'; hatali++; }
    let foto = null;
    if (o.photo instanceof Blob) {
      try { foto = { full: o.photo, thumb: (await gorselHazirla(o.photo)).thumb }; } catch { foto = { full: o.photo, thumb: null }; }
    }
    await kayitYaz(r, foto);
    n++;
  }
  D.mukellefler.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return { n, hatali };
}

async function v01Goc() {
  const eski = await store.v01Oku();
  D.v01Var = eski.length > 0;
  if (!eski.length || D.ayar.v01Goc) return;
  const { n, hatali } = await v1KayitlariAl(eski, 'v0.1');
  await ayarYaz({ v01Goc: { tarih: new Date().toISOString(), adet: n, hatali } });
  if (!D.ayar.aktifMukellef && D.mukellefler.length === 1) await ayarYaz({ aktifMukellef: D.mukellefler[0].id });
}

// ------------------------------------------------------------------ kilit
let gizlenmeZamani = 0;
function kilitEkrani(goster) {
  $('#kilit').hidden = !goster;
  if (goster) { $('#kilitParola').value = ''; $('#kilitHata').textContent = ''; setTimeout(() => $('#kilitParola').focus(), 50); }
}
async function kilitle() {
  kameraKapat(); a4Dosya = null; D.partiPdf = null; $('#a4Paylas').hidden = true;
  anahtarAta(''); uzakHazir=false; $('#anahtar').value='';
  if (!$('#esleme').hidden) $('#eslemeIptal').click();
  if (!$('#dialog').hidden) $('#dialogHayir').click();
  store.kilitle();
  ocr.kapat();
  D.kayitlar = []; D.mukellefler = [];
  for (const u of kucukURL.values()) URL.revokeObjectURL(u);
  kucukURL.clear();
  $$('.sayfa').forEach(s => { s.hidden = true; });
  kilitEkrani(true);
}

// ------------------------------------------------------------------ alma ve okuma kuyruğu
let almaZinciri = Promise.resolve();
function dosyalariAl(dosyalar, partiId = yeniId()) {
 const mk = D.ayar.aktifMukellef;
 const okuyucu=$('#motor').value;
 const task = almaZinciri.then(()=>dosyalariKaydet(dosyalar,mk,partiId,okuyucu));
 almaZinciri=task.catch(e=>bildir(e.message,5000)); return task;
}
async function dosyalariKaydet(dosyalar,mk,partiId,okuyucu) {
  if (!mk || !mukellef(mk)) {
    bildir('Önce üstten bir mükellef seçin ya da ekleyin.', 3500);
    if (!D.mukellefler.length) ekran('mukellef');
    return;
  }
  const liste = [...dosyalar];
  let eklenen = 0, atlanan = 0;
  const hatalar = [];
  for (let i = 0; i < liste.length; i++) {
    const d = liste[i];
    $('#ocrDurum').textContent = `Fotoğraflar kaydediliyor: ${i + 1}/${liste.length}`;
    try {
      const h = await ozet(d);
      const ayni = D.kayitlar.find(r => r.fileHash === h);
      if (ayni) { atlanan++; continue; }
      const foto = await gorselHazirla(d);
      if (store.kilitli() || !mukellef(mk)) throw Error('Oturum değişti.');
      const r = {
        id: yeniId(), taxpayerId: mk, status: 'bekliyor', fis: normalize({}), raw: '', note: '',
        created: new Date().toISOString(), source: 'ocr', hasPhoto: true, fileHash: h, fileName: d.name || '', partiId, okuyucu,
      };
      await kayitYaz(r, foto);
      eklenen++;
      kuyrukCiz(); // bütün fotoğraflar kaydedilmeden OCR/PDF başlatılmaz
    } catch (e) {
      hatalar.push(`${d.name || 'Fotoğraf'}: ${e.message}`);
    }
  }
  let m = `${eklenen} fiş okuma sırasına alındı.`;
  if (atlanan) m += ` ${atlanan} fotoğraf daha önce yüklendiği için atlandı.`;
  if (hatalar.length) await sor({ baslik: 'Bazı fotoğraflar eklenemedi', mesaj: hatalar.join('\n'), hayir: null });
  bildir(m, 4000);
  kuyrukCiz(); listeCiz();
  kuyrukCalistir();
  return eklenen;
}

async function kuyrukCalistir() {
  if (D.kuyrukCalisiyor || D.kuyrukDurdu || store.kilitli()) return;
  D.kuyrukCalisiyor = true;
  D.parti ||= new Set();
  try {
    for (;;) {
      if (D.kuyrukDurdu || store.kilitli()) break;
      const r = D.kayitlar.filter(x => x.status === 'bekliyor').sort((a, b) => a.created.localeCompare(b.created))[0];
      if (!r) break;
      if (uzak() && !uzakHazir && r.okuyucu && r.okuyucu!=='ocr') {
        yetkiBekliyor=true;
        $('#yerelBilgi').textContent='Okuma bekliyor. Sunucu oturum anahtarını girip bağlantıyı denetleyin.';
        break;
      }
      await birFisOku(r);
      if (!r.silindi) D.parti.add(r.id);
      listeCiz();
    }
  } catch (e) {
    // Okuma sırasında kilitlenirse kayıt yazılamaz; fiş bir sonraki açılışta sıraya geri alınır.
    if (!store.kilitli()) bildir('Okuma durdu: ' + e.message, 4000);
  } finally {
    D.kuyrukCalisiyor = false;
    D.ocrMetin = '';
    kuyrukCiz();
  }
  // Sıra bittiyse ve otomatik PDF açıksa: bu partide okunan fişlerin A4 PDF'i
  const bekleyen = D.kayitlar.some(x => x.status === 'bekliyor' || x.status === 'okunuyor');
  if (!bekleyen && D.parti?.size && !store.kilitli() && !D.kuyrukDurdu) {
    const ids = [...D.parti]; D.parti = new Set();
    if (D.ayar.otomatikPdf === false) return;
    const l = D.kayitlar.filter(x => ids.includes(x.id) && x.hasPhoto);
    if (l.length) {
      try {
        D.partiPdf = await a4Uret(l, 3, true, m => { D.partiPdfDurum = m; bantlariCiz(); });
        D.partiPdfDurum = '';
        bildir(`${l.length} fişin A4 PDF'i hazır.`, 4000);
      } catch (e) { D.partiPdfDurum = ''; bildir('A4 PDF hazırlanamadı: ' + e.message, 5000); }
      bantlariCiz();
    }
  }
}

/** VKN'si onaylı fişlerden bilinen satıcının doğrulanmış ünvanı (OCR'ın ünvan hatalarını giderir) */
function bilinenUnvan(vkn) {
  if (!vkn || !vergiNoGecerli(vkn)) return '';
  let enYeni = null;
  for (const r of D.kayitlar) {
    if (r.status !== 'onaylandi' || r.fis.vkn !== vkn || !r.fis.merchant || r.onayKaynak === 'otomatik') continue;
    if (!enYeni || (r.updated || 0) > (enYeni.updated || 0)) enYeni = r;
  }
  return enYeni ? enYeni.fis.merchant : '';
}

/**
 * Otomatik onay: yalnızca tüm bağımsız kontroller geçtiyse.
 * VKN kontrol hanesi, tarih, TOPLAM–TOPKDV–oran tutarlılığı, mükerrer yok, uyarı yok, OCR güveni yeterli.
 */
function otomatikOnaylanabilir(r) {
  if (D.ayar.otomatikOnay === false) return false;
  const f = r.fis;
  if (okumaEksikleri(f).length) return false;
  if (!['dagitildi', 'kdvsiz'].includes(kdvDurumu(f))) return false;
  // Sayfa ve tarih güveni, hesapla onarılmış değer ve tüm doğrulama uyarıları (parser.otomatikOnay)
  return otomatikOnay(f, kayitUyarilari(r), { guven: r.ocrGuven, tarihGuven: r.ocrTarihGuven });
}

/**
 * Fotoğrafta birden fazla fiş bulunduysa: bu kayıt ilk fişi alır, diğer her fiş için ayrı kayıt oluşturulup
 * sıraya eklenir (aynı orijinal fotoğraf, kendi kırpma bölgesi). Okuma sırası: yukarıdan aşağı, soldan sağa.
 */
async function cokluFisAyir(r, foto, bolgeler) {
  r.bolge = bolgeler[0];
  r.cokluFoto = { sira: 1, adet: bolgeler.length };
  for (let i = 1; i < bolgeler.length; i++) {
    if (D.kayitlar.some(x=>x.fotoKaynak===r.id && x.cokluFoto?.sira===i+1)) continue;
    const y = {
      ...r, id: yeniId(), status: 'bekliyor', fis: normalize({}), raw: '', ocrNot: '', hasCrop: false,
      bolge: bolgeler[i], cokluFoto: { sira: i + 1, adet: bolgeler.length, kaynak: r.id }, fotoKaynak: r.id,
      fileHash: (r.fileHash || '') + '#' + (i + 1), created: new Date(Date.parse(r.created) + i).toISOString(),
    };
    delete y.approvedAt; delete y.onayKaynak; delete y.ocrGuven; delete y.ocrGecis;
    await kayitYaz(y);
  }
  bildir(`Fotoğrafta ${bolgeler.length} fiş bulundu; her biri ayrı kayıt olarak okunuyor.`, 4000);
}

async function birFisOku(r) {
  r.status = 'okunuyor';
  D.ocrMetin=''; D.ocrOran=0;
  await kayitYaz(r);
  kuyrukCiz();
  try {
    const foto = await fotoGetir(r, 'full');
    if (!foto) throw new Error('Fotoğraf bulunamadı.');
    let aiHata = '';
    delete r.aiKaniti;
    delete r.approvedAt; delete r.onayKaynak;
    r.motor='ocr'; delete r.belgeTuru;
    if (r.okuyucu && r.okuyucu!=='ocr') {
      r.motor='ai'; D.ocrMetin='Fişler ayrılıyor…'; D.ocrOran=0; kuyrukCiz();
      const {gri,w,h}=await griGoruntu(foto);
      const O=globalThis.AlpelloOnisleme;
      const on=O.isle(gri,w,h,{dortgen:r.bolge || null});
      if (!r.bolge && on.tumu.length>1) await cokluFisAyir(r,foto,on.tumu);
      const temiz=await griJpeg(on.g,on.w,on.h,1300,0.9);
      if (on.kirpildi) {
        await store.fotoParcaYaz(r.id,'crop',temiz);
        await store.fotoParcaYaz(r.id,'thumb',await griJpeg(on.g,on.w,on.h,160,0.7));
        r.hasCrop=true;
        if (kucukURL.has(r.id)) { URL.revokeObjectURL(kucukURL.get(r.id)); kucukURL.delete(r.id); }
      }
      // Model bağlamı ve iPhone belleği için uzun fişlerin piksel sayısını sınırla.
      const compact=!!document.querySelector('meta[name="alpello-compact"]');
      const modelJpeg=(g,w,h,alan)=>{
        const hedef=compact?Math.min(alan,150000):alan;
        const en=Math.max(1,Math.min(w,Math.round(Math.sqrt(hedef*w/h)),Math.floor(w*1600/h)));
        return griJpeg(g,w,h,en,0.94);
      };
      const bolge=async()=>{
        if (!r.bolge && !on.dortgen) return modelJpeg(gri,w,h,600000);
        const a=O.duzelt(gri,w,h,r.bolge || on.dortgen,1100);
        return modelJpeg(a.g,a.w,a.h,420000);
      };
      let sonuc;
      try {
        D.ocrMetin='Görsel yapay zekâ okuyor…'; kuyrukCiz();
        sonuc=await ciftOku([bolge,()=>{
          D.ocrMetin='Alanlar ikinci görüntüyle denetleniyor…'; D.ocrOran=0.5; kuyrukCiz();
          return modelJpeg(on.g,on.w,on.h,510000);
        },async()=>{
          D.ocrMetin='Eksik alanlar farklı kontrastla okunuyor…'; D.ocrOran=0.75; kuyrukCiz();
          const alt=O.yerelEsik(on.g,on.w,on.h);
          return modelJpeg(alt,on.w,on.h,380000);
        }]);
      } catch(e) {
        if (r.okuyucu==='ai' || e.status===401) throw e;
        r.motor='ocr'; aiHata='Yapay zekâ okunamadı ('+e.message+'). OCR kullanıldı. ';
      }
      if (sonuc) {
        Object.assign(r,sonuc,{status:'kontrol'});
        if (r.cokluFoto) r.ocrNot='Bölge '+r.cokluFoto.sira+'/'+r.cokluFoto.adet+'. '+r.ocrNot;
        delete r.ocrGuven; delete r.ocrTarihGuven;
        await kayitYaz(r);
        if (D.detayId===r.id) await detayAc(r.id);
        return;
      }
    }

    // 1. geçiş: kırp, perspektifi düzelt, gölgeyi gider, oku (kayıt çoklu fotoğraftan ayrıldıysa kendi bölgesi)
    D.ocrMetin='OCR ile okunuyor…'; kuyrukCiz();
    const ilk = await ocr.oku(foto, 6, r.bolge || null);
    if (!r.bolge && ilk.tumu.length > 1) await cokluFisAyir(r, foto, ilk.tumu);
    let p = metindenAyristir(ilk.metin);
    let f = normalize(p);
    const ilkHesap = normalize(p);
    let hesapDogrulandi = false;
    r.bolgeDogrulandi=false;
    let metin = ilk.metin, gecis = 1;
    const ekOkuma = (sonuc, bagimsiz = false) => {
      for (const m of [...new Set([sonuc.metin, sonuc.hamMetin].filter(x => x?.trim()))]) {
        const aday = metindenAyristir(m);
        const g = normalize(aday);
        if (bagimsiz && r.cokluFoto && sonuc.guven>=70 && ['date','vkn','receiptNo','totalCents','vatCents']
            .every(k=>g[k]!=null && g[k]!=='' && g[k]===ilkHesap[k])) r.bolgeDogrulandi=true;
        if (bagimsiz && sonuc.guven >= 70 && kdvHesabiDogrula(ilkHesap,g)) hesapDogrulandi = true;
        if (metin.includes(m)) continue;
        const onceki=f;
        f = okumaBirlestir(f, g);
        // Bir geçişin iki tutarını birlikte al. Farklı okumaların uyuşmazlığını sakla.
        if (!onceki.kvCents && !g.kvCents && g.totalCents>0 && g.vatCents>0 &&
            g.vatLines.length && !dogrula(g).some(x=>['vatLines','totalCents','vatCents'].includes(x.alan)) &&
            dogrula(onceki).some(x=>['vatLines','totalCents','vatCents'].includes(x.alan))) {
          f.totalCents=g.totalCents; f.vatCents=g.vatCents; f.vatLines=g.vatLines;
        }
        p.notlar = [...new Set([...p.notlar, ...aday.notlar])];
        metin += '\n\n--- ek okuma ---\n' + m;
      }
    };
    if (ilk.hamMetin && ilk.hamMetin !== ilk.metin) ekOkuma({ metin: ilk.hamMetin });
    const eksik = () => (r.cokluFoto && !r.bolgeDogrulandi) || dogrula(f).length || okumaEksikleri(f).length || (f.tutarDuzeltildi && !hesapDogrulandi) || f.kvDuzeltildi || f.okumaCakismasi;
    if (eksik()) {
      try {
        const ikinci = await ocr.ikinci(4);
        ekOkuma(ikinci, true);
        gecis = 2;
      } catch (e) {
        if (!metin.trim()) throw e;
        p.notlar.push(`İlk okumadaki alanlar korundu. İkinci okuma tamamlanamadı: ${e.message}`);
      }
    }
    if (eksik()) {
      try { ekOkuma(await ocr.ikinci(11, true), true); gecis = 3; }
      catch (e) { p.notlar.push('Üçüncü okuma tamamlanamadı: ' + e.message); }
    }
    ocr.birak();
    // Çoklu fotoğraftan ayrılan bölge mali fiş değilse (kredi kartı slipi, kesik/yazısız parça) kayıt oluşturmaz
    if (r.cokluFoto && turBul(metin)!=='pos') {
      const fm = fisMi(metin, f);
      if (!fm.fis) {
        // OCR belirsizken mali belgeyi silme; kullanıcı orijinal bölgeyi inceleyebilsin.
        r.status = 'okunamadi'; r.ocrNot = 'Bölge doğrulanamadı: ' + fm.neden;
        await kayitYaz(r);
        if (D.detayId === r.id) detayDoldur(r);
        return;
      }
    }
    if (!metin.trim()) throw new Error('Fotoğrafta yazı bulunamadı. Daha net bir fotoğraf çekin ya da elle girin.');
    const notlar = [...p.notlar];
    if (r.raw && r.fis && okumaEksikleri(f).length) {
      f = okumaBirlestir(f, normalize(r.fis));
      notlar.push('Önceki kayıt ile eksik alanlar karşılaştırıldı.');
    }
    if (hesapDogrulandi && !f.okumaCakismasi && kdvHesabiDogrula(ilkHesap,f)) {
      f.kdvHesapDogrulandi = true;
      notlar.push('KDV hesabı iki bağımsız görüntü geçişinde doğrulandı.');
    } else delete f.kdvHesapDogrulandi;
    if (f.okumaCakismasi) notlar.push('Okuma sonuçları çelişiyor; otomatik onay kapatıldı.');
    const bilinen = bilinenUnvan(f.vkn);
    if (bilinen && bilinen !== f.merchant) { f.merchant = bilinen; notlar.push('Satıcı ünvanı, bu VKN\'nin daha önce onaylanmış ünvanından alındı.'); }
    r.belgeTuru=turBul(metin);
    if (r.belgeTuru==='pos') {
      f.vatLines=[]; f.vatCents=null; f.receiptNo=''; f.bilgiFisi=true;
      notlar.push('Banka slipi. Mali fişle eşleştirin.');
    }
    r.fis = f;
    r.raw = metin;
    r.ocrGuven = ilk.guven;
    r.ocrTarihGuven = ilk.tarihGuven;
    r.ocrGecis = gecis;
    if (r.cokluFoto) notlar.unshift(`Fotoğraftaki ${r.cokluFoto.adet} fişten ${r.cokluFoto.sira}. fiş.`);
    r.ocrNot = aiHata + notlar.join(' ');
    // Kırpılmış ve düzeltilmiş fiş görüntüsü (A4 arşivi ve görüntüleme için; orijinal fotoğraf korunur)
    if (ilk.kirpildi && ilk.kirpik?.g) {
      try {
        await store.fotoParcaYaz(r.id, 'crop', await griJpeg(ilk.kirpik.g, ilk.kirpik.w, ilk.kirpik.h));
        await store.fotoParcaYaz(r.id, 'thumb', await griJpeg(ilk.kirpik.g, ilk.kirpik.w, ilk.kirpik.h, 160, 0.7));
        r.hasCrop = true;
        if (kucukURL.has(r.id)) { URL.revokeObjectURL(kucukURL.get(r.id)); kucukURL.delete(r.id); }
      } catch { /* kırpık görsel isteğe bağlı */ }
    }
    if (r.cokluFoto && !r.bolgeDogrulandi) r.ocrNot+=' Çoklu fotoğrafta alanlar ikinci okumada doğrulanamadı.';
    if (otomatikOnaylanabilir(r) && guvenilir(r,kayitUyarilari(r))) {
      r.status = 'onaylandi'; r.onayKaynak = 'otomatik'; r.approvedAt = new Date().toISOString();
    } else {
      r.status = 'kontrol'; delete r.approvedAt; delete r.onayKaynak;
      // Uyarı yoksa kullanıcı neden kontrole düştüğünü görebilsin
      if (!kayitUyarilari(r).length && D.ayar.otomatikOnay !== false) {
        const neden = (r.ocrTarihGuven ?? 0) < 85 ? 'tarih net okunamadı' : (r.ocrGuven ?? 0) < 70 ? 'fotoğraf net değil'
          : f.tutarDuzeltildi || f.kvDuzeltildi ? 'bir tutar hesapla düzeltildi' : 'otomatik onay koşulları sağlanmadı';
        r.ocrNot = (r.ocrNot ? r.ocrNot + ' ' : '') + `Otomatik onaylanmadı: ${neden}. Fişle karşılaştırıp onaylayın.`;
      }
    }
  } catch (e) {
    r.status = 'okunamadi';
    r.ocrNot = e.message;
    if (uzak() && r.motor==='ai' && e.status===401) {
      uzakHazir=false; yetkiBekliyor=true; r.status='bekliyor';
    }
  }
  await kayitYaz(r);
  if (D.detayId === r.id) await detayAc(r.id);
}

function kuyrukCiz() {
  const aktif = D.kayitlar.filter(r => r.status === 'bekliyor' || r.status === 'okunuyor').sort((a, b) => a.created.localeCompare(b.created));
  const son = D.kayitlar.filter(r => r.source === 'ocr' && r.status !== 'bekliyor' && r.status !== 'okunuyor' && Date.now() - r.updated < 15 * 60000)
    .sort((a, b) => b.updated - a.updated).slice(0, 8);
  $('#kuyruk').innerHTML = [...aktif, ...son].map(r => `<li><button data-id="${r.id}">
    <span>${esc(r.fis.merchant || r.fileName || 'Fiş')}${r.status === 'okunamadi' ? `<br><small class="kucuk">${esc(r.ocrNot)}</small>` : ''}</span>
    <span class="rozet-d d-${r.status}">${DURUM[r.status]}</span></button></li>`).join('');
  $('#rozet').hidden = !aktif.length;
  $('#rozet').textContent = aktif.length;
  $('#btnKuyrukDurdur').textContent = D.kuyrukDurdu ? 'Sürdür' : 'Duraklat';
  const okunan = aktif.find(r => r.status === 'okunuyor');
  $('#ocrIlerleme').hidden = !okunan;
  $('#ocrIlerleme').value = D.ocrOran || 0;
  $('#ocrDurum').textContent = yetkiBekliyor && aktif.length ? 'Güvenli bağlantı için anahtar bekleniyor.' : D.kuyrukDurdu ? `Okuma duraklatıldı. Sırada ${aktif.length} fiş var.`
    : okunan ? `${D.ocrMetin || 'Fiş okunuyor…'} (sırada ${aktif.length - 1} fiş daha)`
      : aktif.length ? `Sırada ${aktif.length} fiş var.` : 'Bekleyen fiş yok.';
}

function sonPartiKayitlari() {
  const mk = D.ayar.aktifMukellef;
  const kayitlar = D.kayitlar.filter(r => r.partiId && (!mk || r.taxpayerId === mk));
  const son = kayitlar.reduce((a, r) => !a || r.created >= a.created ? r : a, null);
  return son ? kayitlar.filter(r => r.partiId === son.partiId).sort((a, b) => a.created.localeCompare(b.created)) : [];
}

function seriListeCiz() {
  const kayitlar = sonPartiKayitlari();
  const el = $('#seriSonuc');
  el.hidden = !kayitlar.length;
  $('#btnSonSeri').hidden = !kayitlar.length;
  if (!kayitlar.length) return;
  const bekleyen = kayitlar.filter(r => ['okunuyor', 'bekliyor'].includes(r.status)).length;
  const hazir = kayitlar.filter(r => r.status === 'onaylandi').length;
  const istisna = kayitlar.length - bekleyen - hazir;
  $('#seriOzet').textContent = `${kayitlar.length} belge · ${hazir} hazır${bekleyen ? ` · ${bekleyen} okunuyor` : ''}${istisna ? ` · ${istisna} kontrol gerekiyor` : ''}`;
  $('#btnSeriAktar').disabled = bekleyen > 0;
  $('#btnSeriTekrar').disabled = bekleyen > 0 || !kayitlar.some(r => r.hasPhoto && ['kontrol', 'okunamadi'].includes(r.status));
  $('#btnSeriTopluOnay').hidden = bekleyen > 0 || !kayitlar.some(topluUygun);
  const t = f => f == null ? '–' : tl(f);
  const tablo = $('#seriTablo');
  tablo.innerHTML = kayitlar.map(r => {
    const f = r.fis;
    return `<tr><th scope="row"><button type="button" class="btn" data-seri-id="${esc(r.id)}">${esc(f.merchant || r.fileName || 'Fiş')}</button><small>${esc(motorAdi(r))} · ${esc(f.receiptNo || '–')} · ${tarihTR(f.date) || '–'}</small></th>
      <td>${t(matrah(f))}</td><td>${t(f.vatCents)}${f.vatLines.length ? `<small>${f.vatLines.map(x => '%' + esc(x.rate)).join(' / ')}</small>` : ''}</td>
      <td>${t(f.totalCents)}</td><td>${r.status === 'onaylandi' ? (r.onayKaynak === 'otomatik' ? 'Otomatik hazır' : 'Hazır') : DURUM[r.status]}${r.status === 'kontrol' || r.status === 'okunamadi' ? `<small>${esc(kayitUyarilari(r)[0]?.mesaj || r.ocrNot || 'Okuma güveni yetersiz.')}</small>` : ''}</td></tr>`;
  }).join('');
}

function topluUygun(r) {
  return r.status==='kontrol' && guvenilir(r,kayitUyarilari(r));
}

async function uyarisizlariOnayla(kayitlar) {
  const mesgul=()=>D.kuyrukCalisiyor || $('#tablo').disabled ||
    D.kayitlar.some(r=>['bekliyor','okunuyor'].includes(r.status));
  if (mesgul()) return bildir('Önce yükleme ve okuma sırasının bitmesini bekleyin.');
  const uygun=kayitlar.filter(topluUygun);
  if (!uygun.length) return bildir('Doğrulama koşullarını sağlayan belge yok.');
  if (!await onayla(uygun.length+' doğrulanmış belge onaylansın mı?')) return;
  let adet=0;
  for (const r of uygun) {
    if (mesgul() || store.kilitli()) break;
    if (!D.kayitlar.includes(r) || !topluUygun(r)) continue;
    await kayitYaz({...r,status:'onaylandi',onayKaynak:'toplu',approvedAt:new Date().toISOString()});
    adet++;
  }
  listeCiz(); bildir(adet+' belge onaylandı.');
}

ocr.dinleyici = (metin, oran) => { D.ocrMetin = metin; D.ocrOran = oran; kuyrukCiz(); };

// ------------------------------------------------------------------ fiş listesi
function filtrelenmis() {
  const { durum, ara, bas, bit } = D.filtre;
  const mk = D.ayar.aktifMukellef;
  const q = nsade(ara);
  return D.kayitlar.filter(r => {
    if (mk && r.taxpayerId !== mk) return false;
    if (durum === 'sirada') { if (r.status !== 'bekliyor' && r.status !== 'okunuyor') return false; }
    else if (durum === 'otomatik') { if (r.status !== 'onaylandi' || r.onayKaynak !== 'otomatik') return false; }
    else if (durum && r.status !== durum) return false;
    if (bas && (!r.fis.date || r.fis.date < bas)) return false;
    if (bit && (!r.fis.date || r.fis.date > bit)) return false;
    if (q && !nsade(`${r.fis.merchant} ${r.fis.vkn} ${r.fis.receiptNo} ${r.note} ${mukellefAdi(r.taxpayerId)}`).includes(q)) return false;
    return true;
  }).sort((a, b) => (b.fis.date || '9999').localeCompare(a.fis.date || '9999') || b.created.localeCompare(a.created));
}

const gorunur = new IntersectionObserver(girisler => {
  for (const g of girisler) {
    if (!g.isIntersecting) continue;
    gorunur.unobserve(g.target);
    kucukYukle(g.target);
  }
}, { rootMargin: '300px' });

async function kucukYukle(el) {
  const id = el.dataset.k;
  try {
    let u = kucukURL.get(id);
    if (!u) {
      const b = (await store.fotoOku(id, 'thumb')) || null;
      if (!b) return;
      u = URL.createObjectURL(b);
      kucukURL.set(id, u);
    }
    if (el.isConnected) el.src = u;
  } catch { /* kilitli */ }
}

function listeCiz() {
  seriListeCiz();
  const l = filtrelenmis();
  $('#btnTopluOnay').hidden=!l.some(topluUygun);
  D.detayListe = l.map(r => r.id);
  const t = l.reduce((a, r) => a + (r.fis.totalCents || 0), 0), k = l.reduce((a, r) => a + (r.fis.vatCents || 0), 0);
  $('#ozet').innerHTML = `<div><small>Fiş</small><b>${l.length}</b></div><div><small>KDV</small><b>${tl(k)}</b></div><div><small>Toplam</small><b>${tl(t)}</b></div>`;
  const g = l.slice(0, D.gosterilen);
  $('#fisListesi').innerHTML = g.map(r => {
    const hs = r.status === 'kontrol' || r.status === 'okunamadi' ? kayitUyarilari(r).filter(x => x.seviye === 'hata').length : 0;
    return `<li><button class="fis" data-id="${r.id}">
      ${r.hasPhoto ? `<img class="kucuk-gorsel" data-k="${r.id}" alt="">` : '<span class="kucuk-gorsel">✍️</span>'}
      <span class="bilgi"><span class="ad">${esc(r.fis.merchant || (r.status === 'okunamadi' ? 'Okunamadı' : r.status === 'kontrol' ? 'Satıcı yok' : 'Okunuyor…'))}</span>
      <span class="alt">${esc(motorAdi(r))} · ${r.fis.date ? tarihTR(r.fis.date) : 'Tarih yok'}${r.fis.receiptNo ? ' · No ' + esc(r.fis.receiptNo) : ''}${D.ayar.aktifMukellef ? '' : ' · ' + esc(mukellefAdi(r.taxpayerId))}</span>
      <span class="rozet-d d-${r.status}">${DURUM[r.status]}${r.onayKaynak === 'otomatik' ? ' · otomatik' : r.onayKaynak === 'gerekce' ? ' · gerekçeli' : ''}${hs ? ` · ${hs} hata` : ''}</span></span>
      <span class="tutar"><b>${TL(r.fis.totalCents)}</b><br><small class="kucuk">KDV ${r.fis.vatCents === null ? '–' : tl(r.fis.vatCents)}</small></span>
    </button></li>`;
  }).join('');
  $$('#fisListesi img[data-k]').forEach(el => gorunur.observe(el));
  $('#btnDahaFazla').hidden = l.length <= D.gosterilen;
  $('#bosListe').hidden = l.length > 0;
  $('#bosListe').textContent = D.kayitlar.length ? 'Filtreye uyan fiş yok.' : 'Henüz fiş yok. "Ekle" sekmesinden fiş çekin ya da galeriden toplu seçin.';
}

// ------------------------------------------------------------------ detay / düzeltme
let detayURL = null;
async function detayAc(id) {
  const r = D.kayitlar.find(x => x.id === id);
  if (!r) return;
  D.detayId = id;
  if (D.gorselId!==id) D.orijinalGoster=true;
  D.gorselId=id;
  $('#detay').classList.toggle('karsilastir',!!r.hasPhoto);
  $('#belgeResim').hidden=!r.hasPhoto;
  $('#detay').hidden = false;
  $('#gorselKutu').classList.remove('buyuk');
  if (detayURL) { URL.revokeObjectURL(detayURL); detayURL = null; }
  $('#detayGorsel').removeAttribute('src');
  $('#gorselKutu').hidden = $('#gorselIpucu').hidden = !r.hasPhoto;
  detayDoldur(r);
  $('#detay .sayfa-icerik').scrollTop = 0;
  if (r.hasPhoto) {
    try {
      const b = (r.hasCrop && !D.orijinalGoster ? await store.fotoOku(id, 'crop') : null) || await fotoGetir(r, 'full');
      if (D.detayId !== id) return;
      if (b) { detayURL = URL.createObjectURL(b); $('#detayGorsel').src = detayURL; }
      else bildir('Fişin kayıtlı fotoğrafı bulunamadı.');
      $('#btnOrijinal').hidden = !r.hasCrop;
      $('#btnOrijinal').textContent = D.orijinalGoster ? 'Düzeltilmiş görüntüyü göster' : 'Orijinal fotoğrafı göster';
    } catch (e) { bildir(e.message); }
  }
}
function detayKapat() {
  $('#detay').hidden = true;
  D.detayId = null;
  if (detayURL) { URL.revokeObjectURL(detayURL); detayURL = null; }
  listeCiz();
}

function secenekler(sel, secili, bos) {
  sel.innerHTML = (bos ? `<option value="">${esc(bos)}</option>` : '') + D.mukellefler.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  sel.value = secili || '';
}
const kdvHtml = (x = { rate: 20, baseCents: null, vatCents: null }) => `<div class="kdv">
  <label>Oran<select data-k="rate">${KDV_ORANLARI.map(o => `<option value="${o}" ${o === x.rate ? 'selected' : ''}>%${o}</option>`).join('')}</select></label>
  <label>Matrah<input data-k="base" inputmode="decimal" value="${x.baseCents === null ? '' : tl(x.baseCents)}"></label>
  <label>KDV<input data-k="vat" inputmode="decimal" value="${x.vatCents === null ? '' : tl(x.vatCents)}"></label>
  <button type="button" class="kdv-sil" aria-label="Satırı sil">×</button></div>`;

function detayDoldur(r) {
  const f = r.fis, F = $('#fisFormu');
  $('#detayBaslik').textContent = DURUM[r.status] + (r.onayKaynak === 'otomatik' ? ' (otomatik)' : r.onayKaynak === 'gerekce' ? ' (gerekçeli)' : '') + (r.source === 'manuel' ? (r.fileName ? ' · tablo' : ' · elle') : r.motor==='ai' ? ' · Yapay zekâ' : r.ocrGuven !== undefined ? ` · OCR %${r.ocrGuven}` : '');
  secenekler(F.taxpayerId, r.taxpayerId, 'Seçiniz');
  F.merchant.value = f.merchant; F.date.value = f.date || ''; F.receiptNo.value = f.receiptNo; F.vkn.value = f.vkn;
  F.total.value = f.totalCents === null ? '' : tl(f.totalCents);
  F.vat.value = f.vatCents === null ? '' : tl(f.vatCents);
  F.kv.value = f.kvCents ? tl(f.kvCents) : '';
  F.payment.value = f.payment; F.expenseAccount.value = r.expenseAccount || ''; F.note.value = r.note || ''; F.raw.value = r.raw || '';
  F.expenseAccount.placeholder = mukellef(r.taxpayerId)?.accounts?.gider || 'Mükellef varsayılanı';
  $('#kdvSatirlari').innerHTML = f.vatLines.map(kdvHtml).join('');
  const isleniyor = r.status === 'bekliyor' || r.status === 'okunuyor';
  $('#btnYenidenOku').disabled = isleniyor || !r.hasPhoto;
  $('#btnKaydet').disabled=isleniyor;
  $('#btnFisSil').disabled=isleniyor;
  $('#btnMetindenCikar').hidden=r.motor==='ai';
  $('#btnOnayla').disabled = isleniyor;
  const i = D.detayListe.indexOf(r.id);
  $('#btnOnceki').disabled = i <= 0;
  $('#btnSonraki').disabled = i < 0 || i >= D.detayListe.length - 1;
  formDogrula();
}

function formdanFis() {
  const F = $('#fisFormu');
  return normalize({
    merchant: F.merchant.value, date: F.date.value, receiptNo: F.receiptNo.value, vkn: F.vkn.value,
    total: F.total.value, vat: F.vat.value, kv: F.kv.value || null, payment: F.payment.value,
    vatLines: $$('#kdvSatirlari .kdv').map(s => ({ rate: s.querySelector('[data-k=rate]').value, base: s.querySelector('[data-k=base]').value, vat: s.querySelector('[data-k=vat]').value })),
  });
}

function formDogrula() {
  const r = D.kayitlar.find(x => x.id === D.detayId);
  if (!r) return [];
  const F = $('#fisFormu');
  const g = { ...r, taxpayerId: F.taxpayerId.value, fis: formdanFis() };
  const u = kayitUyarilari(g);
  const notlar = [];
  if (r.status === 'bekliyor' || r.status === 'okunuyor') notlar.push('<div class="u u-bilgi">Fiş okunuyor, lütfen bekleyin…</div>');
  if (r.ocrNot) notlar.push(`<div class="u ${r.status === 'okunamadi' ? 'u-hata' : 'u-bilgi'}">${esc(r.ocrNot)}</div>`);
  $('#detayUyari').innerHTML = notlar.join('') + (u.length ? u.map(x => `<div class="u u-${x.seviye}">${esc(x.mesaj)}</div>`).join('')
    : '<div class="u u-tamam">Tüm kontroller geçti. Görselle karşılaştırıp onaylayın.</div>');
  $$('#fisFormu .hatali, #fisFormu .uyarili').forEach(e => e.classList.remove('hatali', 'uyarili'));
  const harita = { totalCents: 'total', vatCents: 'vat', kvCents: 'kv' };
  const ko = konaklamaOrani(g.fis.date);
  $('#kvBilgi').textContent = g.fis.kvCents ? `· ${g.fis.date ? tarihTR(g.fis.date) : ''} için oran %${ko.oran ?? '?'}` : '';
  for (const x of u) {
    const el = F.elements[harita[x.alan] || x.alan];
    if (el && el.classList) el.classList.add(x.seviye === 'hata' ? 'hatali' : 'uyarili');
  }
  const v = g.fis.vkn, isaret = $('#vknIsaret');
  isaret.textContent = !v ? '' : vergiNoGecerli(v) ? '✓ geçerli' : '✗ geçersiz';
  isaret.className = 'isaret ' + (!v ? '' : vergiNoGecerli(v) ? 'ok' : 'yok');
  $('#matrah').textContent = TL(matrah(g.fis));
  return u;
}

async function detayKaydet(onay) {
  const r = D.kayitlar.find(x => x.id === D.detayId);
  if (!r) return false;
  const F = $('#fisFormu');
  const y = { ...r, taxpayerId: F.taxpayerId.value, fis: formdanFis(), expenseAccount: F.expenseAccount.value.trim(), note: F.note.value.trim(), raw: F.raw.value };
  delete y.aiKaniti;
  delete y.ocrGuven;
  const u = kayitUyarilari(y);
  if (onay) {
    if (hataVar(u)) {
      if (!gerekceyleOnaylanabilir(u)) { bildir('Hatalı alanları düzeltmeden onaylanamaz: ' + u.find(x => x.seviye === 'hata' && !x.gerekce).mesaj, 5000); return false; }
      const eksik = u.filter(x => x.seviye === 'hata').map(x => x.mesaj).join(' ');
      const v = await sor({
        baslik: 'Gerekçeli onay',
        mesaj: `${eksik}\nBelgede bu bilgi gerçekten yoksa (ör. otopark makbuzu) gerekçe yazarak onaylayabilirsiniz. Gerekçe kayıtta saklanır.`,
        alanlar: [{ ad: 'neden', etiket: 'Gerekçe (ör. "Belgede fiş no basılı değil")' }], evet: 'Gerekçeyle onayla',
        dogrula: v => (v.neden.trim().length < 8 ? 'Lütfen gerekçeyi açıkça yazın.' : ''),
      });
      if (!v) return false;
      y.onayNotu = v.neden.trim();
      y.onayKaynak = 'gerekce';
    } else {
      delete y.onayNotu;
      y.onayKaynak = 'kullanici';
    }
    y.status = 'onaylandi';
    y.approvedAt = new Date().toISOString();
  } else if (y.status === 'onaylandi' || y.status === 'okunamadi') {
    y.status = 'kontrol';
    delete y.approvedAt; delete y.onayKaynak;
  }
  await kayitYaz(y);
  bildir(onay ? 'Onaylandı.' : 'Kaydedildi.');
  return true;
}

function komsu(yon) {
  const i = D.detayListe.indexOf(D.detayId);
  const h = D.detayListe[i + yon];
  if (h) detayAc(h);
}

// ------------------------------------------------------------------ mükellefler
function mukellefleriCiz() {
  const sel = $('#aktifMukellef');
  sel.innerHTML = '<option value="">Tüm mükellefler</option>' + D.mukellefler.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  if (D.ayar.aktifMukellef && !mukellef(D.ayar.aktifMukellef)) D.ayar.aktifMukellef = '';
  sel.value = D.ayar.aktifMukellef || '';
  $('#mukellefListesi').innerHTML = D.mukellefler.map(m => {
    const n = D.kayitlar.filter(r => r.taxpayerId === m.id).length;
    const eksik = !m.accounts?.gider || !m.accounts?.kasa;
    return `<li><button class="mk" data-id="${m.id}"><span class="bilgi"><span class="ad">${esc(m.name)}</span>
      <span class="alt">${m.vkn ? 'VKN ' + esc(m.vkn) + ' · ' : ''}${n} fiş${eksik ? ' · hesap kodları eksik' : ''}</span></span><span>›</span></button></li>`;
  }).join('');
  $('#bosMukellef').hidden = D.mukellefler.length > 0;
  const a = mukellef(D.ayar.aktifMukellef);
  $('#ekleBilgi').innerHTML = a ? `Fişler <b>${esc(a.name)}</b> mükellefine kaydedilecek.` : '<b class="hata-metin">Fiş eklemek için üstten bir mükellef seçin.</b>';
}

function mukellefAc(id) {
  D.mukellefId = id || null;
  const m = mukellef(id) || { accounts: {} };
  const F = $('#mukellefFormu');
  F.name.value = m.name || ''; F.vkn.value = m.vkn || ''; F.note.value = m.note || '';
  for (const k of ['gider', 'kasa', 'kart', 'kdv', 'kdv1', 'kdv10', 'kdv20', 'kv']) F[k].value = m.accounts?.[k] || '';
  F.hesapAdlari.value = hesapAdlariYaz(m.accountNames);
  $('#btnMukellefSil').hidden = !id;
  mVkn();
  $('#mukellefSayfa').hidden = false;
}
function mVkn() {
  const v = $('#mukellefFormu').vkn.value.replace(/\D/g, ''), el = $('#mVknIsaret');
  el.textContent = !v ? '' : vergiNoGecerli(v) ? '✓ geçerli' : '✗ geçersiz';
  el.className = 'isaret ' + (!v ? '' : vergiNoGecerli(v) ? 'ok' : 'yok');
}

// ------------------------------------------------------------------ paylaşım / dışa aktarma
async function paylas(dosyalar) {
  if (navigator.canShare && navigator.canShare({ files: dosyalar })) {
    try { await navigator.share({ files: dosyalar }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  for (const f of dosyalar) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  }
  return true;
}
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function aktarAc(parti = []) {
  const F = $('#aktarFormu');
  D.aktarParti = parti[0]?.partiId || null;
  secenekler(F.taxpayerId, parti[0]?.taxpayerId || D.ayar.aktifMukellef, 'Tüm mükellefler');
  F.bas.value = D.aktarParti ? '' : D.filtre.bas; F.bit.value = D.aktarParti ? '' : D.filtre.bit;
  $('#aktarKapsam').hidden = !D.aktarParti;
  $('#lucaRapor').innerHTML = '';
  $('#lucaOnizleme').hidden = true; $('#lucaOnizleme').innerHTML = '';
  aktarBilgi();
  $('#aktarSayfa').hidden = false;
}
function aktarKayitlari(hepsi = false) {
  const F = $('#aktarFormu');
  const mk = F.taxpayerId.value, bas = F.bas.value, bit = F.bit.value, onayli = F.sadeceOnayli.checked && !hepsi;
  return D.kayitlar.filter(r => (!D.aktarParti || r.partiId === D.aktarParti) && (!mk || r.taxpayerId === mk) && (!bas || (r.fis.date && r.fis.date >= bas)) && (!bit || (r.fis.date && r.fis.date <= bit)) &&
    (onayli ? r.status === 'onaylandi' : r.status === 'onaylandi' || r.status === 'kontrol'));
}
function aktarBilgi() {
  const l = aktarKayitlari();
  const F = $('#aktarFormu');
  const bekleyen = aktarKayitlari(true).filter(r => r.status === 'kontrol').length;
  $('#aktarBilgi').textContent = `${l.length} fiş · Toplam ${TL(l.reduce((a, r) => a + (r.fis.totalCents || 0), 0))}` +
    (F.sadeceOnayli.checked && bekleyen ? `\n${bekleyen} fiş onay bekliyor, dahil edilmeyecek.` : '');
  const d = sablonDurumu(D.ayar.luca);
  $('#btnLuca').disabled = !d.hazir || !F.taxpayerId.value;
  $('#btnLucaOnizle').disabled = !F.taxpayerId.value;
  if (!$('#lucaOnizleme').hidden) lucaOnizlemeCiz();
  $('#lucaKapi').textContent = !d.hazir ? d.neden : !F.taxpayerId.value ? 'LUCA dosyası tek bir mükellef için üretilir; mükellef seçin.' : 'Şablon onaylı. Yalnızca onaylı ve hatasız fişler aktarılır.';
}

// ------------------------------------------------------------------ LUCA şablonu
function lucaSayfaAc() {
  D.lucaTaslak = structuredClone(D.ayar.luca || ORNEK_SABLON);
  lucaCiz();
  $('#lucaSayfa').hidden = false;
}
function lucaCiz() {
  const s = D.lucaTaslak;
  $('#sablonKaynak').textContent = s.kaynak === 'ornek' ? 'Kaynak: örnek şablon (LUCA\'nın gerçek şablonu değildir).' : `Kaynak: ${s.kaynak}`;
  $('#eslesme').innerHTML = s.kolonlar.map((k, i) => `<div class="esle"><span>${esc(k.baslik)}${k.ornek ? `<small>örnek: ${esc(k.ornek)}</small>` : ''}</span>
    <select data-i="${i}">${Object.entries(LUCA_ALANLARI).map(([a, ad]) => `<option value="${a}" ${a === k.alan ? 'selected' : ''}>${esc(ad)}</option>`).join('')}</select></div>`).join('');
  $('#sablonTarih').value = s.tarihBicimi || 'tarih';
  $('#sablonTutar').value = s.tutarBicimi || 'sayi';
  $('#sablonBelge').value = s.belgeTuru || '';
  $('#sablonNo').value = D.ayar.lucaNo || 1;
  const o = { ...LUCA_SECENEK_VARSAYILAN, ...s };
  $('#sablonGruplama').value = o.gruplama === 'fis' ? 'belge' : o.gruplama; $('#sablonAciklama').value = o.aciklamaBicimi;
  $('#sablonVkn').value = o.vknSatiri; $('#sablonBabs').value = o.babsDegeri || '';
  const d = sablonDurumu(s);
  $('#sablonOnayDurum').innerHTML = s.onay ? `<b class="isaret ok">✓ Onaylı</b> — ${esc(tarihTR(s.onay.tarih.slice(0, 10)))}: ${esc(s.onay.not)}` : `<b class="isaret yok">Doğrulanmadı.</b> ${esc(d.hazir ? '' : d.neden)}`;
  $('#sablonOnayKutu').checked = false;
  $('#sablonOnayNot').value = '';
  $('#btnSablonOnayKaldir').hidden = !s.onay;
}
function lucaTaslakOku() {
  const s = D.lucaTaslak;
  $$('#eslesme select').forEach(el => { s.kolonlar[+el.dataset.i].alan = el.value; });
  s.tarihBicimi = $('#sablonTarih').value; s.tutarBicimi = $('#sablonTutar').value; s.belgeTuru = $('#sablonBelge').value.trim();
  s.gruplama = $('#sablonGruplama').value; s.aciklamaBicimi = $('#sablonAciklama').value;
  s.vknSatiri = $('#sablonVkn').value; s.babsDegeri = $('#sablonBabs').value.trim();
  return s;
}
async function lucaKaydet(onayDegisikligi) {
  const s = lucaTaslakOku();
  const eski = D.ayar.luca;
  // Çıktıyı değiştiren herhangi bir ayar (sütunlar, biçimler, belge türü, gruplama, açıklama, VKN satırı, BA/BS) değişirse eski onay geçersiz olur
  const onayDustu = !onayDegisikligi && eski?.onay && sablonImzasi(eski) !== sablonImzasi(s);
  if (onayDustu) s.onay = null;
  if (onayDustu) bildir('Ayar değiştiği için şablon onayı kaldırıldı. Yeni bir test aktarımıyla yeniden onaylayın.', 5000);
  // Kopya saklanır: taslak sayfada düzenlenmeye devam ettiğinde kayıtlı (onaylı) şablon değişmemeli
  await ayarYaz({ luca: structuredClone(s), lucaNo: Math.max(1, parseInt($('#sablonNo').value, 10) || 1) });
  lucaCiz(); ayarlarCiz();
}

function lucaHaricHtml(haric) {
  return haric.map(x => { const r = D.kayitlar.find(k => k.id === x.id); return `<div class="u u-uyari">Alınmadı: ${esc(r?.fis.merchant || 'Fiş')} ${r?.fis.date ? tarihTR(r.fis.date) : ''} — ${esc(x.neden)}</div>`; }).join('');
}
/** LUCA "Fiş Detayı" görünümünde önizleme: dosyaya girecek satırların aynısı (şablon onayı gerekmez, dosya üretmez). */
function lucaOnizlemeCiz() {
  const el = $('#lucaOnizleme');
  const m = mukellef($('#aktarFormu').taxpayerId.value);
  if (!m) { el.innerHTML = '<p class="kucuk">Önizleme için mükellef seçin.</p>'; return; }
  const sablon = D.ayar.luca || ORNEK_SABLON;
  const h = lucaHazirla(aktarKayitlari(true), m, sablon, D.ayar.lucaNo || 1);
  const t = k => (k ? tl(k) : '0,00');
  const d = sablonDurumu(sablon);
  const ust = `<div class="u ${d.hazir ? 'u-tamam' : 'u-bilgi'}">${d.hazir ? 'Şablon onaylı — dosya bu satırlarla üretilir.' : 'Önizleme — ' + esc(d.neden)}</div>` +
    `<p class="kucuk">${esc(sablon.ad || sablon.kaynak || 'Şablon')} · ${h.dahil.length} fiş → ${h.fisler.length} muhasebe fişi · ${h.satirSayisi} satır</p>`;
  if (!h.fisler.length) { el.innerHTML = ust + '<p class="kucuk">Aktarılabilecek onaylı ve hatasız fiş yok.</p>' + lucaHaricHtml(h.haric); return; }
  const fisHtml = h.fisler.slice(0, 30).map(f => {
    const b = f.satirlar.reduce((a, x) => a + x.borc, 0), a = f.satirlar.reduce((a2, x) => a2 + x.alacak, 0);
    return `<div class="lo-fis"><div class="lo-baslik"><b>Fiş ${f.no}</b> · ${tarihTR(f.tarih)} · ${esc(f.aciklama)}</div>
      <div class="lo-kaydir"><table class="lo"><thead><tr><th>Hesap Kodu</th><th>Hesap Adı</th><th>Evrak No</th><th>Evrak Tarihi</th><th>BT</th><th>TC/Vergi No</th><th>Açıklama</th><th class="sag">Borç</th><th class="sag">Alacak</th><th>BaBs</th></tr></thead><tbody>
      ${f.satirlar.map(x => `<tr class="${x.giderSatiri ? 'lo-gider' : ''}"><td>${esc(x.hesapKodu)}</td><td>${esc(x.hesapAdi) || '<span class="lo-bos">—</span>'}</td><td>${esc(x.evrakNo)}</td><td>${tarihTR(x.evrakTarihi)}</td><td>${esc(x.belgeTuru)}</td><td>${esc(x.vkn)}</td><td>${esc(x.aciklama)}</td><td class="sag">${t(x.borc)}</td><td class="sag">${t(x.alacak)}</td><td>${x.belgeSatiri && x.babs ? esc(x.babs) : x.belgeSatiri ? '☐' : ''}</td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="7" class="sag">TOPLAM</td><td class="sag">${t(b)}</td><td class="sag">${t(a)}</td><td>${b === a ? '✓' : '✗'}</td></tr></tfoot></table></div></div>`;
  }).join('');
  const adsiz = [...new Set(h.fisler.flatMap(f => f.satirlar.filter(x => !x.hesapAdi).map(x => x.hesapKodu)))];
  el.innerHTML = ust + fisHtml + (h.fisler.length > 30 ? `<p class="kucuk">İlk 30 muhasebe fişi gösteriliyor (toplam ${h.fisler.length}).</p>` : '') +
    `<div class="lo-ozet"><span>191 Toplam: <b>${t(h.kdv)}</b></span><span>Borç: <b>${t(h.borc)}</b></span><span>Alacak: <b>${t(h.alacak)}</b></span><span>${h.borc === h.alacak ? '<b class="isaret ok">✓ dengeli</b>' : '<b class="isaret yok">✗ dengesiz</b>'}</span></div>` +
    (adsiz.length && sablon.kolonlar.some(k => k.alan === 'hesapAdi') ? `<div class="u u-uyari">Hesap adı tanımlı değil: ${adsiz.map(esc).join(', ')} — Mükellef ekranından ekleyin.</div>` : '') +
    lucaHaricHtml(h.haric);
}

// ------------------------------------------------------------------ yedekleme
async function yedekAl() {
  if (!D.kayitlar.length && !D.mukellefler.length) return bildir('Yedeklenecek veri yok.');
  const v = await sor({
    baslik: 'Şifreli yedek',
    mesaj: 'Yedek bu parolayla şifrelenir. Parolayı unutursanız yedek açılamaz; güvenli bir yerde saklayın.',
    alanlar: [{ ad: 'p1', etiket: 'Yedek parolası', tip: 'password' }, { ad: 'p2', etiket: 'Parola (tekrar)', tip: 'password' }],
    evet: 'Yedeği oluştur',
    dogrula: v => parolaZayif(v.p1) || (v.p1 !== v.p2 ? 'Parolalar aynı değil.' : ''),
  });
  if (!v) return;
  bildir('Yedek hazırlanıyor…', 60000);
  try {
    const dosyalar = await yedekOlustur({ mukellefler: D.mukellefler, kayitlar: D.kayitlar, fotoOku: store.fotoOku },
      v.p1, { ilerleme: m => bildir('Yedek: ' + m, 60000) });
    bildir(`${dosyalar.length} yedek dosyası hazır.`);
    if (await paylas(dosyalar)) await ayarYaz({ sonYedek: new Date().toISOString() });
    bantlariCiz(); ayarlarCiz();
  } catch (e) {
    bildir('Yedek alınamadı: ' + e.message, 5000);
  }
}

async function yedekYukle(dosyalar) {
  const liste = [...dosyalar];
  const v2 = liste.some(f => /\.alpbak$/i.test(f.name));
  let parola = '';
  if (v2) {
    const v = await sor({ baslik: 'Yedekten yükle', mesaj: `${liste.length} dosya seçildi. Mevcut kayıtlar silinmez; aynı kayıtların yalnızca daha yeni olanı tutulur.`,
      alanlar: [{ ad: 'p', etiket: 'Yedek parolası', tip: 'password' }], evet: 'Yükle' });
    if (!v) return;
    parola = v.p;
  } else if (!await onayla('v0.1 yedeğindeki fişler mevcut arşive eklenecek. Devam edilsin mi?')) return;
  bildir('Yedek okunuyor…', 60000);
  let yeni = 0;
  try {
    const o = await yedekOku(liste, parola, {
      veri: async v => {
        for (const m of v.mukellefler) {
          const e = mukellef(m.id);
          if (!e || (m.updated || 0) > (e.updated || 0)) { await store.yaz('mukellefler', m); if (e) Object.assign(e, m); else D.mukellefler.push(m); }
        }
        for (const r of v.kayitlar) {
          const e = D.kayitlar.find(x => x.id === r.id);
          if (r.status === 'okunuyor') r.status = 'bekliyor';
          if (!e || (r.updated || 0) > (e.updated || 0)) { await store.yaz('kayitlar', r); if (e) Object.assign(e, r); else { D.kayitlar.push(r); yeni++; } }
        }
      },
      foto: (id, tur, b) => store.fotoParcaYaz(id, tur, b),
      v1: async fisler => { yeni += (await v1KayitlariAl(fisler, 'v0.1 yedek')).n; },
      ilerleme: m => bildir('Yükleniyor: ' + m, 60000),
    });
    D.mukellefler.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    let m = `Yedek yüklendi: ${o.kayitAdedi} fiş (${yeni} yeni).`;
    if (o.surum === 2 && o.fotoAdedi < o.beklenenFoto) m += `\n${o.beklenenFoto - o.fotoAdedi} fotoğraf bulunamadı: yedeğin tüm parçalarını seçtiğinizden emin olun.`;
    await sor({ baslik: 'Geri yükleme tamamlandı', mesaj: m, hayir: null });
  } catch (e) {
    await sor({ baslik: 'Geri yüklenemedi', mesaj: e.message, hayir: null });
  }
  mukellefleriCiz(); listeCiz(); kuyrukCiz(); ayarlarCiz();
  kuyrukCalistir();
}

// ------------------------------------------------------------------ ayarlar ve bantlar
async function ayarlarCiz() {
  const s = store.sifreli();
  $('#guvenlikDurum').innerHTML = s ? '<b class="isaret ok">🔒 Şifreleme açık.</b> Fişler, fotoğraflar ve mükellefler cihazda AES-256 ile şifreli saklanıyor.'
    : '<b class="isaret yok">Şifreleme kapalı.</b> Telefona erişen biri fişleri görebilir.';
  $('#guvenlikButonlar').innerHTML = s
    ? '<button class="btn" id="btnParolaDegistir">Parolayı değiştir</button><button class="btn tehlike" id="btnSifreKapat">Şifrelemeyi kapat</button>'
    : '<button class="btn birincil" id="btnSifreAc">Şifrelemeyi aç</button>';
  $('#kilitSuresi').value = String(D.ayar.kilitDk || 5);
  $('#kilitSuresi').closest('label').hidden = !s;
  $('#btnKilitle').hidden = !s;
  $('#yedekDurum').textContent = D.ayar.sonYedek ? `Son yedek: ${new Date(D.ayar.sonYedek).toLocaleString('tr-TR')}` : 'Henüz yedek alınmadı.';
  const d = sablonDurumu(D.ayar.luca);
  $('#lucaDurum').innerHTML = d.hazir ? '<b class="isaret ok">✓ Şablon onaylı.</b>' : `<b class="isaret yok">Hazır değil.</b> ${esc(d.neden)}`;
  $('#otomatikOnay').checked = D.ayar.otomatikOnay !== false;
  $('#otomatikPdf').checked = D.ayar.otomatikPdf !== false;
  const b = await store.depolamaBilgisi();
  $('#depolamaDurum').textContent = `${D.kayitlar.length} fiş, ${D.mukellefler.length} mükellef.` +
    (b.kullanim !== null ? ` Kullanılan alan: ${(b.kullanim / 1048576).toFixed(1)} MB.` : '') +
    (b.kalici === true ? ' Kalıcı depolama izni var.' : b.kalici === false ? ' Kalıcı depolama izni yok: uygulamayı ana ekrana ekleyin ve düzenli yedek alın.' : '');
  $('#btnV01Sil').hidden = !(D.v01Var && D.ayar.v01Goc);
  $('#surum').textContent = SURUM;
}

function bantlariCiz() {
  const b = [];
  const kapali = D.ayar.bantKapali || {};
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const ana = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (ios && !ana && !kapali.kurulum) b.push(['kurulum', '', 'Uygulama gibi kullanmak ve verilerin silinmemesi için: Safari\'de <b>Paylaş</b> → <b>Ana Ekrana Ekle</b>.']);
  if (D.ayar.v01Goc && !kapali.v01) b.push(['v01', D.ayar.v01Goc.hatali ? 'uyari' : '', `v0.1'den ${D.ayar.v01Goc.adet} fiş aktarıldı.${D.ayar.v01Goc.hatali ? ` ${D.ayar.v01Goc.hatali} fiş yeni kontrollerde hata verdi ve "Kontrol" durumuna alındı.` : ''}`]);
  if (!store.sifreli() && D.kayitlar.length && !kapali.sifre) b.push(['sifre', 'uyari', 'Veriler şifresiz. Ayarlar → Güvenlik bölümünden şifrelemeyi açmanız önerilir.']);
  const gun = D.ayar.sonYedek ? (Date.now() - Date.parse(D.ayar.sonYedek)) / 864e5 : Infinity;
  if (D.kayitlar.length >= 5 && gun > 7) b.push(['yedek', 'uyari', `${D.ayar.sonYedek ? 'Son yedek ' + Math.floor(gun) + ' gün önce.' : 'Henüz yedek alınmadı.'} <button class="bant-eylem" data-eylem="yedek">Şimdi yedek al</button>`]);
  if (D.partiPdfDurum) b.push(['pdf', '', esc(D.partiPdfDurum)]);
  else if (D.partiPdf) b.push(['pdf', '', `Son partinin A4 PDF'i hazır: ${esc(D.partiPdf.bilgi)}. <button class="bant-eylem" data-eylem="pdf">Kaydet / paylaş</button>`]);
  $('#bantlar').innerHTML = b.map(([id, tur, m]) => `<div class="bant ${tur}"><span>${m}</span>${id === 'yedek' ? '' : `<button data-bant="${id}" aria-label="Kapat">×</button>`}</div>`).join('');
}

// ------------------------------------------------------------------ gezinme
function ekran(ad) {
  if(ad!=="ekle") kameraKapat();
  $$('.ekran').forEach(e => e.classList.toggle('aktif', e.id === 'ekran-' + ad));
  $$('.alt-menu button').forEach(b => b.classList.toggle('secili', b.dataset.ekran === ad));
  if (ad === 'fisler') listeCiz();
  if (ad === 'ekle') kuyrukCiz();
  if (ad === 'ekle' || ad === 'fisler') seriListeCiz();
  if (ad === 'ayarlar') ayarlarCiz();
  window.scrollTo(0, 0);
}

function hepsiniCiz() { mukellefleriCiz(); listeCiz(); kuyrukCiz(); seriListeCiz(); bantlariCiz(); ayarlarCiz(); }

let stream = null, kameraNesil = 0;
function kameraKapat() { kameraNesil++; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('#seriVideo').srcObject = null; $('#seriPanel').hidden = true; $('#seriAc').hidden = false; $('#aktifMukellef').disabled = false; }
let seriSayisi = 0, kameraPartiId;

/**
 * Otomatik çekim: video küçük kareler halinde incelenir (yaklaşık 2,5 kare/sn). Fiş algılanır ve köşeleri
 * ~1,2 sn sabit kalırsa çekilir. Sonraki çekim için sahnenin değişmesi (fişin çekilmesi/değişmesi) beklenir.
 */
function otoCekimBaslat(nesil) {
  const O = window.AlpelloOnisleme;
  if (!O) return;
  const c = document.createElement('canvas');
  let onceki = null, sabit = 0, kilitli = false, kilitKare = null;
  const adim = async () => {
    if (nesil !== kameraNesil || !stream) { c.width = c.height = 0; return; }
    const v = $('#seriVideo');
    try {
      if ($('#otoCekim').checked && v.videoWidth && !$('#seriCek').disabled) {
        const o = 240 / Math.max(v.videoWidth, v.videoHeight);
        c.width = Math.round(v.videoWidth * o); c.height = Math.round(v.videoHeight * o);
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(v, 0, 0, c.width, c.height);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        const g = new Uint8Array(c.width * c.height);
        for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        if (kilitli) {
          // Önceki çekimden bu yana sahne değişti mi? (ortalama mutlak fark)
          let fark = 0; for (let i = 0; i < g.length; i += 4) fark += Math.abs(g[i] - kilitKare[i]);
          if (fark / (g.length / 4) > 18) { kilitli = false; onceki = null; sabit = 0; }
        } else {
          const b = O.fisBul(g, c.width, c.height);
          const q = b && b.tumu.length ? b.tumu.flat(2) : null;
          const bulundu = q && b.guven !== 'kutu/esik';
          $('.seri-cerceve').classList.toggle('bulundu', !!bulundu);
          if (bulundu && onceki && onceki.length === q.length && Math.max(...q.map((z, i) => Math.abs(z - onceki[i]))) < Math.max(c.width, c.height) * 0.03) sabit++;
          else sabit = 0;
          onceki = bulundu ? q : null;
          $('#seriSayac').textContent = !bulundu ? `${seriSayisi} fiş çekildi · fiş aranıyor…` : sabit < 3 ? `${seriSayisi} fiş çekildi · sabit tutun…` : 'Çekiliyor…';
          if (sabit >= 3) {
            await kameraCek();
            kilitli = true; kilitKare = g; sabit = 0;
          }
        }
      }
    } catch { /* tek kare hatası çekimi durdurmaz */ }
    setTimeout(adim, 400);
  };
  setTimeout(adim, 600);
}
async function kameraAc() {
  if (!mukellef(D.ayar.aktifMukellef)) return bildir('Önce mükellef seçin.');
  kameraKapat();
  const n = kameraNesil;
  try {
    // Fiş okunabilirliği için mümkün olan en yüksek çözünürlük istenir (tarayıcı desteklediğini verir)
    const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3024 }, height: { ideal: 4032 } }, audio: false });
    if (n !== kameraNesil) { st.getTracks().forEach(t => t.stop()); return; }
    stream = st;
    $('#seriVideo').srcObject = st;
    $('#seriPanel').hidden = false;
    $('#seriAc').hidden = true;
    $('#aktifMukellef').disabled = true;
    seriSayisi = 0;
    kameraPartiId = yeniId();
    $('#seriSayac').textContent = `${mukellefAdi(D.ayar.aktifMukellef)} · Fişi çerçeveye yerleştirin.`;
    await $('#seriVideo').play();
    otoCekimBaslat(n);
  } catch (e) {
    kameraKapat();
    bildir('Kamera açılamadı (izin verilmedi ya da desteklenmiyor). "Fiş çek" düğmesini kullanın.', 6000);
  }
}
async function kameraCek() {
  const b = $('#seriCek'), v = $('#seriVideo');
  if (!stream || !v.videoWidth || b.disabled) return;
  b.disabled = true;
  const partiId = kameraPartiId;
  const c = document.createElement('canvas');
  try {
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.95));
    if (!blob) throw new Error('Fotoğraf alınamadı.');
    const f = $('#seriFlas'); f.classList.add('aktif'); setTimeout(() => f.classList.remove('aktif'), 60);
    seriSayisi++;
    $('#seriSayac').textContent = `${seriSayisi} fiş çekildi · kaydediliyor ve sırayla okunuyor (${v.videoWidth}×${v.videoHeight})`;
    await dosyalariAl([new File([blob], `seri-${Date.now()}.jpg`, { type: 'image/jpeg' })], partiId);
  } catch (e) { bildir(e.message, 5000); } finally { c.width = c.height = 0; b.disabled = false; }
}

let a4Dosya = null;
/** A4 PDF: seçilen filtrelerdeki fişler, tarih sırasıyla; görseller tek tek işlenir (bellek sınırlı) */
/** A4 PDF üretir; kayıtlar tarih sırasıyla, görseller tek tek işlenir (bellek sınırlı) */
async function a4Uret(kayitlar, sutun, kirpik, ilerleme = () => {}, mk) {
  const l = kayitlar.filter(r => r.hasPhoto)
    .sort((x, y) => (x.fis.date || '').localeCompare(y.fis.date || '') || String(x.fis.receiptNo).localeCompare(String(y.fis.receiptNo), 'tr', { numeric: true }));
  if (!l.length) throw new Error('Fotoğraflı fiş yok.');
  const pdf = new PdfYazici({ sutun });
  const pxGenislik = Math.round(pdf.motor.sutunGenislik / 25.4 * 200); // 200 dpi
  let eksik = 0;
  for (let i = 0; i < l.length; i++) {
    const r = l[i];
    ilerleme(`A4 PDF hazırlanıyor: ${i + 1}/${l.length}`);
    let blob = kirpik && r.hasCrop ? await store.fotoOku(r.id, 'crop') : null;
    if (!blob) blob = await fotoGetir(r, 'full');
    if (!blob) { eksik++; continue; }
    const parcalar = await pdfParcalari(blob, pxGenislik, pdf.motor);
    const f = r.fis;
    pdf.ekle(parcalar, [f.date ? tarihTR(f.date) : 'Tarih yok', f.receiptNo ? 'No ' + f.receiptNo : '', f.totalCents !== null ? tl(f.totalCents) + ' TL' : '', f.merchant].filter(Boolean).join('  '));
  }
  const m = mk ? mukellef(mk) : (new Set(l.map(r => r.taxpayerId)).size === 1 ? mukellef(l[0].taxpayerId) : null);
  const dosya = new File([pdf.bitir()], dosyaAdi('Fis_Arsivi', m, 'pdf'), { type: 'application/pdf' });
  dosya.bilgi = `${pdf.adet} fiş · ${pdf.sayfaSayisi} A4 sayfa (${(dosya.size / 1048576).toFixed(1)} MB)` + (eksik ? ` · ${eksik} fişin fotoğrafı yok` : '');
  return dosya;
}

async function a4Hazirla() {
  const F = $('#aktarFormu');
  const b = $('#a4Hazirla');
  b.disabled = true; a4Dosya = null; $('#a4Paylas').hidden = true;
  const bilgi = $('#a4Bilgi');
  try {
    await almaZinciri;
    a4Dosya = await a4Uret(aktarKayitlari(), Number(F.sutun.value) || 3, F.gorsel.value === 'crop', m => { bilgi.textContent = m; }, F.taxpayerId.value);
    bilgi.textContent = a4Dosya.bilgi + ' hazır.';
    $('#a4Paylas').hidden = false;
  } catch (e) { bilgi.textContent = ''; bildir(e.message, 5000); } finally { b.disabled = false; }
}

/** Görseli sütun genişliğine ölçekler, uzunsa parçalar ve her parçayı JPEG'e çevirir */
async function pdfParcalari(blob, pxGenislik, motor) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Fiş görseli açılamadı.')); img.src = url; });
    const o = Math.min(1, pxGenislik / img.naturalWidth);
    const W = Math.round(img.naturalWidth * o), H = Math.round(img.naturalHeight * o);
    const out = [];
    for (const p of parcala(W, H, motor.sutunGenislik, motor.enfazlaYukseklik, motor.baslik)) {
      const c = document.createElement('canvas');
      c.width = W; c.height = p.sh;
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, p.sh);
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, p.sy / o, img.naturalWidth, p.sh / o, 0, 0, W, p.sh);
      const j = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.8));
      c.width = c.height = 0;
      out.push({ jpeg: new Uint8Array(await j.arrayBuffer()), pw: W, ph: p.sh });
    }
    return out;
  } finally { URL.revokeObjectURL(url); }
}

// ------------------------------------------------------------------ olaylar
function eslemeSor(file,rows,cols) {
  const box=$('#esleme'), form=$('#eslemeForm');
  $('#tabloAdi').textContent=file.name;
  $('#sutunlar').replaceChildren();
  for (const [field,title] of Object.entries(alanlar)) {
    const label=document.createElement('label'), select=document.createElement('select');
    label.textContent=title; select.name=field;
    select.add(new Option('Seçilmedi',''));
    rows[0].forEach((x,i)=>select.add(new Option((i+1)+'. '+x+' · '+String(rows[1]?.[i]||'').slice(0,36),String(i))));
    if (cols[field]>=0) select.value=String(cols[field]);
    if (field==='taxId' || field==='taxpayer') {
      if (cols[field]>=0) select.disabled=true;
    }
    label.append(select); $('#sutunlar').append(label);
  }
  box.hidden=false;
  return new Promise(resolve=>{
    const done=v=>{ box.hidden=true; $('#sutunlar').replaceChildren(); resolve(v); };
    $('#eslemeIptal').onclick=()=>done(null);
    form.onsubmit=e=>{
      e.preventDefault();
      const choice={};
      for (const el of form.querySelectorAll('select')) if (el.value!=='') choice[el.name]=Number(el.value);
      try { hazirla([rows[0]],{},[],choice); done(choice); }
      catch(err) { $('#tabloAdi').textContent=err.message; }
    };
  });
}

function sunucuBul() {
  const mode=document.querySelector('meta[name="alpello-server"]')?.content;
  if (mode!=='local' && mode!=='remote') return;
  if (mode==='remote' && location.protocol!=='https:') return;
  $('#anahtarAlan').hidden=mode!=='remote';
  $('#yerelAlan').hidden=false;
  $('#motor').value='ai';
  $('#yerelBilgi').textContent=mode==='remote'?'HTTPS · Önce oturum anahtarını girip bağlantıyı denetleyin.':'Yerel yapay zekâ seçildi. Model bağlantısını denetleyin.';
  $('#tablo').accept='.xlsx,.xls,.csv';
}

async function dosyaGrubu(input) {
  const files=[...input.files], mk=mukellef(D.ayar.aktifMukellef);
  input.value='';
  if (!files.length) return;
  if (!mk) return bildir('Önce mükellef seçin.');
  const info=$('#aktarBilgi'), partiId=yeniId(), rapor=[];
  const kontrol=()=>{
    if (store.kilitli() || mukellef(D.ayar.aktifMukellef)!==mk) throw Error('Mükellef veya oturum değişti.');
  };
  $('#tablo').disabled=$('#pdfGiris').disabled=true;
  try {
    for (const file of files) {
      if (store.kilitli() || mukellef(D.ayar.aktifMukellef)!==mk) break;
      let count=0;
      info.textContent=file.name+' okunuyor…';
      try {
        if (input.id==='pdfGiris') {
          if (uzak() && !uzakHazir) throw Error('Önce sunucu bağlantısını denetleyin.');
          if (file.size>8000000) throw Error('PDF sınırı 8 MB.');
          const pages=await yerel('pdf',file);
          kontrol();
          for (let i=0;i<pages.length;i++) {
            kontrol();
            const f=new File([Uint8Array.from(atob(pages[i]),c=>c.charCodeAt(0))],file.name+'-'+(i+1)+'.jpg',{type:'image/jpeg'});
            pages[i]=null;
            count+=await dosyalariAl([f],partiId);
          }
          rapor.push(file.name+' · '+count+'/'+pages.length+' sayfa sıraya alındı.');
          continue;
        }
        if (/\.xls$/i.test(file.name) && uzak() && !uzakHazir) throw Error('Önce sunucu bağlantısını denetleyin.');
        const rows=await tablo(file);
        kontrol();
        if (!rows[1]) throw Error('Veri satırı bulunamadı.');
        let cols=sutunOner(rows[0]);
        if (Object.values(cols).includes(-1) || cols.date==null || cols.total==null ||
          (cols.merchant==null && cols.vkn==null) || $('#esle').checked ||
          rows[0].some((h,i)=>h && !Object.values(cols).includes(i) && !['Matrah','Durum','Onay','Uyarılar','Açıklama','Matrah TL','Gider Hesabı','KDV (diğer/dağıtılmamış)'].includes(h))) {
          cols=await eslemeSor(file,rows,cols);
          if (!cols) { rapor.push(file.name+' atlandı.'); continue; }
        }
        kontrol();
        const {accepted,skipped}=hazirla(rows,mk,D.kayitlar,cols);
        const ozet=accepted.length+' uygun, '+skipped.length+' atlandı. '+skipped.slice(0,5).join(' · ');
        if (!accepted.length) { rapor.push(file.name+' · '+ozet); continue; }
        const sum=accepted.reduce((n,f)=>n+f.totalCents,0);
        if (!await onayla(file.name+' · '+mk.name+' • '+TL(sum)+' • '+ozet+' İlk fiş: '+accepted[0].merchant+' '+TL(accepted[0].totalCents),'İçe aktar','Kontrol listesine ekle')) {
          rapor.push(file.name+' iptal edildi.'); continue;
        }
        for (const fis of accepted) {
          kontrol();
          const rec={id:yeniId(),taxpayerId:mk.id,partiId,status:'kontrol',fis,created:new Date().toISOString(),
            source:'manuel',hasPhoto:false,raw:'',note:'',ocrNot:'Tablodan alındı. Belgeyle karşılaştırın.',fileName:file.name};
          if (mukerrerBul(rec,D.kayitlar).some(x=>x.seviye==='hata')) continue;
          await kayitYaz(rec); count++;
        }
        rapor.push(file.name+' · '+count+' fiş eklendi. '+ozet);
      } catch(err) { rapor.push(file.name+' · '+count+' kayıt eklendi. '+err.message); }
    }
  } finally {
    info.textContent=rapor.join('\n');
    $('#tablo').disabled=$('#pdfGiris').disabled=false;
    if (!store.kilitli()) listeCiz();
  }
}

function bagla() {
  sunucuBul();
  $('#motor').onchange=()=>{
    if ($('#motor').value==='ocr' && yetkiBekliyor) {
      for(const r of D.kayitlar) if(r.status==='bekliyor') r.okuyucu='ocr';
      yetkiBekliyor=false;
      kuyrukCalistir();
    }
  };
  $('#baglan').onclick=async()=>{
    const input=$('#anahtar');
    if (input.value) { anahtarAta(input.value); input.value=''; }
    try {
      const data=await yerel('check',new Blob([]));
      uzakHazir=true;
      if (yetkiBekliyor && data.ready) { yetkiBekliyor=false; kuyrukCalistir(); }
      $('#yerelBilgi').textContent=data.ready?'Model listede · '+data.model+' · Okuma henüz sınanmadı.':'Sunucuya erişildi. Model bulunamadı veya Ollama kapalı.';
    } catch(err) { uzakHazir=false; $('#yerelBilgi').textContent=err.message; }
  };
  for (const id of ['tablo','pdfGiris']) $('#'+id).onchange=e=>dosyaGrubu(e.target);

  $$('.alt-menu button').forEach(b => b.addEventListener('click', () => ekran(b.dataset.ekran)));
  $('#aktifMukellef').addEventListener('change', async e => { await ayarYaz({ aktifMukellef: e.target.value }); D.gosterilen = SAYFA; mukellefleriCiz(); listeCiz(); });
  $('#btnKilitle').addEventListener('click', kilitle);
  $('#kilitFormu').addEventListener('submit', async e => {
    e.preventDefault();
    $('#kilitHata').textContent = 'Açılıyor…';
    try {
      await store.kilidiAc($('#kilitParola').value);
      await yukle();
      await yarimKalanlar();
      kilitEkrani(false);
      hepsiniCiz();
      kuyrukCalistir();
    } catch (er) { $('#kilitHata').textContent = er.message; }
  });

  $('#seriAc').addEventListener('click',kameraAc);
  $('#seriKapat').addEventListener('click',kameraKapat);
  $('#seriCek').addEventListener('click',kameraCek);
  $('#seriVideo').addEventListener('click', kameraCek);
  $('#a4Hazirla').addEventListener('click',a4Hazirla);
  $('#a4Paylas').addEventListener('click',()=>{if(a4Dosya)paylas([a4Dosya]);});
  // fotoğraf alma
  for (const id of ['kamera', 'galeri']) {
    $('#' + id).addEventListener('change', e => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) dosyalariAl(f); });
  }
  $$('label[for=kamera], label[for=galeri]').forEach(l => l.addEventListener('click', e => {
    if (!mukellef(D.ayar.aktifMukellef)) { e.preventDefault(); bildir('Önce üstten bir mükellef seçin ya da ekleyin.', 3500); if (!D.mukellefler.length) ekran('mukellef'); }
  }));
  $('#btnElle').addEventListener('click', async () => {
    const mk = D.ayar.aktifMukellef;
    if (!mukellef(mk)) return bildir('Önce üstten bir mükellef seçin.');
    const r = { id: yeniId(), taxpayerId: mk, status: 'kontrol', fis: normalize({}), raw: '', note: '', created: new Date().toISOString(), source: 'manuel', hasPhoto: false };
    await kayitYaz(r);
    D.detayListe = [r.id];
    detayAc(r.id);
  });
  $('#btnKuyrukDurdur').addEventListener('click', () => {
    D.kuyrukDurdu = !D.kuyrukDurdu;
    if (D.kuyrukDurdu) bildir('Sıradaki fişten sonra duraklatılacak.'); else kuyrukCalistir();
    kuyrukCiz();
  });
  $('#kuyruk').addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (b) { D.detayListe = [b.dataset.id]; detayAc(b.dataset.id); } });

  // liste
  $('#durumFiltre').addEventListener('click', e => {
    const c = e.target.closest('.cip'); if (!c) return;
    $$('#durumFiltre .cip').forEach(x => x.classList.toggle('secili', x === c));
    D.filtre.durum = c.dataset.durum; D.gosterilen = SAYFA; listeCiz();
  });
  $('#ara').addEventListener('input', e => { D.filtre.ara = e.target.value; D.gosterilen = SAYFA; listeCiz(); });
  $('#basTarih').addEventListener('change', e => { D.filtre.bas = e.target.value; listeCiz(); });
  $('#bitTarih').addEventListener('change', e => { D.filtre.bit = e.target.value; listeCiz(); });
  $('#btnDahaFazla').addEventListener('click', () => { D.gosterilen += SAYFA; listeCiz(); });
  $('#fisListesi').addEventListener('click', e => { const b = e.target.closest('.fis'); if (b) detayAc(b.dataset.id); });
  $('#btnTopluOnay').addEventListener('click', () => uyarisizlariOnayla(filtrelenmis()));
  $('#seriTablo').addEventListener('click', e => {
    const b = e.target.closest('[data-seri-id]');
    if (!b) return;
    D.detayListe = sonPartiKayitlari().map(r => r.id);
    detayAc(b.dataset.seriId);
  });
  $('#btnSeriTekrar').addEventListener('click', async () => {
    const uygun = sonPartiKayitlari().filter(r => r.hasPhoto && ['kontrol', 'okunamadi'].includes(r.status));
    if (!uygun.length) return;
    if (!await onayla(`${uygun.length} fiş yeniden okunacak; bu fişlerdeki elle düzeltmeler değişebilir. Devam edilsin mi?`)) return;
    for (const r of uygun) {
      const g = D.kayitlar.find(x => x.id === r.id);
      if (g && ['kontrol', 'okunamadi'].includes(g.status)) await kayitYaz({ ...g, okuyucu:$('#motor').value, status: 'bekliyor', ocrNot: '' });
    }
    listeCiz(); kuyrukCiz(); kuyrukCalistir();
  });
  $('#btnSeriTopluOnay').addEventListener('click', () => uyarisizlariOnayla(sonPartiKayitlari()));
  $('#btnAktar').addEventListener('click', () => aktarAc());
  $('#btnSonSeri').addEventListener('click', () => {
    ekran('ekle');
    $('#seriSonuc').scrollIntoView({ block: 'start' });
  });
  $('#btnSeriAktar').addEventListener('click', () => {
    const son = sonPartiKayitlari();
    if (!son.length) return;
    aktarAc(son);
    $('#lucaOnizleme').hidden = false;
    lucaOnizlemeCiz();
  });

  // detay
  $('#gorselKutu').addEventListener('click', () => $('#gorselKutu').classList.toggle('buyuk'));
  $('#btnOrijinal').addEventListener('click', async () => {
    const r=D.kayitlar.find(x=>x.id===D.detayId);
    if (!r) return;
    const orijinal=!D.orijinalGoster;
    const blob=orijinal?await fotoGetir(r,'full'):await store.fotoOku(r.id,'crop');
    if (!blob || D.detayId!==r.id) return;
    if (detayURL) URL.revokeObjectURL(detayURL);
    D.orijinalGoster=orijinal;
    detayURL=URL.createObjectURL(blob); $('#detayGorsel').src=detayURL;
    $('#btnOrijinal').textContent=orijinal?'Düzeltilmiş görüntüyü göster':'Orijinal fotoğrafı göster';
  });
  $('#fisFormu').addEventListener('input', formDogrula);
  $('#fisFormu').addEventListener('change', formDogrula);
  $('#fisFormu').addEventListener('focusout', e => {
    const el = e.target;
    if (el.matches('[name=total],[name=vat],[name=kv],[data-k=base],[data-k=vat]') && el.value) { const k = kurus(el.value); if (k !== null) el.value = tl(k); }
    if (el.matches('[name=vkn]')) el.value = el.value.replace(/\D/g, '');
  });
  $('#btnKdvEkle').addEventListener('click', () => { $('#kdvSatirlari').insertAdjacentHTML('beforeend', kdvHtml()); formDogrula(); });
  $('#btnKdvTek').addEventListener('click', () => {
    const f = formdanFis();
    if (f.totalCents === null || f.vatCents === null) return bildir('Önce toplam ve KDV tutarını girin.');
    const net = f.totalCents - (f.kvCents || 0);
    const r = tekOranBul(net, f.vatCents, f.date);
    if (r === null) return bildir('Toplam ve KDV tek bir orana uymuyor; satırları elle girin.', 3500);
    $('#kdvSatirlari').innerHTML = kdvHtml({ rate: r, baseCents: net - f.vatCents, vatCents: f.vatCents });
    formDogrula();
  });
  $('#kdvSatirlari').addEventListener('click', e => { if (e.target.closest('.kdv-sil')) { e.target.closest('.kdv').remove(); formDogrula(); } });
  $('#btnMetindenCikar').addEventListener('click', () => {
    const F = $('#fisFormu');
    const p = normalize(metindenAyristir(F.raw.value));
    const r = D.kayitlar.find(x => x.id === D.detayId);
    detayDoldur({ ...r, taxpayerId: F.taxpayerId.value, fis: p, raw: F.raw.value, note: F.note.value, expenseAccount: F.expenseAccount.value });
    bildir('Alanlar metinden yeniden çıkarıldı. Kaydetmeyi unutmayın.');
  });
  $('#fisFormu').addEventListener('submit', async e => {
    e.preventDefault();
    if (!await detayKaydet(true)) return;
    const i = D.detayListe.indexOf(D.detayId);
    const s = D.detayListe.slice(i + 1).find(id => D.kayitlar.find(r => r.id === id)?.status === 'kontrol');
    if (s) detayAc(s); else detayKapat();
  });
  $('#btnKaydet').addEventListener('click', async () => { if (await detayKaydet(false)) detayDoldur(D.kayitlar.find(r => r.id === D.detayId)); });
  $('#btnYenidenOku').addEventListener('click', async () => {
    const r = D.kayitlar.find(x => x.id === D.detayId);
    if (!r) return;
    if (!await onayla('Fiş yeniden okunacak; bu fişteki düzeltmeleriniz silinir. Devam edilsin mi?')) return;
    await kayitYaz({ ...r, okuyucu:$('#motor').value, status: 'bekliyor', ocrNot: '' });
    detayDoldur(D.kayitlar.find(x => x.id === r.id));
    kuyrukCalistir();
  });
  $('#btnFisSil').addEventListener('click', async () => {
    if (!await onayla('Bu fiş ve fotoğrafı kalıcı olarak silinsin mi?', 'Sil')) return;
    const id = D.detayId;
    await kayitSilFotoKoru(id);
    if (kucukURL.has(id)) { URL.revokeObjectURL(kucukURL.get(id)); kucukURL.delete(id); }
    detayKapat(); bildir('Silindi.');
  });
  $('#btnOnceki').addEventListener('click', () => komsu(-1));
  $('#btnSonraki').addEventListener('click', () => komsu(1));
  $$('[data-kapat]').forEach(b => b.addEventListener('click', () => {
    const s = b.closest('.sayfa');
    if (s.id === 'detay') detayKapat(); else s.hidden = true;
  }));

  // mükellef
  $('#btnYeniMukellef').addEventListener('click', () => mukellefAc(null));
  $('#mukellefListesi').addEventListener('click', e => { const b = e.target.closest('.mk'); if (b) mukellefAc(b.dataset.id); });
  $('#mukellefFormu').vkn.addEventListener('input', mVkn);
  $('#mukellefFormu').addEventListener('submit', async e => {
    e.preventDefault();
    const F = e.target;
    const name = F.name.value.trim();
    if (!name) return bildir('Ünvan gerekli.');
    const vkn = F.vkn.value.replace(/\D/g, '');
    const cakisma = D.mukellefler.find(m => m.id !== D.mukellefId && (nsade(m.name) === nsade(name) || (vkn && m.vkn === vkn)));
    if (cakisma) return bildir(`Bu ünvan veya VKN zaten kayıtlı: ${cakisma.name}`, 4000);
    if (vkn && !vergiNoGecerli(vkn) && !await onayla('VKN/TCKN kontrol hanesi tutmuyor. Yine de kaydedilsin mi?')) return;
    const eski = mukellef(D.mukellefId);
    const m = { ...(eski || { id: yeniId(), created: new Date().toISOString() }), name, vkn, note: F.note.value.trim(), updated: Date.now(),
      accounts: Object.fromEntries(['gider', 'kasa', 'kart', 'kdv', 'kdv1', 'kdv10', 'kdv20', 'kv'].map(k => [k, F[k].value.trim()]).filter(([, v]) => v)),
      accountNames: hesapAdlariOku(F.hesapAdlari.value) };
    await store.yaz('mukellefler', m);
    if (eski) Object.assign(eski, m); else D.mukellefler.push(m);
    D.mukellefler.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    if (!eski && !D.ayar.aktifMukellef) await ayarYaz({ aktifMukellef: m.id });
    $('#mukellefSayfa').hidden = true;
    mukellefleriCiz(); listeCiz(); bildir('Mükellef kaydedildi.');
  });
  $('#btnMukellefSil').addEventListener('click', async () => {
    const id = D.mukellefId;
    const n = D.kayitlar.filter(r => r.taxpayerId === id).length;
    if (n) return bildir(`Bu mükellefe ait ${n} fiş var. Önce fişleri silin ya da başka mükellefe taşıyın.`, 4500);
    if (!await onayla('Mükellef silinsin mi?', 'Sil')) return;
    await store.sil('mukellefler', id);
    D.mukellefler = D.mukellefler.filter(m => m.id !== id);
    $('#mukellefSayfa').hidden = true; mukellefleriCiz();
  });

  // dışa aktarma
  $('#aktarFormu').addEventListener('change', aktarBilgi);
  $('#btnExcel').addEventListener('click', async () => {
    const l = aktarKayitlari(); if (!l.length) return bildir('Aktarılacak fiş yok.');
    const m = mukellef($('#aktarFormu').taxpayerId.value);
    await paylas([new File([excelOlustur(l, D.mukellefler)], dosyaAdi('Fisler', m, 'xlsx'), { type: XLSX })]);
  });
  $('#btnCsv').addEventListener('click', async () => {
    const l = aktarKayitlari(); if (!l.length) return bildir('Aktarılacak fiş yok.');
    const m = mukellef($('#aktarFormu').taxpayerId.value);
    await paylas([new File([csvOlustur(l, mukellefAdi)], dosyaAdi('Fisler', m, 'csv'), { type: 'text/csv;charset=utf-8' })]);
  });
  $('#btnLuca').addEventListener('click', async () => {
    const m = mukellef($('#aktarFormu').taxpayerId.value);
    if (!m) return;
    try {
      const s = lucaOlustur(aktarKayitlari(true), m, D.ayar.luca, D.ayar.lucaNo || 1);
      $('#lucaRapor').innerHTML = (s.dahil.length ? `<div class="u u-tamam">${s.dahil.length} fiş → ${s.fisSayisi} muhasebe fişi, ${s.satirSayisi} satır${s.dosyalar.length > 1 ? `, ${s.dosyalar.length} dosya (LUCA bir yüklemede en çok 50 fiş alır; dosyaları sırayla aktarın)` : ''}.</div>` : '') +
        lucaHaricHtml(s.haric);
      if (!s.dosya) return bildir('Aktarılabilecek onaylı ve hatasız fiş yok.', 3500);
      const ad = dosyaAdi('LUCA', m, 'xlsx');
      await paylas(s.dosyalar.map((d, i) => new File([d.dosya], s.dosyalar.length > 1 ? ad.replace(/\.xlsx$/, `_${i + 1}_fis${d.ilkNo}-${d.sonNo}.xlsx`) : ad, { type: XLSX })));
      if (await onayla(`Sonraki muhasebe fiş numarası ${s.sonrakiNo} olarak kaydedilsin mi?\n(LUCA'ya aktarmadıysanız "Vazgeç" deyin.)`, 'Kaydet')) await ayarYaz({ lucaNo: s.sonrakiNo });
    } catch (e) { bildir(e.message, 5000); }
  });

  // LUCA şablonu
  $('#btnLucaSablon').addEventListener('click', lucaSayfaAc);
  $('#btnSablonYukle').addEventListener('click', () => $('#sablonDosya').click());
  $('#sablonDosya').addEventListener('change', async e => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try {
      const { basliklar, ornek } = await xlsxBasliklar(new Uint8Array(await f.arrayBuffer()));
      D.lucaTaslak = { ...ORNEK_SABLON, kaynak: `${f.name} (${new Date().toLocaleDateString('tr-TR')})`, onay: null,
        kolonlar: basliklar.map((b, i) => ({ baslik: b || `(Sütun ${i + 1})`, alan: alanOner(b), ornek: ornek[i] || '' })) };
      lucaCiz();
      bildir(`${basliklar.length} sütun okundu. Eşleştirmeleri kontrol edip kaydedin.`, 4000);
    } catch (er) { bildir(er.message, 5000); }
  });
  $('#btnSablonOrnek').addEventListener('click', () => { D.lucaTaslak = structuredClone(ORNEK_SABLON); lucaCiz(); });
  $('#btnSablonEkran').addEventListener('click', () => { D.lucaTaslak = structuredClone(LUCA_EKRAN_SABLONU); lucaCiz(); bildir('LUCA Fiş Detayı düzeni yüklendi. Kaydedip bir test aktarımıyla doğrulayın.', 4000); });
  $('#btnLucaOnizle').addEventListener('click', () => {
    const el = $('#lucaOnizleme');
    el.hidden = !el.hidden;
    if (!el.hidden) { lucaOnizlemeCiz(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  $('#btnSablonKaydet').addEventListener('click', async () => { await lucaKaydet(false); bildir('Eşleştirme kaydedildi.'); });
  $('#btnTestDosya').addEventListener('click', async () => {
    const s = lucaTaslakOku();
    const r = D.kayitlar.find(k => k.status === 'onaylandi' && (!D.ayar.aktifMukellef || k.taxpayerId === D.ayar.aktifMukellef) && !hataVar(dogrula(k.fis)));
    if (!r) return bildir('Test için onaylı ve hatasız en az bir fiş gerekli.', 3500);
    try {
      const t = lucaOlustur([r], mukellef(r.taxpayerId), { ...s, onay: { tarih: 'test', not: 'test' } }, 999999);
      if (!t.dosya) return bildir(t.haric[0]?.neden || 'Test dosyası üretilemedi.', 4000);
      await paylas([new File([t.dosya], dosyaAdi('LUCA_TEST', mukellef(r.taxpayerId), 'xlsx'), { type: XLSX })]);
      bildir('Test dosyası fiş no 999999 ile üretildi. LUCA\'ya aktarıp kontrol edin, sonra test kaydını silin.', 6000);
    } catch (er) { bildir(er.message, 5000); }
  });
  $('#btnSablonOnayla').addEventListener('click', async () => {
    const s = lucaTaslakOku();
    const kolonKontrol = sablonDurumu({ ...s, onay: { tarih: 'x', not: 'x' } });
    if (!kolonKontrol.hazir) return bildir(kolonKontrol.neden, 4000);
    if (!$('#sablonOnayKutu').checked) return bildir('Önce test aktarımını yaptığınızı işaretleyin.', 3500);
    const not = $('#sablonOnayNot').value.trim();
    if (not.length < 5) return bildir('Kısa bir kontrol notu yazın (kim, ne zaman test etti).', 3500);
    s.onay = { tarih: new Date().toISOString(), not };
    await lucaKaydet(true);
    bildir('Şablon onaylandı.');
  });
  $('#btnSablonOnayKaldir').addEventListener('click', async () => { D.lucaTaslak.onay = null; await lucaKaydet(true); });

  // ayarlar
  $('#guvenlikButonlar').addEventListener('click', async e => {
    const id = e.target.id;
    if (id === 'btnSifreAc') {
      const v = await sor({ baslik: 'Şifrelemeyi aç', mesaj: 'Uygulama her açılışta bu parolayı soracak. Parola unutulursa veriler kurtarılamaz; önce yedek almanız önerilir.',
        alanlar: [{ ad: 'p1', etiket: 'Yeni parola', tip: 'password' }, { ad: 'p2', etiket: 'Parola (tekrar)', tip: 'password' }], evet: 'Şifrele',
        dogrula: v => parolaZayif(v.p1) || (v.p1 !== v.p2 ? 'Parolalar aynı değil.' : '') });
      if (!v) return;
      D.kuyrukDurdu = true;
      bildir('Veriler şifreleniyor…', 60000);
      try {
        await store.sifrelemeyiAc(v.p1, m => bildir('Şifreleniyor: ' + m, 60000));
        if (D.v01Var && await onayla('v0.1 sürümünden kalan şifresiz eski veriler cihazda duruyor. Silinsin mi? (Veriler zaten yeni sürüme aktarıldı.)', 'Sil')) { await store.v01Sil(); D.v01Var = false; }
        bildir('Şifreleme açıldı.');
      } catch (er) { bildir('Şifrelenemedi: ' + er.message, 5000); }
      D.kuyrukDurdu = false;
      hepsiniCiz(); kuyrukCalistir();
    }
    if (id === 'btnParolaDegistir') {
      const v = await sor({ baslik: 'Parolayı değiştir', alanlar: [{ ad: 'e', etiket: 'Mevcut parola', tip: 'password' }, { ad: 'p1', etiket: 'Yeni parola', tip: 'password' }, { ad: 'p2', etiket: 'Yeni parola (tekrar)', tip: 'password' }],
        dogrula: v => parolaZayif(v.p1) || (v.p1 !== v.p2 ? 'Parolalar aynı değil.' : '') });
      if (!v) return;
      try { await store.parolaDegistir(v.e, v.p1); bildir('Parola değiştirildi.'); } catch (er) { bildir(er.message, 4000); }
    }
    if (id === 'btnSifreKapat') {
      const v = await sor({ baslik: 'Şifrelemeyi kapat', mesaj: 'Veriler şifresiz hale getirilecek.', alanlar: [{ ad: 'p', etiket: 'Parola', tip: 'password' }], evet: 'Kapat' });
      if (!v) return;
      D.kuyrukDurdu = true;
      try { await store.sifrelemeyiKapat(v.p, m => bildir('Çözülüyor: ' + m, 60000)); bildir('Şifreleme kapatıldı.'); }
      catch (er) { bildir(er.message, 4000); }
      D.kuyrukDurdu = false;
      hepsiniCiz(); kuyrukCalistir();
    }
  });
  $('#kilitSuresi').addEventListener('change', e => ayarYaz({ kilitDk: Number(e.target.value) }));
  $('#otomatikOnay').addEventListener('change', e => ayarYaz({ otomatikOnay: e.target.checked }));
  $('#otomatikPdf').addEventListener('change', e => ayarYaz({ otomatikPdf: e.target.checked }));
  $('#btnOcrHazirla').addEventListener('click', async () => {
    bildir('OCR dosyaları indiriliyor…', 60000);
    try { await ocr.hazirla(); bildir('OCR çevrimdışı kullanıma hazır.'); } catch (er) { bildir('İndirilemedi: ' + er.message, 5000); }
  });
  $('#btnYedekAl').addEventListener('click', yedekAl);
  $('#btnYedekYukle').addEventListener('click', () => $('#yedekDosya').click());
  $('#yedekDosya').addEventListener('change', e => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) yedekYukle(f); });
  $('#btnV01Sil').addEventListener('click', async () => {
    if (!await onayla('Eski v0.1 veritabanı silinecek. Fişler yeni sürüme aktarıldığı için kaybolmaz. Devam edilsin mi?', 'Sil')) return;
    await store.v01Sil(); D.v01Var = false; ayarlarCiz(); bildir('Eski veri silindi.');
  });
  $('#bantlar').addEventListener('click', async e => {
    const b = e.target.closest('[data-bant]');
    if (b?.dataset.bant === 'pdf') { D.partiPdf = null; bantlariCiz(); return; }
    if (b) { await ayarYaz({ bantKapali: { ...(D.ayar.bantKapali || {}), [b.dataset.bant]: true } }); bantlariCiz(); }
    if (e.target.closest('[data-eylem=yedek]')) yedekAl();
    if (e.target.closest('[data-eylem=pdf]') && D.partiPdf) paylas([D.partiPdf]);
  });

  // otomatik kilit ve kuyruğu sürdürme
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { kameraKapat(); gizlenmeZamani = Date.now(); return; }
    if (store.sifreli() && !store.kilitli() && gizlenmeZamani && Date.now() - gizlenmeZamani > (D.ayar.kilitDk || 5) * 60000) { kilitle(); return; }
    kuyrukCalistir();
  });
  window.addEventListener('online', kuyrukCalistir);
}

/** Uygulama okurken kapandıysa yarım kalan fişleri sıraya geri alır */
async function yarimKalanlar() {
  for (const r of D.kayitlar.filter(x => x.status === 'okunuyor')) { r.status = 'bekliyor'; await kayitYaz(r); }
}

// ------------------------------------------------------------------ başlangıç
async function baslat() {
  bagla();
  try {
    await store.baslat();
    D.ayar = { kilitDk: 5, psm: 6, lucaNo: 1, luca: null, bantKapali: {}, ...(await store.metaOku('ayarlar') || {}) };
  } catch (e) {
    document.body.insertAdjacentHTML('afterbegin', `<div class="bant hata"><span>Yerel arşiv açılamadı: ${esc(e.message)} Safari'yi gizli sekme dışında açın.</span></div>`);
    return;
  }
  if (!D.ayar.v05) { D.ayar.otomatikOnay = true; D.ayar.v05 = true; try { await store.metaYaz('ayarlar', D.ayar); } catch {} }
  if (store.kilitli()) {
    kilitEkrani(true);
    store.v01Oku().then(e => { D.v01Var = e.length > 0; });
  } else {
    await yukle();
    await v01Goc();
    await yarimKalanlar();
    hepsiniCiz();
    if (!D.mukellefler.length) ekran('mukellef');
    kuyrukCalistir();
  }
  store.kaliciIste();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache:'none' }).then(reg=>{
      const duyur=()=>bildir('Yeni sürüm hazır. Kaydedip tüm ALPELLO sekmelerini kapatın ve tekrar açın.',9000);
      if (reg.waiting) duyur();
      reg.addEventListener('updatefound',()=>{
        const worker=reg.installing;
        worker?.addEventListener('statechange',()=>{
          if (worker.state==='installed' && navigator.serviceWorker.controller) duyur();
        });
      });
      document.addEventListener('visibilitychange',()=>{
        if (!document.hidden) reg.update().catch(()=>{});
      });
    }).catch(()=>bildir('Çevrimdışı güncelleme denetlenemedi.'));
  }
}

baslat();
