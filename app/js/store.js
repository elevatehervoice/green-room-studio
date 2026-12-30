// The app's state in memory, plus the rules for streaks, labels and notes.
import * as db from './db.js';

export const LABELS = ['First take', 'After practice', 'Final'];
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const newSession = () => ({
  sel: 'v1',
  tracks: [
    { id: 'k', kind: 'k', name: 'Karaoke track', c: 0, vol: 80, rev: 0, echo: 0, preset: 'Clean', mute: false, file: '', clips: [] },
    { id: 'v1', kind: 'v', name: 'Lead vocal', c: 1, vol: 85, rev: 20, echo: 5, preset: 'Bedroom', mute: false, nudge: 0, clips: [] },
  ],
});

export const S = {
  settings: { key: 'settings', name: '', welcomed: false, delay: null, checkDay: null },
  session: newSession(),
  drafts: { key: 'drafts', day: null, sat: null },
  focus: null,
  removed: { key: 'removed', n: 0, days: [] },
  takes: [], notes: [], songs: [], volumes: [],
};

export async function load() {
  const [kv, takes, notes, songs, volumes] = await Promise.all(['kv', 'takes', 'notes', 'songs', 'volumes'].map(db.all));
  const k = Object.fromEntries(kv.map(x => [x.key, x]));
  Object.assign(S.settings, k.settings);
  Object.assign(S.drafts, k.drafts);
  S.focus = k.focus || null;
  Object.assign(S.removed, k.removed);
  if (k.session) S.session = k.session.value;
  // Early versions started with a Harmony track. Drop it if unused, keep it if it was sung on.
  const h = S.session.tracks.find(t => t.id === 'v2');
  if (h && !h.clips.length && !h.undo?.length) {
    S.session.tracks = S.session.tracks.filter(t => t !== h);
    if (S.session.sel === 'v2') S.session.sel = 'v1';
  } else if (h?.name === 'Harmony') h.name = 'Vocal 2';
  S.takes = takes.sort((a, b) => b.at - a.at);
  S.notes = notes.sort((a, b) => b.at - a.at);
  S.songs = songs.sort((a, b) => a.at - b.at);
  S.volumes = volumes.sort((a, b) => a.n - b.n);
  if (!S.volumes.length) {
    const v = { id: 'vol1', n: 1, at: Date.now(), title: 'Vol 1', c: 0 };
    await db.put('volumes', v);
    S.volumes.push(v);
  }
}

export const saveSettings = () => db.put('kv', S.settings);
export const saveDrafts = () => db.put('kv', S.drafts);
export const saveSession = () => db.put('kv', { key: 'session', value: S.session });

/* ---------- days ---------- */
export const dayKey = (d = new Date()) =>
  d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const keyDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (k, n) => { const d = keyDate(k); d.setDate(d.getDate() + n); return dayKey(d); };
export function dayName(k) {
  const t = dayKey();
  if (k === t) return 'Today';
  if (k === addDays(t, -1)) return 'Yesterday';
  const d = keyDate(k);
  if (k < t && k > addDays(t, -7)) return d.toLocaleDateString([], { weekday: 'long' });
  const o = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
  return d.toLocaleDateString([], o);
}

/* ---------- streak and takes ---------- */
// Today not recorded yet doesn't break the streak; a fully missed day does.
export function streak(days, today = dayKey()) {
  const set = new Set(days);
  let k = set.has(today) ? today : addDays(today, -1), n = 0;
  while (set.has(k)) { n++; k = addDays(k, -1); }
  return n;
}
export function longestStreak(days) {
  const set = new Set(days);
  let best = 0;
  for (const d of set) {
    if (set.has(addDays(d, -1))) continue;
    let n = 1;
    while (set.has(addDays(d, n))) n++;
    best = Math.max(best, n);
  }
  return best;
}
export const takesOn = day => S.takes.filter(t => t.day === day);
export const nextLabel = () => {
  const done = takesOn(dayKey()).map(t => t.label);
  return LABELS.find(l => !done.includes(l)) || 'Final';
};
export const curVol = () => S.volumes[S.volumes.length - 1];
export const volTakes = id => S.takes.filter(t => t.volId === id);

