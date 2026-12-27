// The studio's sound engine: playing tracks with effects, recording from the
// mic in time with the karaoke track, and mixing down to one MP3.
import * as db from './db.js';

export const MAX_LEN = 12 * 60;          // seconds; longer files run phones out of memory
export const PEAK_RATE = 8;              // waveform bars stored per second
export const PRESETS = {
  Clean: { rev: 0, echo: 0 }, Bedroom: { rev: 20, echo: 5 }, 'Big room': { rev: 60, echo: 15 },
  Stage: { rev: 40, echo: 30 }, Radio: { rev: 15, echo: 45 },
};

let ctx = null;
const buffers = new Map();               // audioId -> decoded AudioBuffer

export function getCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  return ctx;
}
// iPhone: 'playback' keeps sound on when the ring switch is off.
export const audioMode = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* older phones */ } };
// Must be called straight from a tap, before any waiting.
export function unlock() {
  const c = getCtx();
  return c.state === 'running' ? Promise.resolve() : c.resume().catch(() => {});
}

/* ---------- decoding ---------- */
const decode = data => new Promise((ok, no) => {
  const p = getCtx().decodeAudioData(data.slice(0), ok, no);
  if (p && p.catch) p.catch(no);
});
function toMono(b) {
  if (b.numberOfChannels === 1) return b;
  const m = getCtx().createBuffer(1, b.length, b.sampleRate), o = m.getChannelData(0);
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < o.length; i++) o[i] += d[i] / b.numberOfChannels; }
  return m;
}
function peaksOf(b) {
  const d = b.getChannelData(0), step = b.sampleRate / PEAK_RATE, out = [];
  for (let i = 0; i < d.length; i += step) {
    let m = 0;
    for (let j = Math.floor(i), e = Math.min(d.length, i + step); j < e; j += 16) { const v = Math.abs(d[j]); if (v > m) m = v; }
    out.push(m);
  }
  const mx = Math.max(...out.slice(0, 20000), 0.0001);
  return out.map(v => Math.round(v / mx * 100));
}
// Phone mics record at wildly different levels, and karaoke files vary too, so
// every clip is brought to a set loudness. It goes by the loud stretches of
// singing, not the single highest peak: one bump or breath pop would otherwise
// hold the whole vocal down.
const TARGET = { k: 0.13, v: 0.17 }, MAX_BOOST = 40;
function loudness(b, from, dur) {
  const d = b.getChannelData(0), sr = b.sampleRate, win = Math.floor(sr * 0.05), w = [];
  for (let i = Math.floor(from * sr), end = Math.min(d.length, (from + dur) * sr) - win; i < end; i += win) {
    let sum = 0;
    for (let j = i; j < i + win; j += 2) sum += d[j] * d[j];
    w.push(Math.sqrt(sum * 2 / win));
  }
  if (!w.length) return 0;
  w.sort((x, y) => x - y);
  const top = w[Math.floor(w.length * 0.9)], sung = w.filter(v => v > top * 0.25 && v <= top * 1.5);
  return Math.sqrt(sung.reduce((n, v) => n + v * v, 0) / (sung.length || 1));
}
function levelClip(clip, kind, b) {
  const l = loudness(b, clip.from, clip.dur);
  clip.gain = l < 0.0005 ? 1 : Math.max(0.2, Math.min(kind === 'v' ? MAX_BOOST : 6, TARGET[kind] / l));
  clip.lv = 2;                           // which leveling this gain came from
  return l;
}
export const clipsOf = s => s.tracks.flatMap(t => t.clips);
export async function ensureBuffers(session) {
  const need = new Set(clipsOf(session).map(c => c.audioId));
  for (const k of [...buffers.keys()]) if (!need.has(k)) buffers.delete(k);
  for (const id of need) {
    if (buffers.has(id)) continue;
    const rec = await db.get('audio', id);
    if (!rec) throw new Error('missing audio');
    const b = await decode(rec.data);
    buffers.set(id, rec.mono ? toMono(b) : b);
  }
  // Recordings from before leveling existed get it now.
  for (const t of session.tracks) for (const c of t.clips) if (c.lv !== 2) levelClip(c, t.kind, buffers.get(c.audioId));
}
export async function loadKaraoke(file, audioId) {
  const data = await file.arrayBuffer();
  const b = await decode(data);
  if (b.duration > MAX_LEN) throw Object.assign(new Error('long'), { tooLong: true });
  await db.put('audio', { id: audioId, type: file.type, data });
  buffers.set(audioId, b);
  const clip = { audioId, at: 0, from: 0, dur: b.duration, gain: 1, pk: peaksOf(b) };
  levelClip(clip, 'k', b);
  return clip;
}

