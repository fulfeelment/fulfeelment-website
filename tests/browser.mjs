import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {makeWorker} from '../src/worker.mjs';
const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',json:'application/json',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'};
const dist=new URL('../dist/',import.meta.url);let origin;let fail=false;let verifyFail=false;const sends=[];const seen=new Map();
const external=async(url,init)=>{
  if(url.includes('siteverify'))return Response.json({success:!verifyFail,hostname:'127.0.0.1',action:'contact'});
  const key=init.headers['Idempotency-Key'];const p=JSON.parse(init.body);sends.push({key,p});
  if(!seen.has(key))seen.set(key,'mock-'+seen.size);
  if(fail)return Response.json({name:'synthetic'},{status:500});
  return Response.json({id:seen.get(key)});
};
const env={CONTACT_HOSTNAMES:'127.0.0.1',TURNSTILE_SITE_KEY:'fixture-site',TURNSTILE_SECRET_KEY:'fixture-secret',RESEND_API_KEY:'fixture-key',CONTACT_FROM:'Website <sender@example.org>',CONTACT_RATE_LIMITER:{limit:async()=>({success:true})},ASSETS:{fetch:async(request)=>{
  let p=new URL(request.url).pathname.replace(/^\/fulfeelment-website\//,'/');if(p==='/')p='/index.html';
  if(!/^\/[a-zA-Z0-9._-]+$/.test(p)||p.startsWith('/.'))return new Response('Not found',{status:404});
  try{return new Response(await readFile(new URL(p.slice(1),dist)),{headers:{'Content-Type':types[p.split('.').pop()]||'application/octet-stream'}});}catch{return new Response('Not found',{status:404});}
}}};
const worker=makeWorker(external);
const server=createServer(async(req,res)=>{
  try{const chunks=[];for await(const chunk of req)chunks.push(chunk);const data=Buffer.concat(chunks);const request=new Request(origin+req.url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body:data}:{})});const response=await worker.fetch(request,env);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}catch(e){res.writeHead(500);res.end(String(e));}
});
server.listen(0,'127.0.0.1');await once(server,'listening');origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
const debug=[];let passed=0;
const widget=`window.turnstile={render(el,cfg){el.textContent='Synthetic verification';this.cfg=cfg;queueMicrotask(()=>cfg.callback('mock-token'));return 1;},reset(){queueMicrotask(()=>this.cfg.callback('mock-token'));}};`;
try{
  const context=await browser.newContext({viewport:{width:1280,height:800}});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'application/javascript',body:widget}));
  const get=(selector)=>page.locator(selector);
  async function fill(){await get('#name').fill('Synthetic Visitor');await get('#email').fill('visitor@example.org');await get('#company').fill('Example Company');await get('#message').fill('A fully synthetic browser test.');}
  async function visit(path){await page.goto(origin+path);await page.getByRole('button',{name:'Send inquiry'}).waitFor();}
  await visit('/#contact');await fill();
  await get('#topics summary').focus();await page.keyboard.press('Enter');assert.equal(await get('#topics').getAttribute('open'),'');
  await page.keyboard.press('Tab');await page.keyboard.press('Space');assert.match(await get('#topic-count').textContent(),/Consulting/);
  await page.keyboard.press('Escape');assert.equal(await get('#topics').getAttribute('open'),null);assert.equal(await page.evaluate(()=>document.activeElement.tagName),'SUMMARY');
  await page.getByRole('button',{name:'Send inquiry'}).click();await get('#send-status').getByText(/Thank you/).waitFor();assert.equal(await get('#name').inputValue(),'');assert.equal(await get('#send-status').getAttribute('data-receipt'),'mock-0');assert.ok((await get('#send-status').getAttribute('class')).includes('is-success'));assert.equal(sends.at(-1).p.to[0],'consult@fulfeelment.com');assert.equal(await page.evaluate(()=>document.activeElement.id),'send-status');passed++;debug.push('Desktop keyboard selection, submit, receipt, focus and reset passed');
  await visit('/index.html?inquiry=coaching#contact');assert.equal(await get('#contact .actions a').first().textContent(),'coach@fulfeelment.com');await fill();fail=true;
  await page.getByRole('button',{name:'Send inquiry'}).click();await get('#send-status').getByText(/Delivery could not be confirmed/).waitFor();assert.equal(await get('#message').inputValue(),'A fully synthetic browser test.');assert.equal(await get('#send-status').getAttribute('data-receipt'),null);assert.ok(!(await get('#send-status').getAttribute('class')||'').includes('is-success'));assert.equal(await get('#send-help').getAttribute('open'),'');const first=sends.at(-1);assert.equal(first.p.to[0],'coach@fulfeelment.com');fail=false;
  await page.getByRole('button',{name:'Send inquiry'}).click();await get('#send-status').getByText(/Thank you/).waitFor();assert.equal(sends.at(-1).key,first.key);passed++;debug.push('Failure preserved fields, fallback exposed, retry reused idempotency key');
  await page.setViewportSize({width:375,height:812});await visit('/index.html?inquiry=general#contact');await fill();
  const dimensions=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth,form:document.querySelector('#contact form').getBoundingClientRect().width}));assert.ok(dimensions.scroll<=dimensions.width+1,JSON.stringify(dimensions));
  const axe=await new AxeBuilder({page}).include('#contact').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();debug.push('Mobile contact axe violations: '+JSON.stringify(axe.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))));
  verifyFail=true;const before=sends.length;await page.getByRole('button',{name:'Send inquiry'}).click();await get('#send-status').getByText(/Verification expired or failed/).waitFor();assert.equal(sends.length,before);verifyFail=false;await page.getByRole('button',{name:'Send inquiry'}).click();await get('#send-status').getByText(/Thank you/).waitFor();assert.equal(sends.at(-1).p.to[0],'info@fulfeelment.com');passed++;debug.push('375px mobile no overflow; token rejection blocks dispatch, general route passed');
  await visit('/');await page.getByRole('button',{name:'Send inquiry'}).click();assert.equal(await get('#name').evaluate(el=>el.validity.valueMissing),true);passed++;debug.push('Native required-field validation passed');
  await page.goto(origin+'/fulfeelment-website/index.html?inquiry=coaching#contact');await page.getByRole('button',{name:'Open email draft',exact:false}).first().waitFor();assert.equal(await get('#contact .actions a').first().textContent(),'coach@fulfeelment.com');await fill();await get('#send-help summary').click();await page.waitForFunction(()=>document.getElementById('copy-text').value.includes('Synthetic Visitor'));assert.match(await get('#copy-text').inputValue(),/Synthetic Visitor/);passed++;debug.push('GitHub Pages-path fallback remains usable with correct recipient and copy text');
  assert.deepEqual(errors,[]);console.log(debug.join('\n'));console.log(`${passed} browser journeys passed; ${sends.length} simulated API sends, ${seen.size} unique receipts; zero real email or Turnstile requests.`);
}finally{await browser.close();server.close();}