export async function addTake({ data, type, dur, label, name }) {
  const id = uid(), now = new Date();
  const take = { id, volId: curVol().id, day: dayKey(now), at: +now, label, name, dur, audioId: 'take-' + id, size: data.byteLength };
  // One transaction, so a take never shows up without its sound.
  await db.putMany({ takes: [take], audio: [{ id: take.audioId, type, data }] });
  S.takes.unshift(take);
  return take;
}
export async function renameTake(id, name) {
  const t = S.takes.find(x => x.id === id);
  await db.put('takes', { ...t, name });
  t.name = name;
}
// Takes a take off the playlist for good, sound and all. The practice still
// happened, so its day and count are kept for streaks and milestones.
export async function removeTake(id) {
  const t = S.takes.find(x => x.id === id);
  const removed = { key: 'removed', n: S.removed.n + 1, days: [...new Set([...S.removed.days, t.day])] };
  await db.write(['takes', 'audio', 'kv'], s => { s.takes.delete(id); s.audio.delete(t.audioId); s.kv.put(removed); });
  S.removed = removed;
  S.takes = S.takes.filter(x => x.id !== id);
}
export const practiceDays = () => [...S.takes.map(t => t.day), ...S.removed.days];
export const takeCount = () => S.takes.length + S.removed.n;
export async function startVolume() {
  const n = curVol().n + 1;
  const v = { id: 'vol' + n, n, at: Date.now(), title: 'Vol ' + n, c: (n - 1) % 5 };
  await db.put('volumes', v);
  S.volumes.push(v);
}

/* ---------- journal ---------- */
export const DAYQ = [['worked', 'What I worked on'], ['well', 'What went well'], ['next', 'What to work on next time']];
export const FEEL = ['Easy', 'Okay', 'Tight', 'Tired', 'Hoarse'];
export const SATQ = [
  ['q1', 'What got better this week?'], ['q2', 'What kept tripping me up?'], ['q3', 'What did I hear in my take?'],
  ['q4', 'What feedback did I get in class, and what felt true about it?'], ['q5', 'My one focus for next week'],
  ['q6', 'Do I need a lesson on something? Which skill?'], ['q7', "One thing I'm proud of this week"]];
// The week's focus can be set on Today or in the weekly check-in. Newest wins.
export async function saveFocus(text) {
  const f = { key: 'focus', text, at: Date.now() };
  await db.put('kv', f);
  S.focus = f;
}
export const focusNow = () => S.focus ? S.focus.text : S.notes.find(n => n.type === 'sat' && n.a.q5)?.a.q5 || '';
// Check-ins are stored as 'sat' from when they were always on Saturdays. Keep
// that name: saved notes use it. One daily note and one check-in per day. Saving again the same day updates it.
export const todaysNote = type => S.notes.find(n => n.id === type + '-' + dayKey());
export async function saveNote(type, a, day = dayKey()) {
  const id = type + '-' + day;
  const was = S.notes.find(n => n.id === id)?.a.q5;
  const note = { id, type, day, at: S.notes.find(n => n.id === id)?.at || Date.now(), a };
  await db.put('notes', note);
  if (type === 'sat' && a.q5 && a.q5 !== was) await saveFocus(a.q5);
  S.notes = [note, ...S.notes.filter(n => n.id !== id)].sort((x, y) => y.at - x.at);
  S.drafts[type] = null;
  await saveDrafts();
}

/* ---------- songs ---------- */
export const GROUPS = ['Showcase ready', 'Working on', 'Know it'];
export async function putSong(s) {
  await db.put('songs', s);
  if (!S.songs.some(x => x.id === s.id)) S.songs.push(s);
}
export async function removeSong(id) {
  await db.del('songs', id);
  S.songs = S.songs.filter(s => s.id !== id);
}

/* ---------- studio clips ---------- */
// Drop studio recordings nothing points to any more. Playlist takes are never touched.
export async function sweepAudio() {
  const used = new Set(S.session.tracks.flatMap(t => [...t.clips, ...(t.undo || [])].map(c => c.audioId)));
  // Ids start with their time. Leave new ones alone: they may still be on their way into the session.
  const old = k => parseInt(k.slice(3, 11), 36) < Date.now() - 10 * 60 * 1000;
  for (const k of await db.keys('audio')) if (k.startsWith('st-') && !used.has(k) && old(k)) await db.del('audio', k);
}
// Lay a new recording over a track: it replaces only the stretch it covers.
export const layClip = (clips, clip) => [...cutClips(clips, clip.at, clip.at + clip.dur), clip].sort((x, y) => x.at - y.at);
export function cutClips(clips, a, b) {
  const out = [];
  for (const c of clips) {
    const end = c.at + c.dur;
    if (c.at < a) out.push({ ...c, dur: Math.min(end, a) - c.at });
    if (end > b) { const s = Math.max(c.at, b); out.push({ ...c, at: s, from: c.from + s - c.at, dur: end - s }); }
  }
  return out.filter(c => c.dur > 0.05);
}