/* ---------- the mixer (same one for live playback and the final mix) ---------- */
function impulse(c) {
  const len = Math.floor(c.sampleRate * 2.4), b = c.createBuffer(2, len, c.sampleRate);
  let seed = 7;
  for (let ch = 0; ch < 2; ch++) {
    const a = b.getChannelData(ch);
    for (let i = 0; i < len; i++) { seed = (seed * 16807) % 2147483647; a[i] = (seed / 1073741824 - 1) * Math.pow(1 - i / len, 2.6); }
  }
  return b;
}
function setTrack(n, t, now) {
  const set = (p, v) => (now == null ? (p.value = v) : p.setTargetAtTime(v, now, 0.015));
  const radio = t.preset === 'Radio';
  set(n.in.gain, t.mute ? 0 : t.vol / 100);
  set(n.wet.gain, t.rev / 100 * 1.3);
  set(n.eg.gain, t.echo / 100 * 0.7);
  set(n.hp.frequency, radio ? 350 : t.kind === 'v' ? 80 : 10);
  set(n.lp.frequency, radio ? 3500 : 20000);
}
// Keeps loud mixes from distorting. It adds about 6 ms, so the delay check goes through one too.
const LIMITER_DELAY = 0.006, SQUASH_DELAY = 0.006;
function limiter(c) {
  const lim = c.createDynamicsCompressor();
  lim.threshold.value = -3; lim.knee.value = 2; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.15;
  lim.connect(c.destination);
  return lim;
}
function mixer(c, session) {
  const master = c.createGain();
  master.connect(limiter(c));
  const conv = c.createConvolver(), dl = c.createDelay(1), fb = c.createGain();
  conv.buffer = impulse(c); conv.connect(master);
  dl.delayTime.value = 0.32; fb.gain.value = 0.35;
  dl.connect(fb); fb.connect(dl); dl.connect(master);
  const tracks = new Map();
  for (const t of session.tracks) {
    const n = { in: c.createGain(), hp: c.createBiquadFilter(), lp: c.createBiquadFilter(), wet: c.createGain(), eg: c.createGain() };
    n.hp.type = 'highpass'; n.lp.type = 'lowpass';
    n.hp.connect(n.lp);
    if (t.kind === 'v') {                // evens out loud and soft singing so words don't get lost
      const sq = n.sq = c.createDynamicsCompressor();
      sq.threshold.value = -20; sq.knee.value = 10; sq.ratio.value = 3; sq.attack.value = 0.005; sq.release.value = 0.2;
      sq.connect(n.in);
    }
    n.in.connect(n.hp);
    n.lp.connect(master); n.lp.connect(n.wet); n.wet.connect(conv); n.lp.connect(n.eg); n.eg.connect(dl);
    setTrack(n, t);
    tracks.set(t.id, n);
  }
  return { master, tracks, sources: [] };
}
function schedule(c, mx, session, when, from, to, skipId) {
  for (const t of session.tracks) {
    if (t.id === skipId) continue;
    for (const clip of t.clips) {
      const buf = buffers.get(clip.audioId);
      if (!buf) continue;
      // vocals start a hair early to make up for the time their compressor takes
      const at = clip.at + (t.nudge || 0) / 1000 - (t.kind === 'v' ? SQUASH_DELAY : 0), s = Math.max(from, at), e = Math.min(to, at + clip.dur);
      if (e - s < 0.02) continue;
      const src = c.createBufferSource(), g = c.createGain(), t0 = when + s - from, t1 = t0 + e - s;
      src.buffer = buf;
      // tiny fades so joins don't click
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(clip.gain, t0 + 0.005);
      g.gain.setValueAtTime(clip.gain, t1 - 0.005); g.gain.linearRampToValueAtTime(0, t1);
      src.connect(g); g.connect(mx.tracks.get(t.id).sq || mx.tracks.get(t.id).in);
      src.start(t0, clip.from + s - at, e - s);
      mx.sources.push(src);
    }
  }
}
export const vocalEnd = s => Math.max(0, ...s.tracks.filter(t => t.kind === 'v').flatMap(t => t.clips.map(c => c.at + c.dur)));
export const length = s => Math.max(0, ...clipsOf(s).map(c => c.at + c.dur));

