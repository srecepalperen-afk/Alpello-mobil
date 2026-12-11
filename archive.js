// ALPELLO Mobil — A4 PDF fiş arşivi (harici servis yok)
// Fişler sütunlara yan yana yerleştirilir; en-boy oranı korunur. Sayfaya sığmayan uzun fiş küçültülmez,
// parçalara bölünüp sonraki sütun/sayfada devam eder. PDF sayfa sayfa yazılır; bellekte tek fiş görseli tutulur.

const A4 = { w: 210, h: 297 };
const enc = new TextEncoder();
const pt = mm => (mm * 72 / 25.4).toFixed(2);
const kisalt = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\\$/, '') + '.' : s);

/** PDF metni için Türkçe karakterleri sadeleştirir (standart Helvetica yazı tipi) */
export function asciiMetin(s) {
  return String(s || '').replace(/[ğĞ]/g, c => (c === 'ğ' ? 'g' : 'G')).replace(/[şŞ]/g, c => (c === 'ş' ? 's' : 'S'))
    .replace(/ı/g, 'i').replace(/İ/g, 'I').replace(/[çÇ]/g, c => (c === 'ç' ? 'c' : 'C')).replace(/[öÖ]/g, c => (c === 'ö' ? 'o' : 'O'))
    .replace(/[üÜ]/g, c => (c === 'ü' ? 'u' : 'U')).replace(/[^\x20-\x7E]/g, '').replace(/[\\()]/g, m => '\\' + m);
}

/**
 * Sütun yerleşimi (saf hesap; testlerde doğrudan sınanır).
 * @param {number} sutun 2 ya da 3
 * @returns {{ sutunGenislik, enfazlaYukseklik, yerlestir(yukseklikMm, baslikli) → {sayfa, x, y} }}
 */
export function yerlesimMotoru({ sutun = 3, kenar = 8, aralik = 4, baslik = 4 } = {}) {
  const sutunGenislik = (A4.w - 2 * kenar - (sutun - 1) * aralik) / sutun;
  const enfazlaYukseklik = A4.h - 2 * kenar;
  let sayfa = 0, boy = new Array(sutun).fill(0);
  return {
    sutunGenislik, enfazlaYukseklik, baslik,
    /** Fişler yan yana dizilir: her parça o an en kısa sütuna konur; sığmazsa yeni sayfa açılır */
    yerlestir(h, baslikli) {
      const gereken = h + (baslikli ? baslik : 0);
      let kol = boy.indexOf(Math.min(...boy));
      if (boy[kol] > 0 && boy[kol] + gereken > enfazlaYukseklik + 1e-6) { sayfa++; boy = boy.map(() => 0); kol = 0; }
      const y = boy[kol];
      boy[kol] = y + gereken + aralik;
      return { sayfa, x: kenar + kol * (sutunGenislik + aralik), y: kenar + y + (baslikli ? baslik : 0), baslikY: kenar + y };
    },
  };
}

/**
 * Uzun fişi sayfa yüksekliğine göre parçalara böler (piksel aralıkları). Parçalar 2 mm bindirmeli.
 * @returns {{ sy, sh }[]}
 */
export function parcala(pikselG, pikselY, sutunGenislik, enfazlaYukseklik, baslik) {
  const mmPx = sutunGenislik / pikselG;
  const ilk = Math.floor((enfazlaYukseklik - baslik) / mmPx);
  const sonraki = Math.floor(enfazlaYukseklik / mmPx), bindirme = Math.floor(2 / mmPx);
  if (pikselY <= ilk) return [{ sy: 0, sh: pikselY }];
  const out = [{ sy: 0, sh: ilk }];
  let sy = ilk - bindirme;
  while (sy < pikselY) { const sh = Math.min(sonraki, pikselY - sy); out.push({ sy, sh }); if (sy + sh >= pikselY) break; sy += sh - bindirme; }
  return out;
}

