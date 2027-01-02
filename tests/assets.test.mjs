import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile,stat} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const root=new URL('../',import.meta.url).pathname;
test('deployment directory publishes only site assets and never credentials, source, docs or dependencies',async()=>{
  execFileSync(process.execPath,['scripts/build.mjs'],{cwd:root});
  const files=await readdir(root+'dist');
  for(const f of files){assert.ok((await stat(root+'dist/'+f)).isFile());assert.ok(/\.(html|css|js|png|jpg|jpeg|svg|webp|avif|gif|ico|woff2)$/i.test(f)||['_headers','release.json','LICENSE-Fluent-Icons.txt'].includes(f));}
  for(const expected of ['index.html','coaching.html','about.html','blog.html','contact.js','release.json','style.css'])assert.ok(files.includes(expected),expected);
  for(const unwanted of ['.dev.vars','src','worker.mjs','wrangler.jsonc','package.json','package-lock.json','tests','node_modules','docs','.git'])assert.ok(!files.includes(unwanted),unwanted);
  const page=await readFile(root+'dist/index.html','utf8');assert.match(page,/contact\.js\?v=[a-f0-9]{16}/);assert.match(page,/id="contact-challenge"/);assert.match(page,/id="copy-all"/);
  const topicValues=[...page.matchAll(/name="topic" value="([^"]+)"/g)].map(x=>x[1]);assert.equal(topicValues.length,7);
  assert.deepEqual(topicValues,['Consulting and Innovation Adoption Leadership','AI adoption','Initiative recovery','Team development','Executive coaching','Career coaching','Other']);
  for(const id of ['help','approach','results','testimonials','fit','contact']) assert.match(page,new RegExp('id="'+id+'"'));
});
