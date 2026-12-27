// Turns the finished mix into an MP3 off the main thread, so the app stays smooth.
/* global importScripts, lamejs */
importScripts('../vendor/lame.js');
onmessage = ({ data: { L, R, sr } }) => {
  const enc = new lamejs.Mp3Encoder(2, sr, 128), N = 1152, parts = [];
  const i16 = f => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) o[i] = Math.max(-1, Math.min(1, f[i])) * 32767; return o; };
  for (let i = 0, n = 0; i < L.length; i += N, n++) {
    const b = enc.encodeBuffer(i16(L.subarray(i, i + N)), i16(R.subarray(i, i + N)));
    if (b.length) parts.push(new Uint8Array(b));
    if (n % 300 === 0) postMessage({ progress: i / L.length });
  }
  const last = enc.flush();
  if (last.length) parts.push(new Uint8Array(last));
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  postMessage({ done: out.buffer }, [out.buffer]);
};
