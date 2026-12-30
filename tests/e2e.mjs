// End-to-end check in a phone-sized Chromium. Needs Playwright and ffprobe.
//   node tests/e2e.mjs [folder for screenshots]
// Two halves run side by side: "studio" (recording, takes, sharing) and
// "rest" (journal, songs, offline, updates).
// It works on a temporary copy of the app, so it can ship itself an "update".
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const { GUIDEBOOK_LINK: GB_LINK, GUIDEBOOK_PAGES: GB_PAGES } = await import('../app/js/config.js');

const PART = process.env.PART;
if (!PART) {
  const run = part => new Promise(r => {
    const c = spawn('node', [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { env: { ...process.env, PART: part } });
    let out = ''; c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; });
    c.on('close', code => { console.log(`--- ${part}\n${out}`); r(code); });
  });
  process.exit((await Promise.all(['studio', 'rest'].map(run))).some(Boolean) ? 1 : 0);
}

const root = fileURLToPath(new URL('..', import.meta.url)), tmp = mkdtempSync(join(tmpdir(), 'greenroom-'));
const app = join(tmp, 'app'), shots = process.argv[2];
cpSync(join(root, 'app'), app, { recursive: true });
if (shots) mkdirSync(shots, { recursive: true });
const stamp = () => execFileSync('node', [join(root, 'tools/stamp.mjs'), app]);
stamp();

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails++; };

// A 7 second "karaoke track": one click a second, starting at 0.5 s.
const SR = 44100, SECS = PART === 'studio' ? 7 : 2, pcm = new Int16Array(SR * SECS);
for (let k = 0; k < SECS; k++) for (let i = 0; i < SR * 0.02; i++) pcm[Math.floor((k + 0.5) * SR) + i] = Math.sin(i * 2 * Math.PI * 1000 / SR) * 24000;
const head = Buffer.alloc(44);
head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.byteLength, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.byteLength, 40);
const song = join(tmp, 'At Last <karaoke>.wav');
writeFileSync(song, Buffer.concat([head, Buffer.from(pcm.buffer)]));

const PORT = 8000 + Math.floor(Math.random() * 1000), URL0 = `http://localhost:${PORT}/`;
const server = spawn('node', [join(root, 'tools/serve.mjs'), PORT, app]);
await new Promise(r => server.stdout.once('data', r));
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, acceptDownloads: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' });
// The fake mic hears whatever the app plays, 150 ms late.
await cx.addInitScript(() => {
  const real = AudioNode.prototype.connect;
  window.loop = c => { if (!c.lp) { c.lp = c.createDelay(1); c.lp.delayTime.value = 0.15; c.lpOut = c.createMediaStreamDestination(); real.call(c.lp, c.lpOut); } return c; };
  AudioNode.prototype.connect = function (d, ...a) { if (d instanceof AudioDestinationNode && this.context instanceof AudioContext) { window.lastCtx = loop(this.context); real.call(this, this.context.lp); } return real.call(this, d, ...a); };
  const RealCtx = window.AudioContext;
  window.AudioContext = class extends RealCtx { constructor(o) { super(o); window.lastCtx = loop(this); } };
  navigator.mediaDevices.getUserMedia = async () => window.lastCtx.lpOut.stream.clone();
  window.shared = [];
  navigator.canShare = d => !!d.files?.length && window.allowShare !== false;
  navigator.share = async d => { window.shared.push(d.files.map(f => [f.name, f.size, f.type])); window.sharedText = d.text; };
  navigator.clipboard.writeText = async t => { window.copied = t; };
});
const pg = await cx.newPage(), errors = [];
pg.on('pageerror', e => errors.push('page: ' + e.message));
pg.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const outside = [];
cx.on('request', r => { if (!r.url().startsWith(URL0) && !/^(blob|data):/.test(r.url())) outside.push(r.url()); });
const shot = async n => { if (shots) { await pg.waitForTimeout(300); await pg.screenshot({ path: join(shots, n + '.png') }); } };
const act = a => pg.locator(`[data-act=${a}]`).first();
const nav = t => pg.click(`nav [data-tab=${t}]`);
const toastGone = () => pg.waitForFunction(() => !document.querySelector('#toast.on'), null, { timeout: 9000 });
const idb = (store, page = pg) => page.evaluate(s => new Promise(r => { const q = indexedDB.open('greenroom-studio'); q.onsuccess = () => { const a = q.result.transaction(s).objectStore(s).getAll(); a.onsuccess = () => { q.result.close(); r(a.result.map(x => ({ ...x, data: x.data?.byteLength }))); }; }; }), store);

