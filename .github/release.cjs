// Run with Node from the repository root. Hash only published pages and their assets.
const fs = require('node:fs');
const crypto = require('node:crypto');
const hash = data => crypto.createHash('sha256').update(data).digest('hex').slice(0,16);
const text = file => fs.readFileSync(file,'utf8');
const normalized = s => s.replace(/\r\n/g,'\n');
const stamp = file => hash(/\.(js|css)$/.test(file) ? normalized(text(file)) : fs.readFileSync(file));
const pages = fs.readdirSync('.').filter(f => f.endsWith('.html')).sort();
const templates = {};
for (const file of pages) {
  let html = text(file).replace(/<script src="updates\.js[^"]*" data-release="[^"]*" defer><\/script>/g,'');
  if (!html.includes('</head>')) throw Error(file);
  html = html.replace('</head>','<script src="updates.js" data-release="RELEASE_ID" defer></script></head>');
  templates[file] = html.replace(/\b(src|href)="([\w.-]+\.(?:css|js|png|jpg|jpeg|webp|svg|ico|avif|gif|woff2))(?:\?[^"]*)?"/gi,
    (_,attr,asset) => attr+'="'+asset+'?v='+stamp(asset)+'"');
}
const version = hash(JSON.stringify(Object.entries(templates).map(([f,s])=>[f,normalized(s)])));
const changed = [];
function emit(file,data) {
  if (fs.existsSync(file) && normalized(text(file)) === normalized(data)) return;
  changed.push(file);
  if (!process.argv.includes('--check')) fs.writeFileSync(file,data);
}
for (const file of pages) emit(file,templates[file].replace('RELEASE_ID',version));
emit('release.json',JSON.stringify({version})+'\n');
if (changed.length && process.argv.includes('--check')) throw Error('Run node .github/release.cjs for '+changed.join(', '));
console.log('Release',version,'on',pages.length,'pages');
