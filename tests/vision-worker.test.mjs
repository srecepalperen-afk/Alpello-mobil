import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../vision-server/worker.js';

const origin='https://srecepalperen-afk.github.io';
const env={OPENAI_API_KEY:'test-only',ALPELLO_TOKEN:'x'.repeat(32),ALPELLO_ORIGIN:origin};
const jpeg=new Uint8Array([255,216,255,217]);
function req({method='POST',path='/read',headers={},body=jpeg}={}){
 return new Request('https://example.com'+path,{method,headers:{Origin:origin,Authorization:'Bearer '+env.ALPELLO_TOKEN,'Content-Type':'image/jpeg',...headers},...(method==='POST'?{body}:{})});
}
test('AI worker rejects unconfigured, unauthorized, wrong-origin and malformed requests without calling provider',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;throw Error('unexpected provider call');};
 try{
  assert.equal((await worker.fetch(req(),{})).status,503);
  assert.equal((await worker.fetch(req({headers:{Authorization:'Bearer wrong'}}),env)).status,401);
  assert.equal((await worker.fetch(req({headers:{Origin:'https://other.example'}}),env)).status,403);
  assert.equal((await worker.fetch(req({headers:{'Content-Type':'text/plain'}}),env)).status,415);
  assert.equal((await worker.fetch(req({body:new Uint8Array([1,2,3,4])}),env)).status,415);
  assert.equal((await worker.fetch(req({path:'/other'}),env)).status,404);
  const health=await worker.fetch(req({method:'GET',path:'/health'}),env);
  assert.deepEqual(await health.json(),{ready:true});
  assert.equal((await worker.fetch(req({method:'GET',path:'/health',headers:{Authorization:'Bearer wrong'}}),env)).status,401);
  assert.equal(calls,0);
  const preflight=await worker.fetch(req({method:'OPTIONS'}),env);
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),origin);
 }finally{globalThis.fetch=original;}
});
test('AI worker forwards image with storage disabled and handles provider failure',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url,opts)=>{
  calls++;assert.equal(url,'https://api.openai.com/v1/responses');
  const body=JSON.parse(opts.body);assert.equal(body.store,false);
  assert.equal(body.input[0].content[1].image_url,'data:image/jpeg;base64,/9j/2Q==');
  assert.equal(body.text.format.strict,true);
  if(calls===1)return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{"receipts":[]}'}]}]});
  return Response.json({}, {status:429});
 };
 try{
  const ok=await worker.fetch(req(),env);assert.equal(ok.status,200);assert.deepEqual(await ok.json(),{receipts:[]});
  const bad=await worker.fetch(req(),env);assert.equal(bad.status,502);assert.equal((await bad.json()).status,429);
  assert.equal(calls,2);
 }finally{globalThis.fetch=original;}
});