try {
  await pg.goto(URL0);
  await pg.waitForSelector('#myName'); await shot('01-welcome');
  await pg.fill('#myName', 'Tasha'); await act('welcomeDone').click();
  await pg.waitForFunction(() => document.querySelector('#v-today h2').textContent.includes('Tasha'), null, { timeout: 5000 }).catch(() => {});
  ok(await pg.textContent('#v-today h2') === 'hey Tasha', 'welcome and name');

  if (PART === 'studio') {
  await nav('studio');
  await act('saveTake').click();
  ok((await pg.textContent('#toast')).includes('Record a vocal first'), 'cannot save an empty take');
  await pg.setInputFiles('#file', song);
  await pg.waitForSelector('.trk .lane span');
  ok((await pg.textContent('#v-studio h2')) === 'At Last <karaoke>', 'karaoke upload, odd file name shown safely');

  // delay check
  await act('delay').click(); await shot('02-delay'); await act('runDelay').click();
  await pg.waitForSelector('#sheet', { state: 'hidden', timeout: 15000 });
  const delay = (await idb('kv')).find(x => x.key === 'settings').delay;
  ok(delay > 0.145 && delay < 0.3, `delay check measured ${Math.round(delay * 1000)} ms (150 ms was added)`);

  // recording
  await act('rec').click();
  await pg.waitForSelector('#count:not([hidden])'); await shot('03-count');
  ok((await pg.textContent('#count b')) === '3', 'counts in from 3');
  await act('cancelCount').click(); await pg.waitForSelector('#count', { state: 'hidden' });
  await pg.waitForSelector('[data-act=rec]:not([disabled])');
  ok(!(await idb('kv')).find(x => x.key === 'session').value.tracks[1].clips.length, 'count-in can be cancelled');
  await act('rec').click(); await pg.waitForSelector('.tb.go.on', { timeout: 8000 });
  await pg.waitForTimeout(1500); await shot('04-recording');
  await nav('today');
  ok(await pg.isVisible('#v-studio'), 'cannot wander off while recording');
  await pg.waitForFunction(() => document.querySelectorAll('.trk')[1].querySelector('.lane span'), null, { timeout: 15000 });
  await toastGone(); await shot('05-studio');
  const lineUp = () => pg.evaluate(() => new Promise(r => { const q = indexedDB.open('greenroom-studio'); q.onsuccess = () => {
    const t = q.result.transaction(['kv', 'audio']); t.objectStore('kv').get('session').onsuccess = e => {
      const c = e.target.result.value.tracks[1].clips.at(-1);
      t.objectStore('audio').get(c.audioId).onsuccess = async a => {
        q.result.close();
        const b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(a.target.result.data), d = b.getChannelData(0), off = [];
        for (let k = Math.ceil(c.at - 0.5); k + 0.6 < c.at + c.dur; k++) {
          const s = Math.floor((c.from + k + 0.5 - c.at - 0.1) * 48000), w = d.subarray(s, s + 9600), m = Math.max(...w.map(Math.abs));
          off.push((w.findIndex(v => Math.abs(v) > m * 0.35) / 48000 - 0.1) * 1000);
        }
        r({ off, n: e.target.result.value.tracks[1].clips.length, dur: c.dur, at: c.at });
      }; }; }; }));
  const l1 = await lineUp();
  ok(l1.off.length >= 6 && l1.off.every(x => Math.abs(x) < 8), 'vocal lines up with the track: ' + l1.off.map(x => x.toFixed(1)).join(', ') + ' ms off');
  ok(Math.abs(l1.dur - 7) < 0.15, `recording runs the full track (${l1.dur.toFixed(2)} s)`);

  // punch in from the middle
  await pg.$eval('#seek', e => { e.value = 3; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await act('rec').click(); await pg.waitForSelector('.tb.go.on', { timeout: 8000 }); await pg.waitForTimeout(1800); await act('rec').click();
  await pg.waitForSelector('[data-act=undo]', { timeout: 8000 });
  const clips = (await idb('kv')).find(x => x.key === 'session').value.tracks[1].clips;
  ok(clips.length === 3 && Math.abs(clips[0].dur - 3) < 0.01 && Math.abs(clips[2].at + clips[2].dur - 7) < 0.15, 'recording from the middle keeps the rest: ' + clips.map(c => c.at.toFixed(1) + '-' + (c.at + c.dur).toFixed(1)).join(' '));
  await act('undo').click();
  await pg.waitForTimeout(200);
  ok((await idb('kv')).find(x => x.key === 'session').value.tracks[1].clips.length === 1, 'can switch back to the previous recording');

  // picking a spot by touch
  const lane = n => pg.locator(`.trk:nth-child(${n}) .lane`).boundingBox();
  const secs = async () => (t => +t[0] * 60 + +t[1])((await pg.textContent('#clock')).split('/')[0].trim().split(':'));
  await pg.evaluate(() => { document.querySelector('.view.on').scrollTop = 0; });
  let bx = await lane(1); await pg.touchscreen.tap(bx.x + bx.width * 0.65, bx.y + 20); await pg.waitForTimeout(100);
  ok(await secs() === 4, 'tap a track to move there');
  bx = await lane(2); await pg.mouse.move(bx.x + bx.width * 0.8, bx.y + 20); await pg.mouse.down(); await pg.mouse.move(bx.x + bx.width * 0.4, bx.y + 20, { steps: 5 }); await pg.mouse.up();
  ok(await secs() === 2, 'drag along a track');
  const sk = await pg.locator('#seek').boundingBox(); await pg.touchscreen.tap(sk.x + sk.width * 0.8, sk.y + 18); await pg.waitForTimeout(100);
  ok(await secs() === 5, 'tap the slider');
  await act('back').click(); await act('play').click(); await pg.waitForTimeout(300);
  bx = await lane(1); await pg.touchscreen.tap(bx.x + bx.width * 0.6, bx.y + 20); await pg.waitForTimeout(500);
  ok(await secs() === 4 && await pg.isVisible('[aria-label=Pause]'), 'tap while playing jumps and keeps playing'); await act('play').click();

  // trim to 2.0 - 5.0
  const session = async () => (await idb('kv')).find(x => x.key === 'session').value;
  const range = async () => [await pg.textContent('#trim-a'), await pg.textContent('#trim-b')].join(' ');
  await act('trim').click(); const tb = await pg.locator('#trimBox').boundingBox();
  const drag = async (k, to) => { const g = await pg.locator(`[data-grip=${k}]`).boundingBox(), y = g.y + g.height / 2, x0 = g.x + 22, now = k === 'a' ? g.x + 36 : g.x + 8; await pg.mouse.move(x0, y); await pg.mouse.down(); await pg.mouse.move(x0 + tb.x + tb.width * to / 7 - now, y, { steps: 6 }); await pg.mouse.up(); };
  await drag('a', 2); await drag('b', 5); await toastGone(); await shot('18-trim');
  ok(/^0:0(1\.9|2\.[01]) 0:0(4\.9|5\.[01])$/.test(await range()), 'drag the trim handles: ' + await range());
  await pg.click('[data-act=trimStep][data-k=b][data-d="0.5"]'); await pg.click('[data-act=trimStep][data-k=b][data-d="-0.5"]');
  await act('trimPlay').click(); await pg.waitForTimeout(700); ok(await pg.textContent('#trimPlay') === 'Stop', 'preview the trimmed part'); await act('trimPlay').click();
  await act('trimDone').click(); await pg.waitForSelector('#sheet', { state: 'hidden' }); await pg.waitForTimeout(200); await toastGone(); await shot('19-trimmed');
  ok(/^0:00 \/ 0:0[23]$/.test(await pg.textContent('#clock')) && !!(await session()).trim, 'the studio shows only that part: ' + await pg.textContent('#clock'));
  await act('rec').click(); await pg.waitForSelector('.tb.go.on', { timeout: 8000 }); await pg.waitForSelector('.tb.go:not(.on):not([disabled])', { timeout: 8000 });
  const tc = (await session()).tracks[1].clips;
  ok(tc.length === 3 && Math.abs(tc[1].at - 2) < 0.12 && Math.abs(tc[1].dur - 3) < 0.25, 'records just that part and stops, rest kept: ' + tc.map(c => c.at.toFixed(1) + '-' + (c.at + c.dur).toFixed(1)).join(' '));
  const lt = await pg.evaluate(async () => { const { S } = await import('./js/store.js'), au = await import('./js/audio.js'); return au.mixRange(S.session); });
  ok(Math.abs(lt.to - lt.from - 3) < 0.25, `a saved take would be ${(lt.to - lt.from).toFixed(1)} s, no extra music`);
  const mixed = await pg.evaluate(async () => { const { S } = await import('./js/store.js'), au = await import('./js/audio.js'); const m = await au.mixdown(S.session, () => {}); return (await new OfflineAudioContext(1, 1, 44100).decodeAudioData(m.data)).duration; });
  ok(Math.abs(mixed - 3) < 0.35, `the mixed MP3 is ${mixed.toFixed(1)} s`);
  await act('trim').click(); await act('trimAll').click(); await act('trimDone').click(); await pg.waitForSelector('#sheet', { state: 'hidden' });
  ok(!(await session()).trim && /\/ 0:07/.test(await pg.textContent('#clock')), 'whole song comes back');
  // singing only from 2 to 4 s of a 7 s recording
  const fit = await pg.evaluate(async () => { const au = await import('./js/audio.js'); const pk = Array(56).fill(3); for (let i = 16; i < 32; i++) pk[i] = 80; pk[50] = 100; return au.sungRange({ tracks: [{ kind: 'v', clips: [{ at: 0, from: 0, dur: 7, pk }] }] }); });
  ok(Math.abs(fit.a - 2) < 0.2 && Math.abs(fit.b - 4) < 0.2, `Fit to my singing finds it (${fit.a} to ${fit.b}) and ignores a bump`);

  // effects, mute, extra tracks, playback
  await pg.click('[data-p="Big room"]');
  ok(await pg.inputValue('#fx-rev') === '60', 'preset sets the sliders');
  await pg.click('.trk:nth-child(2) .mute'); ok(await pg.isVisible('.trk:nth-child(2).muted'), 'mute');
  await act('saveTake').click(); ok((await pg.textContent('#toast')).includes('muted'), 'explains muted vocals');
  await pg.click('.trk:nth-child(2) .mute');
  await act('addTrack').click(); ok(await pg.locator('.trk').count() === 3, 'add a vocal track');
  await act('removeTrack').click(); await pg.waitForTimeout(200); ok(await pg.locator('.trk').count() === 2, 'remove it again');
  await act('back').click(); await act('play').click(); await pg.waitForTimeout(1200);
  ok(/^0:0[1-9]/.test(await pg.textContent('#clock')), 'plays'); await act('play').click();
  await act('loop').click(); await pg.$eval('#seek', e => { e.value = 6; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await act('play').click(); await pg.waitForTimeout(2200);
  ok(/^0:0[01]/.test(await pg.textContent('#clock')) && await pg.isVisible('[aria-label=Pause]'), 'loops'); await act('play').click();

  // saving takes
  const save = async () => { await act('saveTake').click(); const l = await pg.textContent('#sheet .chip.on'); await act('doSave').click(); await pg.waitForSelector('#v-playlist.on', { timeout: 30000 }); if (shots && l === 'Final') { await pg.waitForTimeout(700); await pg.screenshot({ path: join(shots, '23-shower.png') }); } return l; };
  const labs = [];
  await act('saveTake').click(); await toastGone(); await shot('06-save'); await act('close').click();
  for (let i = 0; i < 3; i++) { await nav('studio'); labs.push(await save()); }
  ok(labs.join() === 'First take,After practice,Final', 'labels follow the day: ' + labs.join(', '));
  const takes = await idb('takes'), audio = await idb('audio');
  ok(takes.length === 3 && takes.every(t => audio.find(a => a.id === t.audioId)?.data > 50000), 'takes stored with their sound');
  await pg.click('.take .pb');
  ok(await pg.waitForFunction(() => /0:0[1-6] \/ 0:0[89]/.test(document.querySelector('.take .len').textContent), null, { timeout: 6000 }).then(() => true, () => false), 'a take plays: ' + await pg.textContent('.take .len'));
  await toastGone(); await shot('07-playlist'); await pg.click('.take .pb');

  // names
  ok(takes.every(t => t.name === 'At Last') && (await pg.textContent('.take >> nth=0')).includes('At Last'), 'takes are named after the song');
  await pg.click('.take >> nth=0 >> [data-act=rename]'); await shot('20-rename'); await pg.fill('#takeName', "Don't <i>Stop</i>"); await act('doRename').click(); await pg.waitForSelector('#sheet', { state: 'hidden' });
  ok((await pg.textContent('.take >> nth=0 >> .ttl')) === "Don't <i>Stop</i>" && (await idb('takes')).filter(t => t.name === "Don't <i>Stop</i>").length === 1, 'rename a saved take, shown as plain text');
  await toastGone(); await shot('21-names');

  // cover, download, share
  await act('cover').click(); await pg.fill('#coverTitle', 'Vol 1 & <me>'); await pg.click('[data-act=swatch] >> nth=2'); await shot('08-cover'); await act('coverDone').click();
  // a photo for the cover: red on the left, blue on the right, wider than tall
  const pic = join(tmp, 'me.png'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:s=900x1200', '-f', 'lavfi', '-i', 'color=blue:s=900x1200', '-filter_complex', 'hstack', '-frames:v', '1', pic]);
  await act('cover').click(); await pg.setInputFiles('#photo', pic); await pg.waitForSelector('#photoTools:not([hidden])');
  const cp = await pg.locator('#cvPrev').boundingBox(); await pg.mouse.move(cp.x + 50, cp.y + 90); await pg.mouse.down(); await pg.mouse.move(cp.x + 230, cp.y + 90, { steps: 6 }); await pg.mouse.up(); await pg.waitForTimeout(100);
  const rgb = await pg.evaluate(() => [...document.querySelector('#cvPrev').getContext('2d').getImageData(420, 260, 1, 1).data]);
  ok(rgb[0] > 150 && rgb[2] < 40, 'photo cover: dragging moves the photo ' + rgb.slice(0, 3)); await toastGone(); await shot('24-photo');
  await act('coverDone').click(); await pg.waitForSelector('.cover.pic'); await toastGone(); await shot('25-photo-cover');
  await pg.click('[data-to=phone]'); await pg.waitForSelector('#shareGo:not([disabled])'); await toastGone(); await shot('09-share');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#shareGo')]);
  const mp3 = join(tmp, 'take.mp3'); await dl.saveAs(mp3);
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', mp3]));
  ok(/^Vol 1  ?me \d{4}-\d\d-\d\d 3 Final Don't iStopi \d{4}\.mp3$/.test(dl.suggestedFilename()), 'file name: ' + dl.suggestedFilename());
  ok(info.format.tags.album === 'Progress Playlist, Vol 1 & <me>' && info.format.tags.title.startsWith("Don't <i>Stop</i>, Final, ") && info.format.tags.artist === 'Tasha' && info.streams.some(s => s.codec_name === 'mjpeg' && s.width === 1000), 'MP3 carries title, name and cover');
  if (shots) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mp3, '-an', '-c:v', 'copy', join(shots, 'cover-in-mp3.jpg')]);
  const loud = execFileSync('sh', ['-c', `ffmpeg -i "${mp3}" -af volumedetect -vn -f null - 2>&1 | grep max_volume`]).toString();
  ok(parseFloat(loud.split('max_volume:')[1]) > -12, 'mix is not silent:' + loud.split('max_volume:')[1].trimEnd());
  await pg.click('[data-to=tg]'); await pg.waitForSelector('#shareGo:not([disabled])');
  ok((await pg.inputValue('#post')).endsWith(', final'), 'post starts with the song and take'); await pg.click('#sheet .chip:last-child'); await pg.fill('#post', 'Listen to the bridge!'); await shot('26-post'); await pg.waitForSelector('#shareGo:not([disabled])'); await pg.click('#shareGo');
  await pg.waitForSelector('a[href="tg://"]'); await shot('27-sent'); await act('close').click();
  ok(await pg.evaluate(() => window.copied === 'Listen to the bridge!' && window.sharedText === window.copied), 'the post goes along with the takes');
  await act('shareTake').click(); await pg.waitForSelector('[data-to=tg][data-act=shareGo]:not([disabled])'); await pg.click('#sheet [data-to=tg]'); await pg.waitForSelector('#post'); ok(await pg.isEnabled('#shareGo') && await pg.evaluate(() => window.shared.length) === 1, 'one take: write first, then send'); await act('close').click();
  const sent = await pg.evaluate(() => window.shared);
  ok(sent.length === 1 && sent[0].length === 3 && sent[0][0][2] === 'audio/mpeg' && sent[0][0][0].includes('First take'), 'share sheet gets all 3 MP3s, oldest first');
  await pg.evaluate(() => { window.allowShare = false; });
  await pg.click('[data-to=drive]'); await pg.click('#sheet .chip:last-child'); await pg.waitForSelector('#shareGo:not([disabled])');
  const [zdl] = await Promise.all([pg.waitForEvent('download'), pg.click('#shareGo')]);
  const z = join(tmp, 'all.zip'); await zdl.saveAs(z);
  ok(execFileSync('python3', ['-I', '-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),len(z.namelist()))', z]).toString().trim() === 'None 4', 'without a share sheet, everything downloads as one good zip');

  ok((await pg.textContent('#sheet h3')) === 'Saved to your Downloads', 'says so when the file only went to Downloads'); await act('close').click();
  // volume 2
  await act('newVol').click(); await act('doNewVol').click(); await pg.waitForSelector('#v-playlist .chips');
  ok((await pg.textContent('#plist')).includes('No takes yet') && await pg.locator('#v-playlist .chips .chip').count() === 2, 'Vol 2 starts empty and Vol 1 stays');

  // remove takes
  await pg.click('#v-playlist .chips .chip >> nth=0'); await pg.waitForSelector('.take');
  ok(!(await pg.textContent('#v-playlist')).includes("Don't delete"), 'the old "Don\'t delete" line is gone');
  await act('playTake').click(); await pg.waitForSelector('[data-act=playTake][data-on=true]');
  const t0 = await idb('takes'), a0 = (await idb('audio')).length, gone = await pg.getAttribute('.take >> nth=0', 'data-take');
  await act('rename').click(); await shot('29-edit'); await act('remove').click(); await shot('30-remove'); await act('close').click();
  ok((await idb('takes')).length === 3, 'Keep it keeps it');
  const off = async () => { await act('rename').click(); await act('remove').click(); await act('doRemove').click(); await pg.waitForSelector('#sheet', { state: 'hidden' }); };
  await off(); await toastGone(); await shot('31-removed');
  const t1 = await idb('takes'), a1 = await idb('audio');
  ok(JSON.stringify(t1) === JSON.stringify(t0.filter(t => t.id !== gone)) && a1.length === a0 - 1 && !a1.some(a => a.id === 'take-' + gone), 'removing a take while it plays erases just that one');
  await off(); await off(); await pg.reload(); await nav('today');
  const td = { streak: (await pg.textContent('.mirror')).includes('1 day streak'), badges: await pg.locator('.badges > div:not(.off)').count(), listen: await pg.locator('#v-today [data-act=listen]').count(), record: await pg.locator('#v-today [data-act=recordLabel]').count() };
  await shot('32-redo'); ok(td.streak && td.badges === 1 && td.listen === 0 && td.record === 3, JSON.stringify(td) + ' streak and milestones stay, and today can be redone');
  await nav('playlist'); await pg.click('#v-playlist .chips .chip >> nth=0'); ok((await pg.textContent('#plist')).includes('No takes yet'), 'still gone after closing the app');

  } else {
  // one short take to work with
  await nav('studio'); await pg.setInputFiles('#file', song); await pg.waitForSelector('.trk .lane span');
  await act('rec').click(); await pg.waitForFunction(() => document.querySelectorAll('.trk')[1].querySelector('.lane span'), null, { timeout: 15000 });
  await act('saveTake').click(); await act('doSave').click(); await pg.waitForSelector('#v-playlist.on', { timeout: 30000 });

  // journal
  await nav('journal'); await pg.click('.seg [data-mode=day]');
  await pg.fill('#j-worked', 'Bridge, slow <b>x</b>'); await pg.click('[data-v=Okay]'); await pg.waitForTimeout(500);
  await pg.reload(); await nav('journal'); await pg.click('.seg [data-mode=day]');
  ok(await pg.inputValue('#j-worked') === 'Bridge, slow <b>x</b>' && await pg.isVisible('.chip.on[data-v=Okay]'), 'an unfinished note survives closing the app');
  await act('saveNote').click(); await pg.waitForSelector('.je');
  ok(await pg.locator('.je b b').count() === 0, 'notes are shown as plain text');
  await pg.click('.seg [data-mode=sat]'); await pg.fill('#j-q5', 'Breathing before the bridge'); await shot('10-journal-sat'); await act('saveNote').click();
  await pg.waitForFunction(() => document.querySelectorAll('.je').length === 2);
  ok((await pg.textContent('.focus')).includes('Breathing before'), 'focus shows on Journal'); await toastGone(); await pg.click('.seg [data-mode=day]'); await shot('11-journal');

  // check-in day: theirs to pick
  await pg.click('.seg [data-mode=sat]'); ok(!(await pg.textContent('#v-journal')).includes('Saturday check-in') && await pg.inputValue('#checkDay') === '', 'the check-in is weekly, on any day');
  const wd = await pg.evaluate(() => new Date().getDay()); await pg.selectOption('#checkDay', String((wd + 1) % 7)); await nav('today');
  ok(!(await pg.textContent('#v-today')).includes('Weekly check-in'), 'no check-in reminder on other days');
  await nav('journal'); await pg.selectOption('#checkDay', String(wd)); await toastGone(); await shot('28-weekly'); await pg.reload();
  ok((await pg.textContent('#v-today')).includes('Weekly check-in'), 'Today shows the check-in on their day, and the day is remembered');
  await nav('journal'); ok(await pg.inputValue('#j-worked').catch(() => null) !== null && (await pg.textContent('.je .t1')) === 'Weekly check-in', 'a check-in already done today is not asked for again');

  // focus lives on Today too
  await nav('today'); ok((await pg.textContent('#focusCard')).includes('Breathing before'), 'check-in focus shows on Today');
  await act('editFocus').click(); await pg.fill('#focusText', 'Open vowels'); await act('saveFocus').click(); await pg.waitForSelector('[data-act=editFocus]');
  await nav('journal'); ok((await pg.textContent('.focus')).includes('Open vowels'), 'focus set on Today shows on Journal');
  await nav('today'); await act('editFocus').click(); await pg.fill('#focusText', 'Breathing before verse two'); await nav('songs');
  await nav('today'); ok((await pg.textContent('#focusCard')).includes('verse two'), 'focus is kept even without pressing Save');

  // a phone from the first release, with the old Harmony track
  await pg.evaluate(() => new Promise(r => { const q = indexedDB.open('greenroom-studio'); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'); s.get('session').onsuccess = e => { const v = e.target.result; v.value.tracks.splice(2, 0, { id: 'v2', kind: 'v', name: 'Harmony', c: 2, vol: 60, rev: 20, echo: 5, preset: 'Bedroom', mute: false, nudge: 0, clips: [] }); v.value.sel = 'v2'; s.put(v); }; t.oncomplete = () => { q.result.close(); r(); }; }; }));
  await pg.reload(); await nav('studio'); ok(await pg.locator('.trk').count() === 2 && await pg.isVisible('.trk.sel:nth-child(2)'), 'unused Harmony track goes away, lead vocal stays');

  // a take saved before names existed
  await pg.evaluate(() => new Promise(r => { const q = indexedDB.open('greenroom-studio'); q.onsuccess = () => { const t = q.result.transaction('takes', 'readwrite'), s = t.objectStore('takes'); s.getAll().onsuccess = e => { const v = e.target.result[0]; delete v.name; s.put(v); }; t.oncomplete = () => { q.result.close(); r(); }; }; }));
  await pg.reload(); await nav('playlist'); ok((await pg.textContent('.take .ttl')) === 'Add song name', 'older takes offer to add a name');
  await act('rename').click(); await pg.fill('#takeName', 'Golden'); await act('doRename').click(); await pg.waitForSelector('#sheet', { state: 'hidden' });
  await nav('studio'); await act('saveTake').click(); await pg.fill('#takeName', 'My Song'); await act('close').click();

  // the mirror
  await nav('today'); const lip = await pg.textContent('#lip'), mb = await pg.locator('.mirror').boundingBox(); await pg.mouse.click(mb.x + mb.width * .75, mb.y + 60);
  ok(await pg.locator('.fly').count() > 5 && await pg.textContent('#lip') !== lip, 'tapping the mirror sparkles and writes a new note'); await pg.waitForTimeout(300); if (shots) await pg.screenshot({ path: join(shots, '22-sparkle.png') });
  await pg.waitForTimeout(1200); ok(await pg.locator('.fly').count() === 0, 'sparkles clean up after themselves');

  // songs
  await nav('songs'); await pg.fill('#newSong', 'At Last'); await pg.press('#newSong', 'Enter'); await pg.waitForSelector('.song');
  await pg.fill('#newSong', 'Golden'); await pg.press('#newSong', 'Enter'); await pg.waitForFunction(() => document.querySelectorAll('.song').length === 2);
  await pg.click('.song >> nth=0'); await pg.click('[data-g="0"]'); await shot('12-songs');
  ok((await pg.textContent('.grp >> nth=0')).includes('At Last'), 'tap a song to move it');
  await nav('guide'); await pg.waitForFunction(() => [...document.querySelectorAll('.pg img')].slice(0, 2).every(i => i.complete && i.naturalWidth)); await shot('13-guide');
  ok(await pg.locator('.pg').count() > 1 && (await pg.textContent('#pgNum')).startsWith('Page 1 of'), 'the guidebook shows its pages');
  await pg.click('[data-book=next]'); await pg.waitForFunction(() => document.getElementById('pgNum').textContent.startsWith('Page 2 '));
  ok(await pg.evaluate(() => document.getElementById('book').scrollLeft > 0), 'the next button turns the page sideways'); await shot('13b-guide-page2');
  const pics = (await (await import('node:fs/promises')).readdir(new URL('../app/guidebook/', import.meta.url))).filter(f => /^page-\d+\.webp$/.test(f)).length;
  ok(pics === GB_PAGES, `the page count matches the page pictures (${pics})`);
  await pg.click('.pg >> nth=1'); await pg.waitForSelector('.zoom'); await shot('13c-guide-zoom'); await pg.click('[data-book=unzoom]');
  ok(await pg.locator('.zoom').count() === 0, 'tapping a page shows it bigger, and Close puts it back');
  ok((await pg.request.get(new URL('guidebook/guidebook.pdf', pg.url()).href)).ok() && await pg.locator('[data-book=pdf]').count() === 1, 'the PDF is there with a button to save it');
  ok(!GB_LINK || ((await pg.getAttribute('.bookways a', 'href')) === GB_LINK && !GB_LINK.includes('/edit')), 'the view-online link is there and is never an edit link');
  await nav('today'); await shot('14-today');
  ok((await pg.textContent('#v-today')).includes('Breathing before') && await pg.locator('.badges > div:not(.off)').count() === 2 && (await pg.textContent('.mirror')).includes('1 day streak') && await pg.locator('.mirror .bulbs .y').count() === 1, 'Today shows focus, streak and milestones');
  await pg.locator('.badges').scrollIntoViewIfNeeded(); await shot('15-today-end');
  await pg.setViewportSize({ width: 320, height: 568 });
  for (const t of ['today', 'studio', 'playlist', 'journal', 'songs', 'guide']) { await nav(t); const w = await pg.evaluate(() => { const v = document.querySelector('.view.on'); return v.scrollWidth - v.clientWidth; }); if (w > 0) ok(false, `${t} overflows a small phone by ${w}px`); }
  await nav('studio'); await shot('16-small-studio'); await pg.setViewportSize({ width: 390, height: 844 });

  // offline
  await pg.evaluate(() => navigator.serviceWorker.ready); await pg.reload(); await cx.setOffline(true); await pg.reload(); await pg.waitForSelector('#v-today h2');
  ok(await pg.textContent('#v-today h2') === 'hey Tasha', 'opens offline');
  await nav('studio'); await act('saveTake').click(); await act('doSave').click(); await pg.waitForSelector('#v-playlist.on', { timeout: 30000 });
  ok((await idb('takes')).length === 2, 'mixes and saves a take offline'); await cx.setOffline(false);

  // an update that also changes the data layout
  await pg.evaluate(() => caches.open('someone-elses-app'));
  const before = [await idb('takes'), await idb('notes'), await idb('songs'), await idb('volumes'), (await idb('audio')).map(a => a.data)];
  const dbjs = readFileSync(join(app, 'js/db.js'), 'utf8');
  writeFileSync(join(app, 'js/db.js'), dbjs.replace("  },\n];\nexport const DATA_VERSION", "  },\n  db => { db.createObjectStore('badges', { keyPath: 'id' }); },\n];\nexport const DATA_VERSION"));
  stamp();
  await nav('journal'); await pg.click('.seg [data-mode=day]'); await pg.focus('#j-well');
  await pg.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); }); await pg.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()).waiting);
  await pg.waitForTimeout(300); ok(!(await pg.isVisible('#update')), 'no update notice while typing');
  await pg.fill('#j-well', 'typed during update'); await pg.evaluate(() => document.activeElement.blur());
  await pg.waitForSelector('#update:not([hidden])'); ok(true, 'update notice appears after'); await shot('17-update');
  await Promise.all([pg.waitForNavigation(), pg.click('#update')]); await pg.waitForSelector('#v-today h2');
  const after = [await idb('takes'), await idb('notes'), await idb('songs'), await idb('volumes'), (await idb('audio')).map(a => a.data)];
  ok(JSON.stringify(before) === JSON.stringify(after), 'every take, note, song and cover is still there after the update');
  ok(await pg.evaluate(() => new Promise(r => { const q = indexedDB.open('greenroom-studio'); q.onsuccess = () => { r(q.result.version); q.result.close(); }; })) === 2, 'the new data layout is in place');
  const cs = await pg.evaluate(() => caches.keys());
  ok(cs.length === 2 && cs.includes('someone-elses-app'), 'old app files cleaned up, other apps left alone');
  await nav('journal'); await pg.click('.seg [data-mode=day]'); ok(await pg.inputValue('#j-well') === 'typed during update', 'the half-typed note survived too');

  // a quiet rule check: longest streaks, layering
  const logic = await pg.evaluate(async () => { const s = await import('./js/store.js'); const d = ['2026-03-07', '2026-03-08', '2026-03-09'];
    return [s.streak(d, '2026-03-09'), s.streak(d, '2026-03-10'), s.streak(d, '2026-03-11'), s.longestStreak([...d, '2026-01-01'])].join(); });
  ok(logic === '3,3,0,3', 'streak rules');
  }
  ok(outside.length === 0, 'nothing was requested from any other site');
  ok(errors.length === 0, 'no errors ' + errors.join(' | '));
} catch (e) { ok(false, e.stack); await shot('zz-fail-' + PART); console.log(errors); }
await browser.close(); server.kill();
console.log(fails ? `\n${fails} FAILED` : '\nAll good');
process.exit(fails ? 1 : 0);