/* ---------- playback ---------- */
let live = null;                         // { mx, t0, from }
export const isPlaying = () => !!live;
export const position = () => (live ? Math.max(live.from, ctx.currentTime - live.t0 + live.from) : null);
function begin(session, from, when, to = Infinity, skipId) {
  stopLive();
  const mx = mixer(ctx, session);
  schedule(ctx, mx, session, when, from, to, skipId);
  live = { mx, t0: when, from };
}
export function stopLive() {
  if (!live) return 0;
  const p = position(), { mx } = live;
  live = null;
  mx.master.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
  setTimeout(() => { mx.sources.forEach(s => { try { s.stop(); } catch { /* not started */ } }); mx.master.disconnect(); }, 80);
  return p;
}
export async function play(session, from, to) {
  audioMode('playback');
  const u = unlock();
  await ensureBuffers(session);
  await u;
  begin(session, from, ctx.currentTime + 0.05, to);
}
export function applyFx(session) {
  if (live) for (const t of session.tracks) { const n = live.mx.tracks.get(t.id); if (n) setTrack(n, t, ctx.currentTime); }
}

/* ---------- mic ---------- */
const isApple = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
function recType() {
  const list = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
  if (isApple) list.unshift('audio/mp4');
  return list.find(t => MediaRecorder.isTypeSupported(t)) || '';
}
const wait = ms => new Promise(r => setTimeout(r, ms));

// Opens the mic and starts MediaRecorder. How late a phone's recorder really
// starts is unknowable, so a short beep is mixed into the recording only (the
// singer never hears it) at a known moment. Finding it afterwards tells us
// exactly where the recording sits in time.
async function capture(onLost) {
  audioMode('play-and-record');
  const c = getCtx(), u = unlock();
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Object.assign(new Error('no mic'), { name: 'NotSupportedError' });
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  const nodes = [];
  const release = () => { stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); nodes.forEach(n => n.disconnect()); audioMode('playback'); };
  try {
    await u; await unlock();
    if (c.state !== 'running') throw new Error('audio not running');
    const mic = c.createMediaStreamSource(stream), gate = c.createGain(), out = c.createMediaStreamDestination();
    try { out.channelCount = 1; } catch { /* stereo is fine, it gets folded later */ }
    gate.gain.value = 0;
    mic.connect(gate); gate.connect(out);
    nodes.push(mic, gate);
    const type = recType(), rec = new MediaRecorder(out.stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 160000 });
    const parts = [];
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    const started = new Promise(r => { rec.onstart = r; });
    rec.start();
    const roughStart = c.currentTime;
    await Promise.race([started, wait(1000)]);
    await wait(150);
    const mark = c.currentTime + 0.1;
    const osc = c.createOscillator(), og = c.createGain();
    osc.frequency.value = 1500; og.gain.value = 0.6;
    osc.connect(og); og.connect(out); osc.start(mark); osc.stop(mark + 0.02);
    nodes.push(og);
    gate.gain.setValueAtTime(0, mark); gate.gain.setValueAtTime(1, mark + 0.1);
    stream.getAudioTracks()[0].onended = () => onLost?.();
    const inLat = stream.getAudioTracks()[0].getSettings?.().latency;
    return {
      mark, inLat, release,
      async stop() {
        const stopped = new Promise(r => { rec.onstop = r; });
        if (rec.state !== 'inactive') rec.stop(); else rec.onstop();
        await Promise.race([stopped, wait(3000)]);
        release();
        const blob = new Blob(parts, { type: rec.mimeType || type || 'audio/mp4' });
        const data = await blob.arrayBuffer();
        const buf = toMono(await decode(data));
        const d = buf.getChannelData(0), lim = Math.min(d.length, buf.sampleRate * 4);
        let i = 0;
        while (i < lim && Math.abs(d[i]) < 0.15) i++;
        // markPos: where the moment `mark` falls inside the recording
        return { data, type: blob.type, buf, markPos: i < lim ? i / buf.sampleRate : mark - roughStart };
      },
    };
  } catch (e) { release(); throw e; }
}