export class PdfYazici {
  constructor({ sutun = 3 } = {}) {
    this.motor = yerlesimMotoru({ sutun });
    this.parcalar = [];       // yazılmamış baytlar
    this.yigin = [];          // tamamlanmış Blob parçaları (belleği serbest bırakmak için)
    this.konum = 0;
    this.ofset = [];
    this.id = 4;              // 1 katalog, 2 sayfalar, 3 yazı tipi
    this.sayfalar = [];       // { id, icerik: string[], gorseller: string[] }
    this._yaz('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    this._nesne(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    this.adet = 0;
  }
  _yaz(v) {
    const b = typeof v === 'string' ? enc.encode(v) : v;
    this.parcalar.push(b); this.konum += b.length;
  }
  _nesne(id, sozluk, akis) {
    this.ofset[id] = this.konum;
    this._yaz(`${id} 0 obj\n${sozluk}`);
    if (akis) { this._yaz('\nstream\n'); this._yaz(akis); this._yaz('\nendstream'); }
    this._yaz('\nendobj\n');
  }
  _bosalt() {
    if (this.parcalar.length) { this.yigin.push(new Blob(this.parcalar)); this.parcalar = []; }
  }
  _sayfa(n) {
    while (this.sayfalar.length <= n) this.sayfalar.push({ id: this.id++, icerik: [], gorseller: [] });
    return this.sayfalar[n];
  }
  /** Tamamlanan sayfaları PDF'e yazar ve belleği boşaltır */
  _sayfalariYaz(sonaKadar) {
    for (const s of this.sayfalar) {
      if (s.yazildi || s.index > sonaKadar) continue;
      const icerik = enc.encode(s.icerik.join('\n'));
      const cid = this.id++;
      this._nesne(cid, `<< /Length ${icerik.length} >>`, icerik);
      this._nesne(s.id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(A4.w)} ${pt(A4.h)}] /Resources << /Font << /F1 3 0 R >> /XObject << ${s.gorseller.join(' ')} >> >> /Contents ${cid} 0 R >>`);
      s.yazildi = true; s.icerik = null;
    }
    this._bosalt();
  }
  /**
   * Bir fişi ekler. parcalar: [{ jpeg: Uint8Array, pw, ph }] (sütun genişliğine ölçeklenmiş JPEG parçaları)
   */
  ekle(parcalar, baslik) {
    parcalar.forEach((p, i) => {
      const hMm = this.motor.sutunGenislik * p.ph / p.pw;
      const yer = this.motor.yerlestir(hMm, i === 0);
      const s = this._sayfa(yer.sayfa);
      s.index = yer.sayfa;
      const gid = this.id++, ad = `/I${gid}`;
      this._nesne(gid, `<< /Type /XObject /Subtype /Image /Width ${p.pw} /Height ${p.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
      s.gorseller.push(`${ad} ${gid} 0 R`);
      s.icerik.push(`q ${pt(this.motor.sutunGenislik)} 0 0 ${pt(hMm)} ${pt(yer.x)} ${pt(A4.h - yer.y - hMm)} cm ${ad} Do Q`);
      s.icerik.push(`0.6 G 0.3 w ${pt(yer.x)} ${pt(A4.h - yer.y - hMm)} ${pt(this.motor.sutunGenislik)} ${pt(hMm)} re S`);
      const yazi = i === 0 ? baslik : `${baslik.split('  ')[0]} (devam ${i + 1}/${parcalar.length})`;
      if (i === 0 || parcalar.length > 1) {
        const by = i === 0 ? yer.baslikY + 3 : yer.y - 0.6;
        const sigan = Math.floor(this.motor.sutunGenislik / (i === 0 ? 1.25 : 0.95)); // Helvetica ortalama karakter genişliği (mm)
        s.icerik.push(`BT /F1 ${i === 0 ? 6.5 : 5} Tf 0 g ${pt(yer.x)} ${pt(A4.h - by)} Td (${kisalt(asciiMetin(yazi), sigan)}) Tj ET`);
      }
    });
    this.adet++;
    // Önceki sayfalar artık değişmez: yaz ve bellekten at
    const aktif = this.sayfalar.length - 1;
    this._sayfalariYaz(aktif - 1);
  }
  get sayfaSayisi() { return this.sayfalar.length; }
  /** @returns {Blob} */
  bitir() {
    if (!this.sayfalar.length) throw new Error('PDF\'e eklenecek fiş yok.');
    this._sayfalariYaz(Infinity);
    this._nesne(1, '<< /Type /Catalog /Pages 2 0 R >>');
    this._nesne(2, `<< /Type /Pages /Count ${this.sayfalar.length} /Kids [${this.sayfalar.map(s => s.id + ' 0 R').join(' ')}] >>`);
    const xref = this.konum;
    let x = `xref\n0 ${this.id}\n0000000000 65535 f \n`;
    for (let i = 1; i < this.id; i++) x += this.ofset[i] === undefined ? '0000000000 65535 f \n' : `${String(this.ofset[i]).padStart(10, '0')} 00000 n \n`;
    this._yaz(x + `trailer\n<< /Size ${this.id} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    this._bosalt();
    return new Blob(this.yigin, { type: 'application/pdf' });
  }
}
