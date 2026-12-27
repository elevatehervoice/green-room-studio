// Redraws the app icons. Needs Playwright: node tools/icons.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = fileURLToPath(new URL('../app/icons/', import.meta.url));
const bars = [18, 34, 52, 30, 0, 30, 52, 34, 18];
const art = k => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%"><rect width="100" height="100" fill="#0e2a1f"/><g transform="translate(50 50) scale(${k})">${bars.map((h, i) => (h ? `<rect x="${(i - 4) * 9 - 2.5}" y="${-h / 2}" width="5" height="${h}" rx="2.5" fill="#7fd3a8"/>` : '')).join('')}<circle r="8.5" fill="#e6b422"/></g></svg>`;
const b = await chromium.launch(), p = await b.newPage();
for (const [name, size, k] of [['icon-192', 192, 1], ['icon-512', 512, 1], ['apple-touch-icon', 180, 0.95], ['icon-maskable-512', 512, 0.78]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<body style="margin:0">${art(k)}`);
  await p.screenshot({ path: out + name + '.png' });
}
await b.close();
