// ALPELLO Mobil — cihaz içi veri deposu (IndexedDB) ve şifreli kasa
// Depolar: meta (ayarlar, kasa), kayitlar (fişler), fotolar (fiş görselleri), mukellefler
// Şifreleme açıksa kayıtlar ve fotoğraflar AES-GCM ile şifrelenmiş saklanır.
import * as K from './crypto.js';

const DB_ADI = 'alpello-v2';
const DB_SURUM = 1;
let dbP = null;
let anahtar = null;
let kasa = null;
/** Saklanan görsel türleri: orijinal (full), küçük resim (thumb), kırpılmış/düzeltilmiş (crop) */
export const FOTO_TURLERI = ['full', 'thumb', 'crop'];

function ac() {
  if (dbP) return dbP;
  dbP = new Promise((res, rej) => {
    const r = indexedDB.open(DB_ADI, DB_SURUM);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const [ad, anahtarYolu] of [['meta', 'k'], ['kayitlar', 'id'], ['fotolar', 'id'], ['mukellefler', 'id']]) {
        if (!db.objectStoreNames.contains(ad)) db.createObjectStore(ad, { keyPath: anahtarYolu });
      }
    };
    r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbP = null; }; res(db); };
    r.onerror = () => { dbP = null; rej(r.error || new Error('Veritabanı açılamadı.')); };
    r.onblocked = () => rej(new Error('Uygulama başka bir sekmede açık. Diğer sekmeleri kapatın.'));
  });
  return dbP;
}

const istek = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** Tek bir işlemde (transaction) çalıştırır; fn içinde await KULLANILMAMALI (işlem kendiliğinden kapanır). */
async function islem(depolar, mod, fn) {
  const db = await ac();
  return new Promise((res, rej) => {
    const t = db.transaction(depolar, mod);
    const s = Object.fromEntries([].concat(depolar).map(d => [d, t.objectStore(d)]));
    let sonuc;
    try { sonuc = fn(s); } catch (e) { t.abort(); rej(e); return; }
    t.oncomplete = async () => res(sonuc instanceof IDBRequest ? sonuc.result : sonuc);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Kayıt yapılamadı (depolama alanı dolmuş olabilir).'));
  });
}

// ------------------------------------------------------------------ Meta / ayarlar (şifresiz)
export const metaOku = async k => (await islem('meta', 'readonly', s => s.meta.get(k)))?.v;
export const metaYaz = (k, v) => islem('meta', 'readwrite', s => { s.meta.put({ k, v }); });

// ------------------------------------------------------------------ Kasa durumu
export async function baslat() {
  await ac();
  kasa = (await metaOku('kasa')) || null;
  return { sifreli: !!kasa };
}
export const sifreli = () => !!kasa;
export const kilitli = () => !!kasa && !anahtar;
export function kilitle() { anahtar = null; }
export async function kilidiAc(parola) {
  anahtar = await K.kasaAc(kasa, parola);
  await sifrelemeTamamla();
}
function kilitKontrol() {
  if (kilitli()) throw new Error('Uygulama kilitli. Önce parolayla açın.');
}

// ------------------------------------------------------------------ Zarf (şifreli/şifresiz kayıt)
async function paketle(depo, obj, a = anahtar, sifreliMi = !!kasa) {
  if (!sifreliMi) return { id: obj.id, d: obj };
  if (!a) throw new Error('Uygulama kilitli.');
  return { id: obj.id, e: await K.sifreleJSON(a, obj, depo + ':' + obj.id) };
}
async function paketAc(depo, kayit) {
  if (kayit.d) return kayit.d;
  kilitKontrol();
  return K.cozJSON(anahtar, kayit.e, depo + ':' + kayit.id);
}
async function blobPaketle(id, tur, blob, a = anahtar, sifreliMi = !!kasa) {
  if (!blob) return null;
  if (!sifreliMi) return blob;
  const b = await K.sifrele(a, new Uint8Array(await blob.arrayBuffer()), `foto:${id}:${tur}`);
  return { iv: b.iv, ct: b.ct, type: blob.type || 'image/jpeg' };
}
async function blobAc(id, tur, p) {
  if (!p) return null;
  if (p instanceof Blob) return p;
  kilitKontrol();
  return new Blob([await K.coz(anahtar, p, `foto:${id}:${tur}`)], { type: p.type || 'image/jpeg' });
}

