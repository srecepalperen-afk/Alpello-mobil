import test from 'node:test';
import assert from 'node:assert/strict';
import {visionAday,visionUyum,visionBelgeler,visionUrl} from '../vision.js';
import {vergiNoGecerli} from '../parser.js';
const vkn=Array.from({length:10},(_,i)=>'123456789'+i).find(vergiNoGecerli);
const x={kind:'receipt',complete:true,merchant:'TEST',date:'2026-12-01',no:'1',vkn,total:33100,vat:null,kv:null,payment:'nakit',raw:'TEST',items:[{gross:10100,rate:1},{gross:11000,rate:10},{gross:12000,rate:20}],box:[0,0,1000,1000]};
test('mixed VAT',()=>{const a=visionAday(x);assert.equal(a.fis.vatCents,3100);assert.equal(a.fis.vatLines.length,3);assert.equal(a.ok,true);});
test('mismatch blocked',()=>assert.equal(visionAday({...x,vat:3000}).ok,false));
test('missing rate blocked',()=>assert.equal(visionAday({...x,items:[{gross:33100,rate:null}]}).ok,false));
test('missing total not invented',()=>assert.equal(visionAday({...x,total:null}).fis.totalCents,null));
test('different identity blocked',()=>assert.equal(visionUyum(visionAday(x),visionAday({...x,no:'2'})),false));
test('matching readings',()=>assert.equal(visionUyum(visionAday(x),visionAday(x)),true));
test('overlap rejected',()=>assert.throws(()=>visionBelgeler({receipts:[x,x]})));
test('yalnız pilot HTTPS Worker kökü kabul edilir',()=>{
 const url='https://alpello-vision.ornek.workers.dev';
 assert.equal(visionUrl(url+'/'),url);
 for(const bad of ['http://example.com','https://example.com',url+'/read',url+':8443',url+'?key=x','https://other.ornek.workers.dev']) assert.throws(()=>visionUrl(bad));
});
