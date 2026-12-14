import {normalize, kurus, mukerrerBul} from './parser.js';
import {xlsxBasliklar} from './xlsx.js';

let token='';
export function anahtarAta(t) { token=t.trim(); }

export async function yerel(yol, dosya) {
  const headers={'X-Alpello':'1'};
  if (token) headers.Authorization='Bearer '+token;
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),yol==='check'?10000:315000);
  try {
    const r=await fetch('./api/'+yol,{method:'POST',headers,body:dosya,redirect:'error',
      cache:'no-store',signal:abort.signal});
    if (!r.headers.get('content-type')?.includes('application/json')) throw Error('ALPELLO sunucusu yanıt vermedi.');
    const data=await r.json();
    if (!r.ok) throw Object.assign(Error(data.error || 'İşlem tamamlanamadı.'),{status:r.status});
    return data;
  } finally { clearTimeout(timer); }
}

export function csv(s) {
  const lines = [], first = s.split(/\r?\n/,1)[0];
  const sep = first.includes(';') ? ';' : first.includes('\t') ? '\t' : ',';
  let row = [], field = '', quoted = false;
  for (let i=0; i<=s.length; i++) {
    const c = s[i] ?? '\n';
    if (c === '"') {
      if (quoted && s[i+1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === sep || c === '\n')) {
      row.push(field.trim()); field = '';
      if (row.length > 256) throw Error('Çok fazla sütun.');
      if (c === '\n') {
        if (row.some(Boolean)) lines.push(row);
        if (lines.length > 1001) throw Error('En çok 1000 belge yükleyin.');
        row = [];
      }
    } else field += c;
  }
  if (quoted) throw Error('CSV tırnakları kapanmamış.');
  return lines;
}

export async function tablo(file) {
  if (file.size > 8000000) throw Error('Dosya sınırı 8 MB.');
  if (/\.xlsx$/i.test(file.name)) return xlsxBasliklar(new Uint8Array(await file.arrayBuffer()), true);
  if (/\.xls$/i.test(file.name)) return yerel('xls',file);
  if (!/\.csv$/i.test(file.name)) throw Error('Excel veya CSV seçin.');
  const buf = await file.arrayBuffer();
  let s = new TextDecoder().decode(buf);
  if (s.includes('\uFFFD')) s = new TextDecoder('windows-1254').decode(buf);
  return csv(s);
}

const key = x => String(x).toLowerCase().replace(/ı/g,'i').normalize('NFD').replace(/[^a-z0-9]/g,'');
const fields = {
  merchant:['satici','saticiunvani','saticiadi','tedarikci','ticariunvan','magaza','firma','unvan','firmaadi','isyeri'],
  receiptNo:['fisno','fisnumarasi','belgeno','faturano','evrakno','belgenumarasi'],
  date:['tarih','fistarihi','belgetarihi','islemtarihi','faturatarihi'],
  vkn:['vkn','vergino','vergikimlikno','vkntckn','saticivkntckn','tckn'],
  total:['toplam','geneltoplam','toplamtl','tutar','toplamtutar','kdvdahiltutar','odenecektutar','geneltoplamtl','bruttutar'],
  vat:['kdv','kdvtl','kdvtoplam','toplamkdv','kdvtutari'],
  vat1:['kdv1'],vat10:['kdv10'],vat20:['kdv20'],
  base1:['matrah1'],base10:['matrah10'],base20:['matrah20'],
  kv:['konaklamav','konaklamavergisi','konaklamavtl'], payment:['odeme','odemesekli'],
  taxpayer:['mukellef'], taxId:['mukellefvkn']
};
function para(x) {
  if (x == null || x === '') return null;
  const s = String(x).trim().replace(/^₺\s*|\s*(TL|₺)$/gi,'');
  if (!/^(\d+([.,]\d{1,2})?|\d{1,3}(\.\d{3})+,\d{2})$/.test(s) || kurus(s) === null)
    throw Error('Tutar biçimi geçersiz');
  return kurus(s);
}
export function belge(x) {
  const totalCents=para(x.total), kvCents=para(x.kv);
  const vatLines=[1,10,20].map(rate=>({rate,baseCents:para(x['base'+rate]),vatCents:para(x['vat'+rate])}))
    .filter(line=>line.vatCents>0 || line.baseCents>0);
  const vatCents=para(x.vat) ?? (vatLines.length && vatLines.every(l=>l.vatCents!==null)
    ? vatLines.reduce((s,l)=>s+l.vatCents,0) : null);
  if (vatLines.length===1 && totalCents && vatCents!==null)
    vatLines[0].baseCents ??= totalCents-vatCents-(kvCents||0);
  return normalize({merchant:x.merchant,date:x.date,receiptNo:x.receiptNo,vkn:x.vkn,
    payment:x.payment,totalCents,vatCents,kvCents,vatLines});
}
export function sutunOner(header) {
  const cols = {};
  header.forEach((h,i)=>{
    const name = Object.keys(fields).find(f=>fields[f].includes(key(h)));
    if (!name) return;
    if (name in cols) { cols[name]=-1; return; }
    cols[name]=i;
  });
  return cols;
}
export const alanlar={merchant:'Satıcı',date:'Tarih',receiptNo:'Fiş no',vkn:'VKN / TCKN',total:'Genel toplam',
  vat:'KDV toplamı',payment:'Ödeme',kv:'Konaklama vergisi',taxpayer:'Mükellef',taxId:'Mükellef VKN',
  vat1:'KDV %1',vat10:'KDV %10',vat20:'KDV %20',base1:'Matrah %1',base10:'Matrah %10',base20:'Matrah %20'};

export function hazirla([header=[],...rows], mk, existing, cols=sutunOner(header)) {
  const indexes=Object.values(cols);
  if (indexes.some(i=>!Number.isInteger(i)||i<0||i>=header.length)||new Set(indexes).size!==indexes.length)
    throw Error('Her alan için ayrı bir sütun seçin. Çakışan başlıkları eşleştirin.');
  if (!('date' in cols && 'total' in cols && ('merchant' in cols || 'vkn' in cols)))
    throw Error('İlk satırda tarih, toplam ve satıcı veya VKN başlığı olmalı.');
  const accepted=[], skipped=[], known=[...existing];
  rows.forEach((row,i)=>{
    try {
      if (row.length > header.length && row.slice(header.length).some(Boolean)) throw Error('Fazla hücre');
      const x=Object.fromEntries(Object.entries(cols).map(([f,j])=>[f,row[j] || '']));
      if ((x.taxpayer && key(x.taxpayer)!==key(mk.name)) || (x.taxId && x.taxId!==mk.vkn)) throw Error('Mükellef uyuşmuyor');
      if (/^\d{5}(\.\d+)?$/.test(x.date)) x.date=new Date((Math.floor(+x.date)-25569)*86400000).toISOString().slice(0,10);
      const fis=belge(x);
      if (!fis.date || !(fis.totalCents>0) || !(fis.merchant || fis.vkn)) throw Error('Tarih, toplam veya satıcı hatalı');
      const rec={taxpayerId:mk.id,fis,id:'import-'+i};
      if (mukerrerBul(rec,known).some(u=>u.seviye==='hata')) throw Error('Mükerrer');
      known.push(rec); accepted.push(fis);
    } catch(e) { skipped.push((i+2)+'. satır: '+e.message); }
  });
  return {accepted,skipped};
}
