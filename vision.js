import {normalize,dogrula,KDV_ORANLARI} from './parser.js';
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000000;
export function visionAday(x){
 const total=money(x.total)&&x.total>0?x.total:null,kv=money(x.kv)?x.kv:null,net=total===null?null:total-(kv||0);
 let vat=money(x.vat)?x.vat:null,L=[],ok=false;
 const items=x.items||[];
 if(net>0&&items.length&&items.every(z=>money(z.gross)&&z.gross>0&&KDV_ORANLARI.includes(z.rate))){
  const groups=new Map();
  for(const z of items)groups.set(z.rate,(groups.get(z.rate)||0)+z.gross);
  if([...groups.values()].reduce((a,b)=>a+b,0)===net){
   L=[...groups].map(([rate,g])=>{const vatCents=Math.round(g*rate/(100+rate));return {rate,baseCents:g-vatCents,vatCents};}).sort((a,b)=>a.rate-b.rate);
   const k=L.reduce((a,b)=>a+b.vatCents,0);if(vat===null)vat=k;ok=k===vat;
  }
 }
 const fis=normalize({merchant:x.merchant,date:x.date,receiptNo:x.no,vkn:x.vkn,totalCents:total,vatCents:vat,kvCents:kv,payment:x.payment,vatLines:L,oranBelirsiz:!ok,bilgiFisi:x.information===true});
 return {fis,ok:ok&&x.kind==='receipt'&&x.complete===true&&!!fis.payment&&!!x.raw&&!dogrula(fis).length};
}
export function visionUyum(a,b){
 return a.ok&&b.ok&&JSON.stringify(a.fis)===JSON.stringify(b.fis);
}
export function visionBelgeler(x){
 const b=x?.receipts;
 if(!Array.isArray(b)||!b.length||b.length>30)throw Error('AI geçerli belge bulamadı.');
 for(const z of b)if(!z||!Array.isArray(z.box)||z.box.length!==4||!z.box.every(n=>Number.isInteger(n)&&n>=0&&n<=1000)||z.box[2]-z.box[0]<30||z.box[3]-z.box[1]<30||!Array.isArray(z.items)||z.items.length>500||typeof z.raw!=='string')throw Error('AI belge biçimi geçersiz.');
 for(let i=0;i<b.length;i++)for(let j=i+1;j<b.length;j++){const p=b[i].box,q=b[j].box;const o=Math.max(0,Math.min(p[2],q[2])-Math.max(p[0],q[0]))*Math.max(0,Math.min(p[3],q[3])-Math.max(p[1],q[1]));if(o>0.15*Math.min((p[2]-p[0])*(p[3]-p[1]),(q[2]-q[0])*(q[3]-q[1])))throw Error('Fiş bölgeleri çakışıyor.');}
 return [...b].sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
}
export function visionUrl(s) {
  const u = new URL(s);
  if (u.protocol !== 'https:' || !/^alpello-vision\.[a-z0-9-]+\.workers\.dev$/.test(u.hostname) ||
      u.port || u.username || u.password || u.pathname !== '/' || u.search || u.hash) {
    throw Error('ALPELLO Worker adresi gerekli: https://alpello-vision.<hesap>.workers.dev');
  }
  return u.origin;
}
export async function visionBaglanti(ayar) {
  const r = await fetch(visionUrl(ayar.url) + '/health', {
    headers: { Authorization: 'Bearer ' + ayar.token },
    credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw Error('AI sunucusu HTTP ' + r.status);
  if ((await r.json()).ready !== true) throw Error('AI sunucusu hazır değil.');
}
export async function visionOku(ayar,blob,verify=false){
 const ac=new AbortController(),t=setTimeout(()=>ac.abort(),120000);
 try{const r=await fetch(visionUrl(ayar.url)+'/read',{method:'POST',headers:{Authorization:'Bearer '+ayar.token,'Content-Type':'image/jpeg','X-ALPELLO-Verify':verify?'1':'0'},body:blob,credentials:'omit',cache:'no-store',redirect:'error',signal:ac.signal});if(!r.ok)throw Error('AI sunucusu HTTP '+r.status);return visionBelgeler(await r.json());}finally{clearTimeout(t);}
}
export async function visionKirp(blob,box,points){
 if(!box&&!points)return blob;
 const u=URL.createObjectURL(blob);
 try{const im=new Image();await new Promise((ok,no)=>{im.onload=ok;im.onerror=no;im.src=u;});const W=im.naturalWidth,H=im.naturalHeight;
 const b=box?box.map((n,i)=>n*(i%2?H:W)/1000):[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
 const x=Math.max(0,Math.floor(b[0]-W*.01)),y=Math.max(0,Math.floor(b[1]-H*.01)),w=Math.min(W-x,Math.ceil(b[2]+W*.01)-x),h=Math.min(H-y,Math.ceil(b[3]+H*.01)-y);if(w<30||h<30)throw Error('Fiş bölgesi çok küçük.');
 const c=document.createElement('canvas');c.width=w;c.height=h;try{c.getContext('2d').drawImage(im,x,y,w,h,0,0,w,h);return await new Promise((ok,no)=>c.toBlob(z=>z?ok(z):no(Error('Kırpma başarısız.')),'image/jpeg',.92));}finally{c.width=c.height=0;}
 }finally{URL.revokeObjectURL(u);}
}