// ------------------------------------------------------------------ Kayıtlar ve mükellefler
export async function hepsi(depo) {
  const ham = await islem(depo, 'readonly', s => s[depo].getAll());
  const out = [];
  for (const k of ham) out.push(await paketAc(depo, k));
  return out;
}
export async function oku(depo, id) {
  const k = await islem(depo, 'readonly', s => s[depo].get(id));
  return k ? paketAc(depo, k) : null;
}
export async function yaz(depo, obj) {
  const p = await paketle(depo, obj);
  await islem(depo, 'readwrite', s => { s[depo].put(p); });
}
export async function topluYaz(depo, liste) {
  const paketler = [];
  for (const o of liste) paketler.push(await paketle(depo, o));
  await islem(depo, 'readwrite', s => { for (const p of paketler) s[depo].put(p); });
}
export const sil = (depo, id) => islem(depo, 'readwrite', s => { s[depo].delete(id); });

/** Fiş kaydı ve fotoğrafını tek işlemde yazar (yarım kayıt oluşmaz) */
export async function kayitVeFotoYaz(kayit, foto) {
  const p = await paketle('kayitlar', kayit);
  const f = foto ? { id: kayit.id, full: await blobPaketle(kayit.id, 'full', foto.full), thumb: await blobPaketle(kayit.id, 'thumb', foto.thumb) } : null;
  await islem(['kayitlar', 'fotolar'], 'readwrite', s => { s.kayitlar.put(p); if (f) s.fotolar.put(f); });
}
export const kayitSil = id => islem(['kayitlar', 'fotolar'], 'readwrite', s => { s.kayitlar.delete(id); s.fotolar.delete(id); });

/** Yedekten gelen tek bir görseli (tam boy ya da küçük) mevcut kayda ekler */
export async function fotoParcaYaz(id, tur, blob) {
  const mevcut = await islem('fotolar', 'readonly', s => s.fotolar.get(id));
  const p = await blobPaketle(id, tur, blob);
  const yeni = { ...(mevcut || {}), id, [tur]: p };
  await islem('fotolar', 'readwrite', s => { s.fotolar.put(yeni); });
}

export async function fotoOku(id, tur = 'full') {
  const f = await islem('fotolar', 'readonly', s => s.fotolar.get(id));
  return f ? blobAc(id, tur, f[tur]) : null;
}

// ------------------------------------------------------------------ Şifrelemeyi açma / kapama
export async function sifrelemeyiAc(parola, ilerleme = () => {}) {
  if (kasa) throw new Error('Şifreleme zaten açık.');
  const { kasa: yeni, anahtar: a } = await K.kasaOlustur(parola);
  // Önce kasa yazılır; dönüşüm yarıda kalırsa bir sonraki kilit açılışında tamamlanır.
  await metaYaz('kasa', yeni);
  kasa = yeni; anahtar = a;
  await sifrelemeTamamla(ilerleme);
}

