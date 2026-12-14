import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ciftOku,guvenilir} from '../vision.js';
import {hazirla,sutunOner} from '../import.js';
import {bugun} from '../parser.js';
import {readFileSync} from 'node:fs';
const row={merchant:'Örnek',date:bugun(),receiptNo:'10',total:'110',vat:'10',vkn:'1234567890'};
const views=[()=>1,()=>2];

test('İki eşleşen görsel okuma, uyarı ve sonradan değişiklik',async()=>{
 const r=await ciftOku(views,async()=>row);
 assert.ok(guvenilir(r,[]));
 assert.ok(!guvenilir(r,[{mesaj:'mükerrer'}]));
 r.fis.receiptNo='9';
 assert.ok(!guvenilir(r,[]));
});
test('İkinci görüntü eksik alanı doldurur, tek kanıt toplu onaya yetmez',async()=>{
 const r=await ciftOku(views,async n=>n===1?{...row,date:''}:row);
 assert.equal(r.fis.date,row.date);
 assert.equal(r.aiKaniti,null);
 assert.equal(guvenilir(r,[]),false);
});
test('Çelişki, geçersiz vergi numarası, tutarsız matrah veya başarısız istek onaylanmaz',async()=>{
 for (const key of [{total:'50'},{vkn:'12'},{base10:'75',vat10:'10'},{date:'2099-12-01'}]){
   const r=await ciftOku(views,async()=>({...row,...key}));
   assert.ok(!guvenilir(r,[]));
 }
 const conflict=await ciftOku(views,async n=>({...row,receiptNo:String(n)}));
 assert.equal(conflict.fis.okumaCakismasi,true);
 let tries=0;
 await assert.rejects(ciftOku(views,async()=>{tries++;throw Object.assign(Error('auth'),{status:401});}));
 assert.equal(tries,1);
});
test('Excel eşleme ve doğrulama',()=>{
 const t=[['Gün','Firma','Bedel','Vergi'],[row.date,'Örnek','110','10']];
 assert.deepEqual(sutunOner(t[0]),{merchant:1});
 const result=hazirla(t,{id:1},[],{date:0,merchant:1,total:2,vat:3});
 assert.equal(result.accepted[0].totalCents,11000);
 assert.throws(()=>hazirla(t,{id:1},[],{date:0,merchant:1,total:1}));
 assert.ok(!guvenilir({source:'manuel',fis:result.accepted[0]},[]));
});
test('Sürüm ve çevrimdışı modüller tutarlı',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const version=JSON.parse(read('package.json')).version;
 for(const f of ['README.md','app.js','sw.js']) assert.ok(read(f).includes(version),f);
 for(const m of read('app.js').matchAll(/from '(\.\/.*?\.js)'/g)) assert.ok(read('sw.js').includes(m[1]));
});
import {turBul} from '../vision.js';
import {metindenAyristir} from '../parser.js';

test('Mali belgeye bağlı POS ile tek başına ödeme slipi ayrılır',async()=>{
 assert.equal(turBul('POS NO 010\nONAY KODU 500'), 'pos');
 assert.equal(turBul('YEMEK\nTOPKDV *40,00\nPOS NO 010'), 'restoran');
 assert.equal(turBul('MOTORİN 2 LT'), 'akaryakit');
 assert.equal(turBul('A MARKET'), 'market');
 const r=await ciftOku(views,async()=>({...row,kind:'pos'}));
 assert.equal(r.fis.vatCents,null);
 assert.equal(r.fis.receiptNo,'');
 assert.equal(guvenilir(r,[]),false);
});
test('Belirsiz rakamlar ve çelişen tutarlar doldurulmaz',async()=>{
 const r=await ciftOku(views,async n=>({...row,total:n===1?'110':'220',vat:'???'}));
 assert.equal(r.fis.totalCents,null);
 assert.equal(r.fis.vatCents,null);
 assert.equal(guvenilir(r,[]),false);
});
test('İlk iki okuma farklıysa ek görüntü kullanılır ve kontrol gerekir',async()=>{
 let n=0;
 const result=await ciftOku([...views,()=>3],async i=>{
   n++;return {...row,total:i===1?'210':'110'};
 });
 assert.equal(n,3);
 assert.equal(result.fis.totalCents,11000);
 assert.equal(guvenilir(result,[]),false);
});
test('Alt satıra düşmüş belge numarası ve O/0 değişimi',()=>{
 const f=metindenAyristir('Deneme Market\nFİŞ NO:\n0042\nTOPKDV *1O,OO\nTOPLAM *11O,OO');
 assert.deepEqual([f.receiptNo,f.totalCents,f.vatCents,f.tutarDuzeltildi],['42',11000,1000,true]);
});
test('Etiketleri, geçersiz sayıları ve tahmini ödeme yöntemini belge bilgisi saymaz',async()=>{
 const r=await ciftOku(views,async()=>({...row,receiptNo:'FİŞ NO',date:'2099-09-23',
   vkn:'00000',kv:'00000',payment:'nakit',vat10:'10',base10:'0'}));
 assert.equal(r.fis.date,null);
 assert.equal(r.fis.vkn,'');
 assert.equal(r.fis.receiptNo,'');
 assert.equal(r.fis.payment,'');
 assert.equal(r.fis.kvCents,null);
 assert.equal(r.fis.vatLines[0].baseCents,10000);
 assert.equal(guvenilir(r,[]),false);
});
