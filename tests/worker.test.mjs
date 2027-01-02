import test from 'node:test';
import assert from 'node:assert/strict';
import {makeWorker} from '../src/worker.mjs';
const host='preview.example.org'; const root=`https://${host}`;
const body = {context:'consulting',name:'Example Person',email:'person@example.org',company:'Acme',topics:['AI adoption','Career coaching'],message:'Hello <script>not HTML</script>',token:'valid-token',requestId:'a6f0e158-2e78-41d1-ad0b-45d301eb0508'};
function fixture({check={},mailStatus=200,networkFailure=false,quota=false,rate=true,rateError=false,accepted={id:'mock-receipt'},config={}}={}) {
  const calls=[]; const receipts=new Map();
  const worker=makeWorker(async (url,init)=>{
    const payload=JSON.parse(init.body);calls.push({url,headers:init.headers,payload});
    if(url.includes('siteverify')) return Response.json({success:true,hostname:host,action:'contact',...check});
    if(networkFailure) throw new Error('synthetic network failure');
    if(quota)return Response.json({name:'daily_quota_exceeded'},{status:429});
    if(mailStatus!==200)return Response.json({name:'synthetic-failure'},{status:mailStatus});
    const key=init.headers['Idempotency-Key'];
    if(receipts.has(key))return Response.json(receipts.get(key));
    receipts.set(key,accepted);return Response.json(accepted);
  });
  const env={TURNSTILE_SITE_KEY:'fixture-site',TURNSTILE_SECRET_KEY:'fixture-secret',RESEND_API_KEY:'fixture-key',CONTACT_FROM:'Website <sender@example.org>',CONTACT_HOSTNAMES:host,CONTACT_RATE_LIMITER:{limit:async()=>{if(rateError)throw Error('fixture');return {success:rate};}},ASSETS:{fetch:async()=>new Response('asset')},...config};
  const request=(changes={},headers={},method='POST',path='/api/contact')=>worker.fetch(new Request(root+path,{method,headers:{Origin:root,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1',...headers},...(method==='POST'?{body:JSON.stringify({...body,...changes})}:{})}),env);
  return {worker,env,calls,receipts,request};
}
test('all three inquiry routes preserve destination and reply-to; mail body plain text',async()=>{
  for(const [context,inbox] of [['consulting','consult'],['coaching','coach'],['general','info']]) {
    const f=fixture();const r=await f.request({context});assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,receipt:'mock-receipt'});
    assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(f.calls.length,2);
    const p=f.calls[1].payload;assert.deepEqual(p.to,[`${inbox}@fulfeelment.com`]);assert.equal(p.reply_to,body.email);assert.equal(p.from,f.env.CONTACT_FROM);assert.equal(p.subject,'Fulfeelment website inquiry');assert.equal(p.html,undefined);assert.ok(p.text.includes(body.message));assert.ok(p.text.includes(body.requestId));
  }
});
test('reject malformed, unknown fields, injection, invalid route and oversized values before upstream calls',async()=>{
  const values=[{name:'  '},{name:'name\nBcc:attacker@example.org'},{email:'foo@x'},{email:'foo@example.org\nBcc:evil@example.org'},{company:'x'.repeat(151)},{message:' '.repeat(12)},{message:'x'.repeat(4001)},{topics:['surprise']},{topics:'AI adoption'},{context:'to@evil.example'},{requestId:'invalid'},{token:''},{to:['attacker@example.org']}];
  for(const invalid of values){const f=fixture();const r=await f.request(invalid);assert.equal(r.status,400,JSON.stringify(invalid).slice(0,100));assert.equal(f.calls.length,0);}
});
test('reject cross-origin, unsupported media, wrong method, API miss, and excessive body',async()=>{
  const f=fixture();assert.equal((await f.request({}, {Origin:'https://evil.example'})).status,403);
  assert.equal((await f.request({}, {'Content-Type':'text/plain'})).status,415);
  assert.equal((await f.request({}, {},'GET')).status,405);
  assert.equal((await f.request({}, {},'GET','/api/unknown')).status,404);
  assert.equal((await f.request({}, {'Content-Length':'33000'})).status,413);
  const r=await f.worker.fetch(new Request(root+'/api/contact',{method:'POST',headers:{Origin:root,'Content-Type':'application/json'},body:JSON.stringify({...body,message:'x'.repeat(33000)})}),f.env);assert.equal(r.status,413);assert.equal(f.calls.length,0);
});
test('Turnstile must verify token, hostname and action; no mail on failure',async()=>{
  for(const check of [{success:false},{hostname:'evil.example'},{action:'login'}]){const f=fixture({check});assert.equal((await f.request()).status,403);assert.equal(f.calls.length,1);}
});
test('rate limit rejection or binding failure is fail-closed',async()=>{
  for(const [opts,code] of [[{rate:false},429],[{rateError:true},503]]){const f=fixture(opts);assert.equal((await f.request()).status,code);assert.equal(f.calls.length,0);}
});
test('missing config or test credentials fail closed; config reveals only site key',async()=>{
  const f=fixture(); const r=await f.request({}, {},'GET','/api/contact-config');assert.deepEqual(await r.json(),{siteKey:'fixture-site'});
  for(const config of [{RESEND_API_KEY:''},{CONTACT_HOSTNAMES:'other.example'},{TURNSTILE_SITE_KEY:'1x00000000000000000000AA'},{CONTACT_RATE_LIMITER:undefined}]){const bad=fixture({config});assert.equal((await bad.request()).status,503);assert.equal(bad.calls.length,0);}
});
test('provider quota, rejection, transport failure and missing receipt preserve truthful error',async()=>{
  for(const [opts,code] of [[{quota:true},503],[{mailStatus:500},502],[{networkFailure:true},502],[{accepted:{}},502]]){const f=fixture(opts);const r=await f.request();assert.equal(r.status,code);assert.equal((await r.json()).ok,false);}
});
test('idempotency reuse returns provider receipt for unchanged payload; token may refresh',async()=>{
  const f=fixture();const a=await f.request();const b=await f.request({token:'fresh-token'});assert.deepEqual(await a.json(),await b.json());assert.equal(f.receipts.size,1);assert.deepEqual(f.calls[1].payload,f.calls[3].payload);assert.equal(f.calls[1].headers['Idempotency-Key'],f.calls[3].headers['Idempotency-Key']);
});
test('normal website requests fall through to static assets',async()=>{const f=fixture();assert.equal(await (await f.worker.fetch(new Request(root+'/'),f.env)).text(),'asset');});
