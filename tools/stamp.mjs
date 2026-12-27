// Lists every app file in sw.js and gives the set a version, so phones notice
// an update. Run it after any change: node tools/stamp.mjs
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[2] || fileURLToPath(new URL('../app', import.meta.url));
const walk = (d = '') => readdirSync(join(root, d)).sort().flatMap(f => {
  const p = d ? d + '/' + f : f;
  return f.startsWith('.') ? [] : statSync(join(root, p)).isDirectory() ? walk(p) : [p];
});
const files = walk().filter(f => f !== 'sw.js' && !f.includes('LICENSE'));
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const h = createHash('sha256').update(sw.replace(/^const (VERSION|FILES) = .*$/gm, ''));
for (const f of files) h.update(f + '\0').update(readFileSync(join(root, f)));
const version = h.digest('hex').slice(0, 12);
const list = files.map(f => (f === 'index.html' ? './' : f));
writeFileSync(join(root, 'sw.js'), sw
  .replace(/^const VERSION = .*$/m, `const VERSION = '${version}';`)
  .replace(/^const FILES = .*$/m, `const FILES = ${JSON.stringify(list)};`));
console.log(`version ${version}, ${files.length} files`);
