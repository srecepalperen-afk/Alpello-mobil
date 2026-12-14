import {belge,yerel} from './import.js';
import {okumaBirlestir,okumaEksikleri,otomatikOnay,kdvDurumu,dogrula} from './parser.js';

export function eksiksiz(f) {
  return !f.okumaCakismasi && !f.bilgiFisi && !f.oranBelirsiz && !f.kvDuzeltildi &&
    (!f.tutarDuzeltildi || f.kdvHesapDogrulandi) && !okumaEksikleri(f).length &&
    ['dagitildi','kdvsiz'].includes(kdvDurumu(f)) && !dogrula(f).length;
}

export function guvenilir(r,uyarilar) {
  if (uyarilar.length || /^0+$/.test(r.fis.receiptNo) || !eksiksiz(r.fis)) return false;
  if (r.motor==='ai') return r.aiKaniti===JSON.stringify(r.fis) && r.ocrGecis===2;
  if (r.source!=='ocr' || !r.hasPhoto || (r.cokluFoto && !r.bolgeDogrulandi)) return false;
  return otomatikOnay(r.fis,uyarilar,{guven:r.ocrGuven,tarihGuven:r.ocrTarihGuven});
}

export function turBul(text) {
  const s=text.toLocaleUpperCase('tr').replace(/[İI]/g,'I').replace(/Ş/g,'S');
  if (/\b(POS NO|ONAY KOD|PROVIZYON|KART HAM|POS SATIS)/.test(s) &&
      !/K[D0]V|F[I1]S\s*N[O0]/.test(s)) return 'pos';
  if (/AKARYAKIT|PETROL|MOTORIN|BENZIN|LPG/.test(s)) return 'akaryakit';
  if (/YEMEK|DÖNER|LOKANTA|KAFE|RESTORAN|YIYECEK/.test(s)) return 'restoran';
  if (/MARKET|SÜPERMARKET|MANAV/.test(s)) return 'market';
  return 'fis';
}

function aday(data) {
  const x={...data};
  for (const key of ['merchant','receiptNo','payment']) {
    if (/^(?:null|unknown|n\/a|belirsiz|bilinmiyor|okunamadı|[-?]+)$/iu.test(String(x[key]||'').trim())) x[key]='';
  }
  // Tahmin edilen tek sözcüklü ödeme biçimi yerine, tutarlı basılı ödeme satırı iste.
  const line=String(x.payment||'').toLocaleUpperCase('tr').replace(/İ/g,'I');
  x.payment=/\d+[.,]\d{2}/.test(line) ? (/NAKIT/.test(line)?'nakit':/KART|KREDI/.test(line)?'kart':'') : '';
  if (!/\d/.test(x.receiptNo||'') || /^(?:F[İI]Ş|BELGE)\s*NO/i.test(x.receiptNo)) x.receiptNo='';
  for (const k of ['kv','base1','base10','base20','vat1','vat10','vat20']) {
    if (/^0+([.,]0+)?$/.test(x[k])) x[k]='';
  }
  if (/^0+$/.test(x.receiptNo)) x.receiptNo='';
  // Okunamayan rakam bütün belgeyi düşürmesin. Yalnızca açıkça yazılı tutarları al.
  for (const k of ['total','vat','kv','vat1','vat10','vat20','base1','base10','base20']) {
    if (x[k] && !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:[,.]\d{1,2})?$/.test(x[k])) x[k]='';
  }
  if (!/^\d{10,11}$/.test(x.vkn) || /^0+$/.test(x.vkn)) x.vkn='';
  if (x.kind==='pos') {
    for(const k of ['vat','kv','vat1','vat10','vat20','base1','base10','base20','receiptNo']) x[k]='';
  }
  const f=belge(x);
  if (x.kind==='pos') f.bilgiFisi=true;
  if (dogrula(f).some(u=>u.alan==='date')) f.date=null;
  return f;
}

export async function ciftOku(goruntuler,istek=blob=>yerel('vision',blob)) {
  const adaylar=[], ham=[], hatalar=[];
  for (const goruntu of goruntuler) {
    if (adaylar.length===2 && eksiksiz(adaylar[0]) &&
        JSON.stringify(adaylar[0])===JSON.stringify(adaylar[1]) && ham[0].kind===ham[1].kind) break;
    try {
      const data=await istek(await goruntu());
      const f=aday(data);
      if (!f.date && !f.merchant && !f.totalCents && !f.receiptNo && !f.vkn) throw Error('Alan bulunamadı.');
      adaylar.push(f);
      ham.push(data);
    } catch(e) {
      hatalar.push(e.message);
      if ([401,403,429,503,504].includes(e.status) || e.name==='AbortError') {
        if (!adaylar.length) throw e;
        break;
      }
    }
  }
  if (!adaylar.length) throw Error(hatalar.join(' '));
  const [a,b]=adaylar;
  const fis=adaylar.reduce(okumaBirlestir);
  for (const key of ['merchant','date','receiptNo','vkn','totalCents','vatCents','kvCents','payment']) {
    const values=adaylar.map(f=>f[key]).filter(v=>v!=null && v!=='');
    if (new Set(values).size<2) continue;
    fis.okumaCakismasi=true;
    // Çelişen ve ikinci bir okumada doğrulanamayan bir alan boş kalır.
    fis[key]=values.find((v,i)=>values.indexOf(v)!==i) ?? (key.endsWith('Cents') || key==='date'?null:'');
    if (key.endsWith('Cents')) fis.vatLines=[];
  }
  const belgeTuru=ham.some(x=>x.kind==='pos')?'pos':
    ham.length>1 && ham.every(x=>x.kind===ham[0].kind)?ham[0].kind || 'fis':'belirsiz';
  if (!fis.payment || adaylar.filter(x=>x.payment===fis.payment).length<2) fis.payment='';
  if (belgeTuru==='pos') {
    fis.vatLines=[];fis.vatCents=null;fis.receiptNo='';fis.bilgiFisi=true;
  }
  const esit=b && adaylar.length===2 && !hatalar.length && ham[0].kind===ham[1].kind &&
    belgeTuru!=='belirsiz' && JSON.stringify(a)===JSON.stringify(b) && eksiksiz(a);
  return {fis,raw:JSON.stringify(ham,null,2),belgeTuru,motor:'ai',ocrGecis:adaylar.length,
    aiKaniti:esit?JSON.stringify(fis):null,
    ocrNot:[esit?'İki görsel okuma eşleşti.':'Eksik veya farklı okumaları fişle karşılaştırın.',...hatalar].join(' ')};
}
