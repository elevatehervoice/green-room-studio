// Getting takes off the phone: MP3 files with the cover inside, zips, and the share sheet.
import * as db from './db.js';
import { S, LABELS, keyDate } from './store.js';

export const COVERS = [['#1f7a52', '#0e2a1f'], ['#c9502f', '#7a2340'], ['#7656e0', '#1d1846'], ['#1f7f9c', '#0d2d3c'], ['#c04f86', '#3b1430']];
export const coverCss = c => `linear-gradient(150deg,${COVERS[c].join(',')})`;

export const SIZE = 1000;
// Draws a cover: a color with record grooves, or the singer's photo (already
// square), shaded at the top and bottom so the words can be read.
export function drawCover(g, { title, c }, photo) {
  const N = SIZE;
  g.setTransform(g.canvas.width / N, 0, 0, g.canvas.width / N, 0, 0);
  if (photo) {
    g.drawImage(photo.img, photo.sx || 0, photo.sy || 0, photo.side || photo.img.width, photo.side || photo.img.width, 0, 0, N, N);
    const sh = g.createLinearGradient(0, 0, 0, N);
    for (const [at, a] of [[0, .55], [.3, .1], [.45, .12], [1, .7]]) sh.addColorStop(at, `rgba(5,16,11,${a})`);
    g.fillStyle = sh; g.fillRect(0, 0, N, N);
  } else {
    const gr = g.createLinearGradient(180, 0, 820, N);
    gr.addColorStop(0, COVERS[c][0]); gr.addColorStop(1, COVERS[c][1]);
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    g.strokeStyle = '#ffffff2e'; g.lineWidth = 9;      // the grooves of a record, same as .cover::before
    for (let k = 1; k <= 10; k++) { g.beginPath(); g.arc(920, 950, k * 55 - 4, 0, 7); g.stroke(); }
  }
  g.fillStyle = '#fff';
  g.font = '700 52px Sora, sans-serif';
  g.fillText('Progress Playlist', 80, 130);
  if (S.settings.name) g.fillText(S.settings.name, 80, 920, N - 160);
  g.font = '700 140px Sora, sans-serif';
  const lines = [];
  for (const w of title.split(/\s+/)) {
    const t = lines.length ? lines[lines.length - 1] + ' ' + w : w;
    if (lines.length && g.measureText(t).width <= N - 160) lines[lines.length - 1] = t; else lines.push(w);
  }
  // on a photo the title sits low, out of the way of a face
  const mid = photo ? 790 - (lines.length - 1) * 75 : 540;
  lines.forEach((l, i) => g.fillText(l, 80, mid + (i - (lines.length - 1) / 2) * 150, N - 160));
}
export const loadImage = blob => new Promise((ok, no) => {
  const i = new Image(), u = URL.createObjectURL(blob);
  i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  i.onerror = () => { URL.revokeObjectURL(u); no(new Error('not a picture')); };
  i.src = u;
});
export const jpeg = async cv => (await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.86))).arrayBuffer();
export const photoOn = v => !!(v.usePhoto && v.photo);
export async function coverJpeg(vol) {
  await document.fonts.load('700 100px Sora').catch(() => {});
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  drawCover(cv.getContext('2d'), vol, photoOn(vol) ? { img: await loadImage(new Blob([vol.photo], { type: 'image/jpeg' })) } : null);
  return new Uint8Array(await jpeg(cv));
}

/* ---------- ID3 tag: title, name, playlist and cover ---------- */
const utf16 = s => { const a = new Uint8Array(3 + s.length * 2); a.set([1, 0xff, 0xfe]); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a[3 + i * 2] = c & 255; a[4 + i * 2] = c >> 8; } return a; };
const latin = s => Uint8Array.from(s, c => c.charCodeAt(0));
function join(...parts) { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; }
function frame(id, body) { const n = body.length; return join(latin(id), [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255, 0, 0], body); }
export function id3(tags, jpeg) {
  const frames = Object.entries(tags).filter(([, v]) => v).map(([k, v]) => frame(k, utf16(String(v))));
  if (jpeg) frames.push(frame('APIC', join([0], latin('image/jpeg'), [0, 3, 0], jpeg)));
  const body = join(...frames), n = body.length;
  return join(latin('ID3'), [3, 0, 0, n >>> 21 & 127, n >>> 14 & 127, n >>> 7 & 127, n & 127], body);
}

const safe = s => s.replace(/[^\p{L}\p{N} _'’-]+/gu, '').trim() || 'Playlist';
export async function takeFile(take, jpeg) {
  const vol = S.volumes.find(v => v.id === take.volId), rec = await db.get('audio', take.audioId);
  if (!rec) throw new Error('missing audio');
  const day = keyDate(take.day).toLocaleDateString([], { month: 'short', day: 'numeric' }), d = new Date(take.at);
  const tag = id3({ TIT2: `${take.name ? take.name + ', ' : ''}${take.label}, ${day}`, TPE1: S.settings.name, TALB: `Progress Playlist, ${vol.title}`, TYER: take.day.slice(0, 4) }, jpeg);
  const clock = String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
  // Dated names sort in order in Files and Drive. The time keeps two of the same label apart.
  return new File([tag, rec.data], `${safe(vol.title)} ${take.day} ${LABELS.indexOf(take.label) + 1} ${take.label} ${take.name ? safe(take.name) + ' ' : ''}${clock}.mp3`, { type: 'audio/mpeg' });
}

/* ---------- zip (no compression; MP3s don't shrink) ---------- */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = u => { let c = ~0; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
export async function zip(files) {
  const parts = [], dir = [];
  let pos = 0;
  for (const f of files) {
    const data = new Uint8Array(await f.arrayBuffer()), name = new TextEncoder().encode(f.name), crc = crc32(data);
    const mk = (size, sig) => { const v = new DataView(new ArrayBuffer(size)); v.setUint32(0, sig, true); return v; };
    const d = new Date(f.lastModified), date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, name.length, true); };
    const h = mk(30, 0x04034b50); common(h, 4);
    const c = mk(46, 0x02014b50); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, pos, true);
    parts.push(h.buffer, name, f); dir.push(c.buffer, name);
    pos += 30 + name.length + data.length;
  }
  const size = dir.reduce((n, p) => n + p.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, pos, true);
  return new Blob([...parts, ...dir, e.buffer], { type: 'application/zip' });
}

export const canShare = files => { try { return !!navigator.canShare?.({ files }); } catch { return false; } };
// Phones cap how much one share can carry, so big sets go in groups.
export function batches(takes) {
  const out = [];
  let size = 0;
  for (const t of takes) {
    const b = out[out.length - 1], n = t.size + 200000;
    if (b && b.length < 10 && size + n < 45e6) { b.push(t); size += n; } else { out.push([t]); size = n; }
  }
  return out;
}
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 120000);
}
export const zipName = vol => safe(vol.title) + '.zip';