// Time for sound to leave the phone, reach the singer and come back through
// the mic path. Measured with the delay check if they ran it, else estimated.
const phoneDelay = (measured, inLat) =>
  measured ?? Math.min(0.5, (ctx.outputLatency || ctx.baseLatency || 0.015) + (inLat || 0.012) + LIMITER_DELAY);

let session4rec = null;
// Counts in, then records onto trackId from `from`. Resolves once singing starts.
// Mid-song, the music plays under the count so the singer can find their note.
export async function record(session, trackId, from, { to, measured, onCount, cancelled, onLost }) {
  const cap = await capture(onLost);
  try {
    await ensureBuffers(session);
    const BEAT = 0.8, start = Math.max(ctx.currentTime, cap.mark) + 0.15 + BEAT * 3;
    const lead = from >= BEAT * 3 ? BEAT * 3 : 0;
    begin(session, from - lead, start - lead, to, trackId);
    session4rec = { cap, start, from, measured };
    for (let last = 0; ;) {
      const left = start - ctx.currentTime;
      if (left <= 0) break;
      const n = Math.min(3, Math.ceil(left / BEAT));
      if (n !== last) onCount(last = n);
      if (cancelled()) { stopLive(); await cap.stop().catch(() => {}); session4rec = null; return false; }
      if (ctx.state !== 'running') throw new Error('audio stopped');
      await wait(30);
    }
    return true;
  } catch (e) { stopLive(); cap.release(); session4rec = null; throw e; }
}
export async function stopRecord(audioId) {
  const { cap, start, from, measured } = session4rec;
  session4rec = null;
  const lat = phoneDelay(measured, cap.inLat);
  const sung = stopLive() - from;
  await wait(lat * 1000 + 200);          // let the last note arrive
  const r = await cap.stop();
  const lead = Math.max(0, r.markPos + (start - cap.mark) + lat);
  const dur = Math.min(r.buf.duration - lead, sung);
  if (!(dur > 0.3)) return null;
  await db.put('audio', { id: audioId, type: r.type, data: r.data, mono: true });
  buffers.set(audioId, r.buf);
  // Peaks are taken past the marker beep, so quiet singing still shows.
  const body = Math.floor(lead * PEAK_RATE), pk = peaksOf(ctxSlice(r.buf, lead));
  const clip = { audioId, at: from, from: lead, dur, gain: 1, pk: [...Array(body).fill(0), ...pk] };
  return { quiet: levelClip(clip, 'v', r.buf) < 0.0015, clip };
}
function ctxSlice(b, from) {
  const s = Math.floor(from * b.sampleRate), d = b.getChannelData(0).subarray(s);
  return { sampleRate: b.sampleRate, getChannelData: () => d };
}

