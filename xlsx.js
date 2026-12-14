// ALPELLO Mobil — bağımlılıksız .xlsx yazıcı ve başlık okuyucu
// Yazıcı: Excel / LUCA / Google E-Tablolar ile açılan gerçek OOXML dosyası üretir.
// Okuyucu: LUCA'nın verdiği şablon dosyasından sütun başlıklarını okur (DecompressionStream gerekir).

const enc = new TextEncoder();
const dec = new TextDecoder();

const kac = s => String(s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function kolonHarf(i) {
  let s = ''; i++;
  while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
  return s;
}
const seri = iso => {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
};

/** Kolon tipleri: 'metin' | 'tutar' (kuruş verilir, TL yazılır) | 'tarih' (ISO verilir) | 'sayi' */
function sayfaXml({ kolonlar, satirlar }) {
  const cols = kolonlar.map((k, i) => `<col min="${i + 1}" max="${i + 1}" width="${k.genislik || 14}" customWidth="1"/>`).join('');
  const rows = [`<row r="1">${kolonlar.map((k, i) => `<c r="${kolonHarf(i)}1" t="inlineStr" s="1"><is><t xml:space="preserve">${kac(k.baslik)}</t></is></c>`).join('')}</row>`];
  satirlar.forEach((satir, ri) => {
    const r = ri + 2;
    const c = kolonlar.map((k, ci) => {
      const ref = kolonHarf(ci) + r, v = satir[ci];
      if (v === null || v === undefined || v === '') return '';
      if (k.tip === 'tutar' && Number.isInteger(v)) return `<c r="${ref}" s="2"><v>${(v / 100).toFixed(2)}</v></c>`;
      if (k.tip === 'sayi' && Number.isFinite(+v)) return `<c r="${ref}"><v>${+v}</v></c>`;
      if (k.tip === 'tarih' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return `<c r="${ref}" s="3"><v>${seri(v)}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${kac(v)}</t></is></c>`;
    }).join('');
    rows.push(`<row r="${r}">${c}</row>`);
  });
  const son = kolonHarf(Math.max(kolonlar.length - 1, 0)) + (satirlar.length + 1);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${rows.join('')}</sheetData>${satirlar.length ? `<autoFilter ref="A1:${son}"/>` : ''}</worksheet>`;
}

const STIL = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** @returns {Uint8Array} */
export function xlsxOlustur(sayfalar) {
  const adlar = sayfalar.map((s, i) => (s.ad || `Sayfa${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  const d = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sayfalar.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${adlar.map((a, i) => `<sheet name="${kac(a)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sayfalar.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sayfalar.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STIL,
  };
  sayfalar.forEach((s, i) => { d[`xl/worksheets/sheet${i + 1}.xml`] = sayfaXml(s); });
  return zip(d);
}

// ---------------------------------------------------------------- ZIP (yazma: sıkıştırmasız)
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

function zip(dosyalar) {
  const parca = [], merkez = [];
  let ofs = 0;
  const n = new Date();
  const dt = ((n.getFullYear() - 1980) << 9) | ((n.getMonth() + 1) << 5) | n.getDate();
  const st = (n.getHours() << 11) | (n.getMinutes() << 5) | (n.getSeconds() >> 1);
  for (const [ad, ic] of Object.entries(dosyalar)) {
    const a = enc.encode(ad), v = typeof ic === 'string' ? enc.encode(ic) : ic, c = crc32(v);
    const y = new DataView(new ArrayBuffer(30));
    y.setUint32(0, 0x04034b50, true); y.setUint16(4, 20, true); y.setUint16(6, 0x0800, true);
    y.setUint16(10, st, true); y.setUint16(12, dt, true); y.setUint32(14, c, true);
    y.setUint32(18, v.length, true); y.setUint32(22, v.length, true); y.setUint16(26, a.length, true);
    parca.push(new Uint8Array(y.buffer), a, v);
    const m = new DataView(new ArrayBuffer(46));
    m.setUint32(0, 0x02014b50, true); m.setUint16(4, 20, true); m.setUint16(6, 20, true); m.setUint16(8, 0x0800, true);
    m.setUint16(12, st, true); m.setUint16(14, dt, true); m.setUint32(16, c, true);
    m.setUint32(20, v.length, true); m.setUint32(24, v.length, true); m.setUint16(28, a.length, true); m.setUint32(42, ofs, true);
    merkez.push(new Uint8Array(m.buffer), a);
    ofs += 30 + a.length + v.length;
  }
  const mb = merkez.reduce((t, x) => t + x.length, 0), adet = Object.keys(dosyalar).length;
  const s = new DataView(new ArrayBuffer(22));
  s.setUint32(0, 0x06054b50, true); s.setUint16(8, adet, true); s.setUint16(10, adet, true);
  s.setUint32(12, mb, true); s.setUint32(16, ofs, true);
  const hepsi = [...parca, ...merkez, new Uint8Array(s.buffer)];
  const out = new Uint8Array(hepsi.reduce((t, x) => t + x.length, 0));
  let p = 0; for (const h of hepsi) { out.set(h, p); p += h.length; }
  return out;
}

// ---------------------------------------------------------------- ZIP / XLSX okuma
async function inflate(bayt) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Bu tarayıcı sıkıştırılmış Excel dosyası açamıyor (iOS 16.4+ gerekir).');
  const ds = new DecompressionStream('deflate-raw');
  const akis = new Blob([bayt]).stream().pipeThrough(ds);
  const reader = akis.getReader(), chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 16000000) { await reader.cancel(); throw new Error('Excel sayfası çok büyük.'); }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function zipOku(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Dosya geçerli bir .xlsx değil. Eski .xls ise Excel\'de ".xlsx" olarak kaydedin.');
  const adet = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const girdiler = {};
  for (let i = 0; i < adet; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Bozuk .xlsx dosyası.');
    const yontem = dv.getUint16(p + 10, true), boy = dv.getUint32(p + 20, true);
    const al = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), yl = dv.getUint16(p + 32, true);
    const yerel = dv.getUint32(p + 42, true);
    const ad = dec.decode(buf.subarray(p + 46, p + 46 + al));
    girdiler[ad] = { yontem, boy, yerel };
    p += 46 + al + el + yl;
  }
  return async ad => {
    const g = girdiler[ad];
    if (!g) return null;
    const bas = g.yerel + 30 + dv.getUint16(g.yerel + 26, true) + dv.getUint16(g.yerel + 28, true);
    const ham = buf.subarray(bas, bas + g.boy);
    const v = g.yontem === 0 ? ham : g.yontem === 8 ? await inflate(ham) : null;
    if (!v) throw new Error('Desteklenmeyen sıkıştırma.');
    return dec.decode(v);
  };
}

const xmlCoz = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
const metinler = x => [...x.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => xmlCoz(m[1])).join('');

/**
 * İlk sayfanın ilk dolu satırını (başlıklar) ve sonraki satırı (örnek) okur.
 * @returns {{ basliklar: string[], ornek: string[] }}
 */
export async function xlsxBasliklar(buf, tumu = false) {
  const al = await zipOku(buf);
  const wb = await al('xl/workbook.xml');
  if (!wb) throw new Error('Excel çalışma kitabı bulunamadı.');
  if (tumu && /date1904="(1|true)"/.test(wb)) throw new Error("1904 tarih sistemi için CSV kullanın.");
  const ilkRid = (wb.match(/<sheet\b[^>]*r:id="([^"]+)"/) || [])[1];
  const rels = (await al('xl/_rels/workbook.xml.rels')) || '';
  let hedef = 'worksheets/sheet1.xml';
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    if (m[0].includes(`Id="${ilkRid}"`)) hedef = (m[0].match(/Target="([^"]+)"/) || [])[1] || hedef;
  }
  hedef = hedef.replace(/^\/?xl\//, '').replace(/^\//, '');
  const sayfa = await al('xl/' + hedef);
  if (!sayfa) throw new Error('İlk sayfa okunamadı.');
  const ss = await al('xl/sharedStrings.xml');
  const paylasilan = ss ? [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => metinler(m[1])) : [];
  const satirlar = [];
  for (const r of sayfa.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const hucre = [];
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const att = c[1], ic = c[2] || '';
      const ref = (att.match(/\br="([A-Z]+)\d+"/) || [])[1];
      const kol = ref ? [...ref].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : hucre.length;
      const tip = (att.match(/\bt="([^"]+)"/) || [])[1];
      let v = '';
      if (tip === 's') v = paylasilan[+((ic.match(/<v>([\s\S]*?)<\/v>/) || [])[1])] ?? '';
      else if (tip === 'inlineStr') v = metinler(ic);
      else v = xmlCoz((ic.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || '');
      if (kol > 16383 || (tumu && kol > 255)) throw new Error("Çok fazla sütun.");
      hucre[kol] = v.trim();
    }
    const dolu = Array.from(hucre, x => x || '');
    if (dolu.filter(Boolean).length) satirlar.push(dolu);
    if (satirlar.length > 1001) throw new Error("En çok 1000 belge yükleyin.");
    if (!tumu && satirlar.length >= 2) break;
  }
  if (!satirlar.length) throw new Error('Şablonda başlık satırı bulunamadı.');
  if (tumu) return satirlar;
  return { basliklar: satirlar[0], ornek: satirlar[1] || [] };
}