/** Şifresiz kalmış kayıt/fotoğraf varsa şifreler (yarıda kalmış dönüşümü tamamlar) */
async function sifrelemeTamamla(ilerleme = () => {}) {
  if (!kasa || !anahtar) return;
  for (const depo of ['mukellefler', 'kayitlar']) {
    const ham = await islem(depo, 'readonly', s => s[depo].getAll());
    const duz = ham.filter(k => k.d);
    for (let i = 0; i < duz.length; i += 50) {
      const grup = [];
      for (const k of duz.slice(i, i + 50)) grup.push(await paketle(depo, k.d));
      await islem(depo, 'readwrite', s => { for (const p of grup) s[depo].put(p); });
      ilerleme(`${depo}: ${Math.min(i + 50, duz.length)}/${duz.length}`);
    }
  }
  const idler = await islem('fotolar', 'readonly', s => s.fotolar.getAllKeys());
  let n = 0;
  for (const id of idler) {
    const f = await islem('fotolar', 'readonly', s => s.fotolar.get(id));
    const turler = FOTO_TURLERI.filter(t => f[t] instanceof Blob);
    if (!turler.length) continue;
    const yeni = { ...f };
    for (const t of turler) yeni[t] = await blobPaketle(id, t, f[t]);
    await islem('fotolar', 'readwrite', s => { s.fotolar.put(yeni); });
    if (++n % 10 === 0) ilerleme(`fotoğraflar: ${n}`);
  }
}

export async function sifrelemeyiKapat(parola, ilerleme = () => {}) {
  if (!kasa) return;
  anahtar = await K.kasaAc(kasa, parola);
  for (const depo of ['mukellefler', 'kayitlar']) {
    const ham = await islem(depo, 'readonly', s => s[depo].getAll());
    const sif = ham.filter(k => k.e);
    for (let i = 0; i < sif.length; i += 50) {
      const grup = [];
      for (const k of sif.slice(i, i + 50)) grup.push({ id: k.id, d: await paketAc(depo, k) });
      await islem(depo, 'readwrite', s => { for (const p of grup) s[depo].put(p); });
      ilerleme(`${depo}: ${Math.min(i + 50, sif.length)}/${sif.length}`);
    }
  }
  const idler = await islem('fotolar', 'readonly', s => s.fotolar.getAllKeys());
  for (const id of idler) {
    const f = await islem('fotolar', 'readonly', s => s.fotolar.get(id));
    const yeni = { id };
    for (const t of FOTO_TURLERI) if (f[t]) yeni[t] = await blobAc(id, t, f[t]);
    await islem('fotolar', 'readwrite', s => { s.fotolar.put(yeni); });
  }
  await islem('meta', 'readwrite', s => { s.meta.delete('kasa'); });
  kasa = null; anahtar = null;
}

export async function parolaDegistir(eski, yeni) {
  if (!kasa) throw new Error('Şifreleme kapalı.');
  const k = await K.kasaParolaDegistir(kasa, eski, yeni);
  await metaYaz('kasa', k);
  kasa = k;
}

// ------------------------------------------------------------------ v0.1 verisini içe alma
const V01_DB = 'alpello-mobile-v1';

/** v0.1 veritabanındaki fişleri okur (salt okunur; eski veritabanı silinmez) */
export function v01Oku() {
  return new Promise(res => {
    let yeniOlustu = false;
    const r = indexedDB.open(V01_DB);
    r.onupgradeneeded = () => { yeniOlustu = true; r.transaction.abort(); };
    r.onerror = () => { if (yeniOlustu) { try { indexedDB.deleteDatabase(V01_DB); } catch {} } res([]); };
    r.onsuccess = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('receipts')) { db.close(); res([]); return; }
      const g = db.transaction('receipts', 'readonly').objectStore('receipts').getAll();
      g.onsuccess = () => { db.close(); res(g.result || []); };
      g.onerror = () => { db.close(); res([]); };
    };
  });
}
export function v01Sil() {
  return new Promise(res => { const r = indexedDB.deleteDatabase(V01_DB); r.onsuccess = r.onerror = r.onblocked = () => res(); });
}

/** Depolama tahmini ve kalıcı depolama izni */
export async function depolamaBilgisi() {
  const out = { kullanim: null, kota: null, kalici: null };
  try { const e = await navigator.storage?.estimate?.(); out.kullanim = e?.usage ?? null; out.kota = e?.quota ?? null; } catch {}
  try { out.kalici = await navigator.storage?.persisted?.(); } catch {}
  return out;
}
export async function kaliciIste() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
