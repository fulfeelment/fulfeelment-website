const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('node:child_process').execFileSync(process.execPath,['.github/release.cjs','--check']);
const {version} = require('../release.json');
const script = fs.readFileSync('updates.js','utf8');
for (const name of fs.readdirSync('.').filter(n=>n.endsWith('.html'))) {
  const page = fs.readFileSync(name,'utf8');
  assert.equal(page.split('data-release="'+version+'"').length,2,name);
  for (const [,path] of page.matchAll(/(?:href|src)="([^":]+\.(?:js|css|png|jpe?g)(?:\?[^"]*)?)"/g))
    assert.match(path,/\?v=[a-f0-9]{16}$/);
}
async function exercise(base) {
  const events = {}, listen = (key,fn)=>events[key]=fn;
  const target='1111111111111111';
  let next=version, calls=0, redirected;
  const document={currentScript:{dataset:{release:version}},forms:[],addEventListener:listen};
  const location={protocol:'https:',href:base+'?review=latest#help',replace:u=>redirected=u};
  vm.runInNewContext(script,{location,document,URL,AbortSignal,Date,window:{addEventListener:listen},
    setInterval(fn,ms){assert.equal(ms,60000);events.tick=fn},
    async fetch(url,opts){
      calls++;
      assert.equal(new URL(url,location.href).pathname,new URL(base).pathname+'release.json');
      assert.equal(opts.cache,'no-store');
      if (!next) throw Error('offline');
      return {ok:true,json:async()=>({version:next})};
    }});
  await events.pageshow();
  assert.equal(calls,1);
  next=null; await events.tick();
  next='invalid'; await events.focus();
  next=target; document.hidden=true; await events.visibilitychange();
  document.hidden=false;
  document.forms=[{contains:()=>false,querySelector:()=>false,elements:[{value:'draft'}]}];
  await events.focus();
  assert.equal(redirected,undefined);
  document.forms=[];
  await events.visibilitychange();
  assert.equal(redirected,base+'?review=latest&v='+target+'#help');
  location.href=redirected; redirected=undefined; await events.tick();
  assert.equal(redirected,undefined);
}
Promise.all(['https://example.org/','https://example.org/fulfeelment-website/'].map(exercise))
  .then(()=>console.log('Cache regression passed'));
