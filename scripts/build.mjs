import {cp, mkdir, readdir, rm, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
// Only root-level website file types are publishable. Source/config/test/docs/node_modules never enter dist.
const root = resolve(import.meta.dirname,'..');
const output = resolve(root,'dist');
await rm(output,{recursive:true,force:true}); await mkdir(output);
for(const item of await readdir(root,{withFileTypes:true})) {
  if(item.isFile() && !item.name.startsWith('.') && (/\.(html|css|js|png|jpg|jpeg|svg|webp|avif|gif|ico|woff2)$/i.test(item.name) || ['release.json','LICENSE-Fluent-Icons.txt'].includes(item.name))) {
    await cp(resolve(root,item.name),resolve(output,item.name));
  }
}
await writeFile(resolve(output,'_headers'),`/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: SAMEORIGIN\n/release.json\n  Cache-Control: no-cache\n/*.html\n  Cache-Control: no-cache\n`);
console.log('Static assets staged:',(await readdir(output)).length);
