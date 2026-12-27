// Is a quiet phone mic loud enough in the finished take? Needs Playwright and ffmpeg.
//   node tests/level.mjs [app folder]
import { createRequire } from 'node:module';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url)), app = process.argv[2] || join(root, 'app'), tmp = mkdtempSync(join(tmpdir(), 'greenroom-level-'));
const song = join(tmp, 'song.wav');
// A loud, mastered-sounding backing track, kept below 500 Hz so the 1 kHz "voice" can be told apart from it.
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=200:d=5', '-af', 'volume=4dB', song]);
const PORT = 9000 + Math.floor(Math.random() * 900), server = spawn('node', [join(root, 'tools/serve.mjs'), PORT, app]);
await new Promise(r => server.stdout.once('data', r));
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const band = (f, freq) => +/mean_volume: (-?[\d.]+)/.exec(spawnSync('ffmpeg', ['-i', f, '-vn', '-af', `atrim=0.5:4,bandpass=f=${freq}:width_type=h:w=80,volumedetect`, '-f', 'null', '-']).stderr)[1];
let fails = 0;
await Promise.all([['normal mic', 0.15, 0], ['quiet mic', 0.02, 0], ['quiet mic with a loud bump', 0.02, 0.5]].map(async ([name, amp, bump], n) => {
  const p = await (await browser.newContext({ acceptDownloads: true })).newPage();
  p.on('pageerror', e => { console.log('FAIL ', e.message); fails++; });
  await p.addInitScript(([a, b]) => {
    navigator.mediaDevices.getUserMedia = async () => {
      const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(), d = c.createMediaStreamDestination();
      o.frequency.value = 1000; g.gain.value = a / 2; l.frequency.value = 1.5; lg.gain.value = a / 2;
      l.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(d); o.start(); l.start();
      if (b) { const k = c.createOscillator(), kg = c.createGain(); k.frequency.value = 90; kg.gain.value = b; k.connect(kg); kg.connect(d); k.start(c.currentTime + 4.5); k.stop(c.currentTime + 4.55); }
      return d.stream;
    };
  }, [amp, bump]);
  await p.goto(`http://localhost:${PORT}/`); await p.click('[data-act=welcomeDone]'); await p.click('nav [data-tab=studio]');
  await p.setInputFiles('#file', song); await p.waitForSelector('.trk .lane span'); await p.click('[data-act=rec]');
  await p.waitForSelector('.trk:nth-child(2) .lane span', { timeout: 20000 });
  await p.click('[data-act=saveTake]'); await p.click('[data-act=doSave]'); await p.waitForSelector('.take', { timeout: 30000 });
  await p.evaluate(() => { navigator.canShare = () => false; });
  await p.click('[data-to=phone]'); await p.waitForSelector('#shareGo:not([disabled])');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#shareGo')]);
  const f = join(tmp, n + '.mp3'); await dl.saveAs(f);
  const voice = band(f, 1000), track = band(f, 200), good = voice > track - 4 && voice < track + 9;
  if (!good) fails++;
  console.log(`${good ? 'ok   ' : 'FAIL '} ${name}: voice ${voice} dB, track ${track} dB, voice is ${(voice - track).toFixed(1)} dB against the track`);
}));
await browser.close(); server.kill(); process.exit(fails ? 1 : 0);
