// ALPELLO Mobil — şifreleme yardımcıları (Web Crypto API, AES-GCM 256 + PBKDF2-SHA256)
// Parola hiçbir yerde saklanmaz. Veri anahtarı (DEK) parolayla türetilen anahtarla (KEK) sarılır.

export const PBKDF2_TEKRAR = 600000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const rastgele = n => crypto.getRandomValues(new Uint8Array(n));

export function b64(u8) {
  let s = '';
  const a = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64coz(s) {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

/** Paroladan anahtar türetir (KEK) */
export async function parolaAnahtari(parola, tuz, tekrar = PBKDF2_TEKRAR) {
  if (!parola) throw new Error('Parola boş olamaz.');
  const temel = await crypto.subtle.importKey('raw', enc.encode(String(parola).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: tuz, iterations: tekrar, hash: 'SHA-256' },
    temel, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'],
  );
}

/** Yeni veri anahtarı üretir ve parolayla sarar. Dönen 'kasa' kaydı meta deposuna yazılır. */
export async function kasaOlustur(parola) {
  const tuz = rastgele(16);
  const kek = await parolaAnahtari(parola, tuz);
  const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const iv = rastgele(12);
  const sarili = await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv });
  const kullanim = await crypto.subtle.importKey('raw', await crypto.subtle.exportKey('raw', dek), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { kasa: { v: 1, kdf: 'PBKDF2-SHA256', tekrar: PBKDF2_TEKRAR, tuz: b64(tuz), iv: b64(iv), sarili: b64(new Uint8Array(sarili)) }, anahtar: kullanim };
}

/** Parolayla veri anahtarını açar; parola yanlışsa hata fırlatır */
export async function kasaAc(kasa, parola) {
  const kek = await parolaAnahtari(parola, b64coz(kasa.tuz), kasa.tekrar);
  try {
    return await crypto.subtle.unwrapKey('raw', b64coz(kasa.sarili), kek, { name: 'AES-GCM', iv: b64coz(kasa.iv) },
      { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  } catch {
    throw new Error('Parola yanlış.');
  }
}

/** Parola değiştirme: aynı veri anahtarı yeni parolayla yeniden sarılır (veriler yeniden şifrelenmez) */
export async function kasaParolaDegistir(kasa, eski, yeni) {
  const kekEski = await parolaAnahtari(eski, b64coz(kasa.tuz), kasa.tekrar);
  let dek;
  try {
    dek = await crypto.subtle.unwrapKey('raw', b64coz(kasa.sarili), kekEski, { name: 'AES-GCM', iv: b64coz(kasa.iv) },
      { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
  } catch { throw new Error('Mevcut parola yanlış.'); }
  const tuz = rastgele(16), iv = rastgele(12);
  const kek = await parolaAnahtari(yeni, tuz);
  const sarili = await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv });
  return { v: 1, kdf: 'PBKDF2-SHA256', tekrar: PBKDF2_TEKRAR, tuz: b64(tuz), iv: b64(iv), sarili: b64(new Uint8Array(sarili)) };
}

/** Bayt şifreleme. ek: kaydı bağlam bilgisine bağlar (kayıtların yer değiştirmesini engeller). */
export async function sifrele(anahtar, bayt, ek) {
  const iv = rastgele(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(ek || '') }, anahtar, bayt);
  return { iv, ct: new Uint8Array(ct) };
}
export async function coz(anahtar, { iv, ct }, ek) {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(ek || '') }, anahtar, ct));
  } catch {
    throw new Error('Şifre çözülemedi (yanlış parola ya da bozuk veri).');
  }
}
export const sifreleJSON = (a, obj, ek) => sifrele(a, enc.encode(JSON.stringify(obj)), ek);
export const cozJSON = async (a, kutu, ek) => JSON.parse(dec.decode(await coz(a, kutu, ek)));

/** Parola gücü için basit kontrol (en az 8 karakter, harf ve rakam) */
export function parolaZayif(p) {
  if (!p || p.length < 8) return 'Parola en az 8 karakter olmalı.';
  if (!/\p{L}/u.test(p) || !/\d/.test(p)) return 'Parola harf ve rakam içermeli.';
  return '';
}