/* ---------- delay check ---------- */
// Plays clicks and listens for them. Returns seconds, or null if not heard clearly.
export async function measureDelay() {
  stopLive();
  const cap = await capture();
  const N = 6, gap = 0.7, bus = limiter(ctx), first = Math.max(ctx.currentTime, cap.mark) + 0.5;
  for (let i = 0; i < N; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = first + i * gap;
    o.frequency.value = 2000; g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.03);
  }
  await wait((first + N * gap - ctx.currentTime) * 1000 + 100);
  bus.disconnect();
  const r = await cap.stop(), d = r.buf.getChannelData(0), sr = r.buf.sampleRate, found = [];
  for (let i = 0; i < N; i++) {
    const s = Math.floor((r.markPos + first + i * gap - cap.mark) * sr), e = Math.min(d.length, s + Math.floor(0.6 * sr));
    let pk = 0, sum = 0;
    for (let j = s; j < e; j++) { const v = Math.abs(d[j]); sum += v; if (v > pk) pk = v; }
    if (pk < 0.002 || pk < 8 * sum / (e - s)) continue;      // no clear click over the room noise
    let j = s;
    while (Math.abs(d[j]) < pk * 0.35) j++;
    found.push((j - s) / sr);
  }
  found.sort((a, b) => a - b);
  const mid = found[Math.floor(found.length / 2)];
  return found.filter(x => Math.abs(x - mid) < 0.012).length >= 4 ? mid : null;
}

/* ---------- mix down ---------- */
// What a saved take covers: from the first vocal to just past the last one,
// and never outside the trimmed part. Null if there's no vocal in there.
export function mixRange(session) {
  const { a, b } = session.trim || { a: 0, b: Infinity };
  const v = session.tracks.filter(t => t.kind === 'v' && !t.mute).flatMap(t => t.clips.map(c => {
    const at = c.at + (t.nudge || 0) / 1000;
    return { a: Math.max(a, at), b: Math.min(b, at + c.dur) };
  })).filter(c => c.b - c.a > 0.3);
  if (!v.length) return null;
  return { from: Math.max(0, Math.min(...v.map(c => c.a))), to: Math.min(b, Math.max(...v.map(c => c.b)) + 2) };
}
// Where the actual singing starts and stops, judged from the waveform.
export function sungRange(session) {
  let a = Infinity, b = -Infinity;
  for (const t of session.tracks) {
    if (t.kind !== 'v' || t.mute) continue;
    for (const c of t.clips) {
      const pk = c.pk.slice(Math.floor(c.from * PEAK_RATE), Math.ceil((c.from + c.dur) * PEAK_RATE));
      const floor = [...pk].sort((x, y) => x - y)[Math.floor(pk.length * 0.95)] * 0.25;
      // needs company within half a second, so a lone bump doesn't count
      const on = pk.map((v, i) => v > floor && pk.slice(Math.max(0, i - 4), i + 5).filter(x => x > floor).length >= 3);
      const i = on.indexOf(true), j = on.lastIndexOf(true), at = c.at + (t.nudge || 0) / 1000;
      if (i < 0) continue;
      a = Math.min(a, at + i / PEAK_RATE); b = Math.max(b, at + (j + 1) / PEAK_RATE);
    }
  }
  return b > a ? { a, b } : null;
}
export async function mixdown(session, onProgress) {
  await ensureBuffers(session);
  const { from, to } = mixRange(session), dur = to - from, fade = Math.min(1.6, to - from, Math.max(0.4, to - vocalEnd(session)));
  const SR = 44100, off = new OfflineAudioContext(2, Math.ceil(dur * SR), SR), mx = mixer(off, session);
  schedule(off, mx, session, 0, from, to);
  mx.master.gain.setValueAtTime(1, dur - fade); mx.master.gain.linearRampToValueAtTime(0, dur);
  const out = await off.startRendering();
  const L = out.getChannelData(0).slice(), R = out.getChannelData(1).slice();
  const data = await new Promise((ok, no) => {
    const w = new Worker(new URL('./mp3-worker.js', import.meta.url));
    w.onmessage = e => { if (e.data.done) { w.terminate(); ok(e.data.done); } else onProgress(e.data.progress); };
    w.onerror = e => { w.terminate(); no(new Error(e.message || 'encoder')); };
    w.postMessage({ L, R, sr: SR }, [L.buffer, R.buffer]);
  });
  return { data, type: 'audio/mpeg', dur };
}
