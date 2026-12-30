import { GUIDEBOOK_TITLE } from './config.js';
import { bookHTML, startBook, showBook } from './book.js';
import * as db from './db.js';
import * as au from './audio.js';
import * as sh from './share.js';
import { twinkles, burst, shower, NOTES, drift, rise } from './sparkle.js';
import {
  S, LABELS, DAYQ, SATQ, FEEL, GROUPS, uid, load, saveSettings, saveDrafts, saveSession, dayKey, dayName, addDays,
  saveFocus, streak, longestStreak, takesOn, nextLabel, curVol, volTakes, addTake, renameTake, removeTake, practiceDays, takeCount, startVolume, focusNow, todaysNote, saveNote,
  putSong, removeSong, sweepAudio, layClip, cutClips,
} from './store.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const clockTime = at => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICO = {
  play: '<path d="M7 4v16l13-8z"/>', pause: '<path d="M6 4h4v16H6zm8 0h4v16h-4z"/>', dot: '<circle cx="12" cy="12" r="8"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>', back: '<path d="M6 5h2v14H6zM20 5v14L9 12z"/>',
  loop: '<path d="M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z"/>',
  edit: '<path d="M4 16.5V20h3.5L18 9.5 14.5 6zM20.7 6.8a1 1 0 0 0 0-1.4l-2.1-2.1a1 1 0 0 0-1.4 0L15.6 4.9l3.500 3.500z"/>',
  share: '<path d="M12 2l5 5h-4v9h-2V7H7zM5 12H3v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8h-2v8H5z"/>',
  move: '<path d="M8 3l5 5H9v7H7V8H3zm8 18l-5-5h4V9h2v7h4z"/>',
};
const COLORS = ['#7fd3a8', '#ff7a59', '#c3a6ff', '#6cc5e0', '#f29ac0'];
const UA = navigator.userAgent;
const isIOS = /iP(hone|ad|od)/.test(UA) || (/Mac/.test(UA) && navigator.maxTouchPoints > 1);
const isPhone = isIOS || /Android/.test(UA);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let tab = 'today';
let mode = 'idle';                       // idle, arming, rec, finishing, working
let recEnd = Infinity;
let pos = 0, loop = false, cancelRec = false, recFrom = 0, wantLabel = null, loadingTrack = false;
let viewVol = null, jmode = null, pickedFile = null, installEvent = null;
const busy = () => mode !== 'idle';
db.setCanClose(() => !busy());

/* ---------- toast, sheet ---------- */
let toastT;
function toast(m, ms = 4200) {
  const e = $('toast');
  e.textContent = m; e.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms);
}
let sheetLocked = false, sheetFrom = null;
function sheet(html, locked = false) {
  if ($('sheet').hidden) sheetFrom = document.activeElement;
  sheetLocked = locked;
  $('toast').classList.remove('on');
  $('sheet').innerHTML = html;
  $('sheet').hidden = $('shade').hidden = false;
  document.querySelectorAll('.view,nav').forEach(e => { e.inert = true; });
  const h = $('sheet').querySelector('h3');
  if (h) $('sheet').setAttribute('aria-label', h.textContent);
  $('sheet').scrollTop = 0;
  $('sheet').focus({ preventScroll: true });
  fillRanges();
}
function closeSheet() {
  const wasTrim = trimDraft;
  if (wasTrim) { studioPause(); trimDraft = null; pos = Math.max(range().a, Math.min(pos, range().b)); }
  $('sheet').hidden = $('shade').hidden = true;
  $('sheet').innerHTML = '';
  sheetLocked = false; share = null; cd = null;
  document.querySelectorAll('.view,nav').forEach(e => { e.inert = false; });
  if (sheetFrom?.isConnected) sheetFrom.focus({ preventScroll: true });
  if (wasTrim && tab === 'studio') { renderTracks(); renderTransport(); }
}
const fillRanges = (root = document) => root.querySelectorAll('input[type=range]').forEach(r => r.style.setProperty('--v', (r.value - r.min) / (r.max - r.min || 1) * 100 + '%'));

function sorry(e, fallback) {
  console.error(e);
  const m = {
    NotAllowedError: "The mic is blocked. Allow it for this app in your phone's settings, then try again.",
    NotFoundError: "We can't find a mic on this device.",
    NotReadableError: 'Another app is using the mic. Close it and try again.',
    NotSupportedError: "This browser can't record. Open the app in Safari on iPhone or Chrome on Android.",
    QuotaExceededError: "Your phone is out of space, so that didn't save. Free some up and try again.",
  }[e?.name];
  toast(m || fallback, 7000);
}

/* ---------- today ---------- */
function renderToday() {
  const days = practiceDays(), n = streak(days), done = takesOn(dayKey());
  const note = todaysNote('day'), checked = todaysNote('sat'), next = LABELS.find(l => !done.some(t => t.label === l));
  const miles = [['1', 'First take', takeCount() > 0], ['7', '7-day streak', longestStreak(days) >= 7],
    ['25', '25 takes', takeCount() >= 25], ['SC', 'Showcase ready', S.songs.some(s => s.g === 0)]];
  $('v-today').innerHTML = `
<div class="stagelight"><div class="top"><span class="brand">The Green Room Frequency</span><button class="link" data-act="settings">Settings</button></div>
<div class="mirror">${bulbs(n)}<div class="fairy l" aria-hidden="true">${'<i></i>'.repeat(6)}</div><div class="fairy r" aria-hidden="true">${'<i></i>'.repeat(6)}</div>
<div class="glass" aria-hidden="true"></div>${twinkles()}
<h2>${S.settings.name ? 'hey ' + esc(S.settings.name) : 'hey there'}</h2>
<p class="streakline"><b>${n} day streak</b> ${n && !days.includes(dayKey()) ? 'Record a take today to keep it going.' : days.includes(dayKey()) ? "You've got today covered." : 'Record one take a day to start a streak.'}</p>
<p class="lipstick"><span id="lip">${NOTES[lip % NOTES.length]}</span><svg viewBox="0 0 40 34" aria-hidden="true"><path d="M20 31C6 21 2 14 5 8c3-6 12-5 15 2 4-8 14-8 15-1 1 7-6 14-16 21"/></svg></p>
<div class="onglass" id="focusCard">${focusCard()}</div></div></div>
${installCard()}
<section class="block"><h3>Today's takes</h3>${LABELS.map(l => {
    const t = done.find(x => x.label === l);
    return `<div class="row"><span class="dot${t ? ' y' : ''}"></span><div class="grow"><b>${l}</b><div class="small">${t ? (t.name ? esc(t.name) + ', ' : 'Recorded ') + clockTime(t.at) : 'Not yet'}</div></div>
${t ? `<button class="btn quiet s" data-act="listen" data-id="${t.id}" aria-label="Listen to ${l}">Listen</button>` : `<button class="btn s${l === next ? '' : ' quiet'}" data-act="recordLabel" data-label="${l}" aria-label="Record ${l}">Record</button>`}</div>`;
  }).join('')}</section>
<section class="block"><h3>Practice journal</h3>
<div class="row"><span class="dot${note ? ' y' : ''}"></span><div class="grow"><b>Today's note</b><div class="small">${note ? 'Done' : '2 minutes after you practice'}</div></div><button class="btn ${note ? 'quiet ' : ''}s" data-act="journal" data-mode="day">${note ? 'View' : 'Write'}</button></div>
${new Date().getDay() === S.settings.checkDay ? `<div class="row"><span class="dot${checked ? ' y' : ''}"></span><div class="grow"><b>Weekly check-in</b><div class="small">${checked ? 'Done' : "It's your check-in day"}</div></div><button class="btn ${checked ? 'quiet ' : ''}s" data-act="journal" data-mode="sat" aria-label="${checked ? 'View' : 'Write'} weekly check-in">${checked ? 'View' : 'Write'}</button></div>` : ''}</section>
<section class="block"><h3>Milestones</h3><div class="badges">${miles.map(m => `<div class="${m[2] ? '' : 'off'}"><b aria-hidden="true">${m[2] ? '&#10003;' : m[0]}</b>${m[1]}<span class="vh">${m[2] ? ', done' : ', not yet'}</span></div>`).join('')}</div></section>`;
  lit = n;
}
// The streak is the row of bulbs over a dressing-room mirror. They switch on
// one after another when the app opens, and again when the streak grows.
let lit = -1;
let lip = Math.floor(Date.now() / 864e5);
const bulbs = n => `<div class="bulbs${n > lit ? ' on' : ''}" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<i class="${i < n ? 'y' : ''}" style="--i:${i}"></i>`).join('')}</div>`;
function focusCard(edit = false) {
  const f = focusNow();
  return `<h3>This week's focus</h3>` + (f && !edit
    ? `<div class="row"><b class="grow say">${esc(f)}</b><button class="btn quiet s" data-act="editFocus" aria-label="Change this week's focus">Change</button></div>`
    : `<textarea id="focusText" maxlength="200" rows="2" aria-label="This week's focus" placeholder="One thing to work on this week">${esc(f)}</textarea><button class="btn s" data-act="saveFocus" style="margin-top:10px">Save focus</button>`);
}
const IOS_STEPS = '<ol><li>Open this page in Safari.</li><li>Tap the Share button (the square with an arrow).</li><li>Tap <b>Add to Home Screen</b>, then Add.</li><li>Open Green Room from your home screen.</li></ol>';
function installCard() {
  if (installed() || !isPhone) return '';
  return `<div class="card tip"><h3>Put this on your home screen</h3><p>${isIOS
    ? "Do this before you record. The home screen app keeps its own takes, so anything you record in the browser won't move over."
    : 'It opens like an app, works offline, and your takes are safer there.'}</p><button class="btn s" data-act="install">${installEvent ? 'Add it now' : 'Show me how'}</button></div>`;
}
function howToInstall() {
  sheet(`<h3>Put it on your home screen</h3>${isIOS ? IOS_STEPS : '<ol><li>Open this page in Chrome.</li><li>Tap the three dots at the top right.</li><li>Tap <b>Add to Home screen</b>, then Install.</li></ol>'}
<p class="small">If you opened this link inside Telegram, open it in ${isIOS ? 'Safari' : 'Chrome'} first.</p><button class="btn wide" data-act="close">Got it</button>`);
}

/* ---------- studio ---------- */
const sess = () => S.session;
const track = id => sess().tracks.find(t => t.id === id);
const sel = () => track(sess().sel) || sess().tracks[0];
const kt = () => sess().tracks[0];
const total = () => Math.max(au.length(sess()), mode === 'rec' ? au.position() || 0 : 0, 0.01);

// The part of the song in use, in seconds from the top of the whole song. All
// positions are kept that way inside the app; only the screen counts from the trim.
let trimDraft = null;                    // while the trim sheet is open
function range() {
  const full = total(), t = trimDraft || sess().trim;
  if (!t) return { a: 0, b: full, cut: false };
  const a = Math.min(t.a, full), b = Math.min(t.b, full);
  return b - a < 0.5 ? { a: 0, b: full, cut: false } : { a, b, cut: a > 0 || b < full };
}
function bars(t, lo = range().a, hi = range().b) {
  const N = 72, tot = hi - lo, out = Array(N).fill(0);
  for (const c of t.clips) {
    const at = c.at + (t.nudge || 0) / 1000 - lo;
    for (let i = 0; i < N; i++) {
      const a = Math.max(i / N * tot, at), b = Math.min((i + 1) / N * tot, at + c.dur);
      if (b <= a) continue;
      let m = 4;
      for (let j = Math.floor((a - at + c.from) * au.PEAK_RATE); j <= (b - at + c.from) * au.PEAK_RATE; j++) m = Math.max(m, c.pk[j] || 0);
      out[i] = Math.max(out[i], m);
    }
  }
  return out.map(v => `<span style="height:${Math.round(v * 0.9)}%"></span>`).join('');
}
// A name for the take: what they typed last time for this track, or the file
// name without the "(Karaoke Version)" kind of extras.
const takeName = () => sess().takeName ?? kt().file.replace(/\.[a-z0-9]+$/i, '').replace(/_+/g, ' ')
  .replace(/[([<{][^)\]>}]*(karaoke|instrumental|lyric|official|backing)[^)\]>}]*[)\]>}]/gi, '')
  .replace(/[\s-]*\b(karaoke|instrumental)( (version|track))?\s*$/i, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const nameField = v => `<label class="small" for="takeName">Song name</label><input type="text" id="takeName" maxlength="60" autocomplete="off" enterkeyhint="done" placeholder="What are you singing?" value="${esc(v)}" style="margin:4px 0 16px">`;
const songTitle = () => kt().file.replace(/\.[a-z0-9]+$/i, '') || 'My song';
function renderTracks() {
  $('tracks').innerHTML = sess().tracks.map(t => {
    const rec = mode === 'rec' && t.id === sess().sel, has = t.clips.length > 0;
    const empty = t.kind === 'k' ? (loadingTrack ? 'Opening your track...' : 'Tap to load your karaoke track') : 'Nothing recorded yet';
    const sub = t.kind === 'k' ? (t.file ? esc(t.file) : 'No track yet') : rec ? 'Recording' : has ? fmt(t.clips.reduce((n, c) => n + c.dur, 0)) + ' recorded' : 'Empty';
    return `<div class="trk${t.id === sess().sel ? ' sel' : ''}${t.mute ? ' muted' : ''}" style="--c:${COLORS[t.c]}">
<div class="meta"><button class="pick" data-act="pick" data-id="${t.id}" aria-pressed="${t.id === sess().sel}"><span class="nm">${esc(t.name)}</span><span class="sub">${sub}</span></button>
<button class="mute${t.mute ? ' on' : ''}" data-act="mute" data-id="${t.id}" aria-pressed="${t.mute}" aria-label="Mute ${esc(t.name)}">${t.mute ? 'Muted' : 'Mute'}</button></div>
<div class="lane${total() > 0.5 && (has || t.kind === 'v') ? ' full' : ''}" data-act="pick" data-id="${t.id}">${rec ? '<em>Recording...</em>' : has ? bars(t) : `<em>${empty}</em>`}</div></div>`;
  }).join('') + (sess().tracks.length < 7 ? '<button class="add" data-act="addTrack">+ Add vocal track</button>' : '');
  paintPos();
}
function slider(k, label, val, min = 0, max = 100, text = val) {
  return `<div class="sl"><label for="fx-${k}">${label}</label><input type="range" id="fx-${k}" data-fx="${k}" min="${min}" max="${max}" step="${k === 'nudge' ? 5 : 1}" value="${val}"><output for="fx-${k}" id="o-${k}">${text}</output></div>`;
}
const nudgeText = v => (v ? (v > 0 ? '+' : '') + v + ' ms' : '0');
function renderFx() {
  const t = sel(), v = t.kind === 'v';
  $('fx').innerHTML = `<h3>Effects: ${esc(t.name)}</h3>
<div class="chips" style="--c:${COLORS[t.c]}">${Object.keys(au.PRESETS).map(p => `<button class="chip${t.preset === p ? ' on' : ''}" data-act="preset" data-p="${p}" aria-pressed="${t.preset === p}">${p}</button>`).join('')}</div>
${slider('vol', 'Volume', t.vol)}${slider('rev', 'Reverb', t.rev)}${slider('echo', 'Echo', t.echo)}
${v ? slider('nudge', 'Timing', t.nudge || 0, -300, 300, nudgeText(t.nudge || 0)) + '<p class="note">Vocal sounds late? Slide timing left. Early? Slide right.</p>' : ''}
<div class="acts">${v ? `${t.undo ? '<button class="btn quiet s" data-act="undo">Switch to previous recording</button>' : ''}
<button class="btn quiet s" data-act="delay">Fix recording delay</button>
${t.id !== 'v1' ? '<button class="btn quiet s" data-act="removeTrack">Remove track</button>' : t.clips.length ? '<button class="btn quiet s" data-act="clearTrack">Clear this vocal</button>' : ''}`
    : `<button class="btn quiet s" data-act="loadTrack">${t.file ? 'Change track' : 'Load track'}</button>`}</div>`;
  fillRanges($('fx'));
}
function renderTransport() {
  const rec = mode === 'rec', wait = mode === 'arming' || mode === 'finishing' || mode === 'working';
  const b = (act, ico, label, cls = '', off = false) => `<button class="tb ${cls}" data-act="${act}" aria-label="${label}"${off ? ' disabled' : ''}>${svg(ICO[ico])}</button>`;
  $('transport').innerHTML = b('back', 'back', 'Back to start', '', busy()) + b('play', au.isPlaying() && !rec ? 'pause' : 'play', au.isPlaying() && !rec ? 'Pause' : 'Play', '', busy())
    + b('rec', rec ? 'stop' : 'dot', rec ? 'Stop recording' : 'Record', 'go' + (rec ? ' on' : ''), wait) + b('loop', 'loop', 'Loop', 'lp' + (loop ? ' on' : ''), busy());
  $('transport').querySelector('.lp').setAttribute('aria-pressed', loop);
  $('trimInfo').textContent = range().cut ? `Using ${fmt(range().a)} to ${fmt(range().b)} of the song` : 'Tap a track to pick your spot';
  if ($('trimPlay')) $('trimPlay').textContent = au.isPlaying() ? 'Stop' : 'Play this part';
  $('saveTake').disabled = busy();
  $('saveTake').classList.toggle('quiet', !au.mixRange(sess()));     // gold once there's something to save
  $('seek').disabled = busy();
  showUpdate();
}
function paintPos() {
  const { a, b } = range(), p = Math.max(0, (scrub?.pos ?? au.position() ?? pos) - a), tot = b - a;
  $('tracks').style.setProperty('--p', Math.min(1, p / tot));
  $('trimBox')?.style.setProperty('--p', Math.min(1, (p + a) / total()));
  $('clock').textContent = mode === 'rec' ? 'REC ' + fmt(p + a - recFrom) : fmt(p) + (tot > 0.5 ? ' / ' + fmt(tot) : '');
  $('clock').classList.toggle('rec', mode === 'rec');
  const s = $('seek');
  { s.max = Math.max(1, tot); s.value = p; s.setAttribute('aria-valuetext', fmt(p)); fillRanges(s.parentNode); }
}
function renderStudio() {
  $('v-studio').innerHTML = `
<div class="st-head"><div><div class="small">Studio</div><h2>${esc(songTitle())}</h2></div><div class="clock" id="clock">0:00</div></div>
<div><input type="range" id="seek" min="0" max="1" step="0.1" value="0" aria-label="Song position"></div>
<div class="trimrow"><span class="small" id="trimInfo"></span><button class="btn quiet s" data-act="trim">Trim</button></div>
<div class="tracks" id="tracks"></div>
<p class="tipline">Wear headphones so the track doesn't bleed into your vocal. Wired is best. Bluetooth adds delay.</p>
<button class="btn wide" id="saveTake" data-act="saveTake" style="margin-bottom:14px">Save take to playlist</button>
<div class="card" id="fx"></div>
<div class="transport" id="transport"></div>`;
  renderTracks(); renderFx(); renderTransport();
}

let lock = null;
async function awake(on) {
  try {
    if (on && !lock) { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); }
    if (!on && lock) { await lock.release(); lock = null; }
  } catch { /* nice to have */ }
}
let playTry = 0;
async function studioPlay(from = pos) {
  stopTakes();
  const { a, b } = range(), my = ++playTry;
  if (au.length(sess()) < 0.1) { toast('Load a karaoke track or record something first.'); return; }
  if (from >= b - 0.05 || from < a) from = a;
  try {
    const p = au.play(sess(), from, b);
    await p;
    if (my !== playTry || tab !== 'studio' || busy()) { au.stopLive(); return; }
    awake(true); renderTransport(); nextTick();
  } catch (e) { sorry(e, "That wouldn't play. Close the app, open it again and retry."); }
}
function studioPause() {
  playTry++;
  if (mode !== 'idle' || !au.isPlaying()) return;
  pos = au.stopLive();
  awake(false); renderTransport(); paintPos();
}
let raf = 0;
const nextTick = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); };
function tick() {
  const p = au.position();
  if (p == null) return;
  if (mode === 'rec') {
    if (p >= recEnd) { stopRec(); return; }
  } else if (p >= range().b) {
    au.stopLive(); pos = range().a;
    if (loop) { studioPlay(pos); return; }
    awake(false); renderTransport(); paintPos();
    return;
  }
  paintPos();
  nextTick();
}
async function startRec() {
  stopTakes(); playTry++;
  if (au.isPlaying()) pos = au.stopLive();
  if (sel().kind === 'k') { sess().sel = 'v1'; renderTracks(); renderFx(); }
  const r = range(), track1 = kt().clips.length > 0;
  const from = pos < r.a || (track1 && pos >= r.b - 0.5) ? r.a : pos;
  recEnd = track1 ? r.b : au.MAX_LEN;
  mode = 'arming'; cancelRec = false; renderTransport();
  try {
    awake(true);
    const ok = await au.record(sess(), sel().id, from, {
      to: recEnd, measured: S.settings.delay,
      onCount: n => { $('count').hidden = false; $('count').innerHTML = `<b>${n}</b><span>Tap to cancel</span>`; },
      cancelled: () => cancelRec,
      onLost: () => { if (mode === 'rec') stopRec(); else cancelRec = true; },
    });
    $('count').hidden = true;
    if (!ok) { mode = 'idle'; awake(false); renderTransport(); paintPos(); return; }
    mode = 'rec'; recFrom = from;
    renderTracks(); renderTransport(); nextTick();
  } catch (e) {
    $('count').hidden = true;
    mode = 'idle'; awake(false); renderTransport();
    sorry(e, "Recording didn't start. Try again.");
  }
}
async function stopRec() {
  if (mode !== 'rec') return;
  mode = 'finishing'; renderTransport();
  const t = sel(), top = sess().trim?.a || 0, bottom = sess().trim?.b ?? Infinity, fromTop = recFrom < top + 0.5;
  try {
    const r = await au.stopRecord('st-' + uid());
    if (!r) toast('That was too short to keep.');
    else {
      if (t.clips.length) t.undo = t.clips;
      // From the top is a fresh take of the part in use. From the middle only
      // replaces that stretch. Anything outside the trim is left alone.
      t.clips = layClip(fromTop ? cutClips(t.clips, top, bottom) : t.clips, r.clip);
      if (sess().trim && !kt().clips.length) sess().trim.b = Math.max(bottom, r.clip.at + r.clip.dur);
      await saveSession();
      toast(r.quiet ? "We could barely hear you. Check that your mic isn't covered, then try again." : 'Got it. Have a listen, or save the take.');
      sweepAudio().catch(() => {});
    }
  } catch (e) { sorry(e, "That recording didn't save. Try again."); }
  mode = 'idle'; pos = recFrom; awake(false);
  renderTracks(); renderFx(); renderTransport();
}
async function useKaraoke(file, clear) {
  loadingTrack = true; mode = 'working'; renderTracks(); renderTransport();
  try {
    const clip = await au.loadKaraoke(file, 'st-' + uid());
    Object.assign(kt(), { file: file.name, clips: [clip] });
    delete sess().trim; delete sess().takeName;
    if (clear) sess().tracks.forEach(t => { if (t.kind === 'v') { t.clips = []; delete t.undo; t.nudge = 0; } });
    await saveSession();
    sweepAudio().catch(() => {});
    pos = 0;
    toast('Track loaded. Pick a vocal track and hit record.');
    if (!sess().tracks.some(t => t.kind === 'v' && t.clips.length)) sess().sel = 'v1';
  } catch (e) {
    if (e.tooLong) toast('That file is over 12 minutes. Load one song at a time.');
    else sorry(e, "That file wouldn't open. Try an MP3, M4A or WAV.");
  }
  loadingTrack = false; mode = 'idle'; renderStudio();
}

/* ---------- picking a spot by touch ---------- */
let scrub = null;
let resume = false;                      // was playing when the slider was grabbed
const spot = (s, x) => { const { a, b } = range(); return a + Math.max(0, Math.min(1, (x - s.box.left) / s.box.width)) * (b - a); };
document.addEventListener('pointerdown', e => {
  const lane = e.target.closest?.('.lane.full');
  if (!lane || !e.isPrimary || busy()) return;
  scrub = { id: e.pointerId, x: e.clientX, box: lane.getBoundingClientRect(), pos: null };
});
document.addEventListener('pointermove', e => {
  if (scrub?.id !== e.pointerId) return;
  if (scrub.pos == null && Math.abs(e.clientX - scrub.x) < 6) return;
  scrub.pos = spot(scrub, e.clientX); paintPos();
});
document.addEventListener('pointerup', e => {
  if (scrub?.id !== e.pointerId) return;
  const p = spot(scrub, e.clientX);
  scrub = null; goTo(p);
});
// The phone took over the touch to scroll the page: leave the spot where it was.
document.addEventListener('pointercancel', e => { if (scrub?.id === e.pointerId) { scrub = null; paintPos(); } });
function goTo(p) { pos = p; if (au.isPlaying()) studioPlay(p); else paintPos(); }
// iPhones ignore a tap on a slider unless it hits the knob, so do it for them.
document.addEventListener('click', e => {
  const r = e.target;
  if (r.type !== 'range' || r.disabled || !e.clientX) return;
  const box = r.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - box.left - 12) / (box.width - 24)));
  r.value = +r.min + f * (r.max - r.min);
  for (const ev of ['input', 'change']) r.dispatchEvent(new Event(ev, { bubbles: true }));
});

/* ---------- trim ---------- */
const MIN_TRIM = 2;
const tenths = s => { const t = Math.round(s * 10); return Math.floor(t / 600) + ':' + String(Math.floor(t / 10) % 60).padStart(2, '0') + '.' + t % 10; };
function trimSheet() {
  studioPause();
  const full = au.length(sess());
  if (full < MIN_TRIM + 0.5) { toast('Load a karaoke track or record something first.'); return; }
  const { a, b } = range();
  trimDraft = { a, b };
  const v = sess().tracks.filter(t => t.kind === 'v' && t.clips.length && !t.mute);
  const lane = t => `<div class="lane" style="--c:${COLORS[t.c]}">${bars(t, 0, full)}</div>`;
  const step = (k, name) => `<div class="step"><span class="small">${name}</span><div><button class="pb" data-act="trimStep" data-k="${k}" data-d="-0.5" aria-label="${name} half a second earlier">&minus;</button><b id="trim-${k}"></b><button class="pb" data-act="trimStep" data-k="${k}" data-d="0.5" aria-label="${name} half a second later">+</button></div></div>`;
  sheet(`<h3>Trim</h3><p>Drag the gold handles around the part you want. You'll play, record and save just that part.</p>
<div class="trimbox" id="trimBox">${kt().clips.length ? lane(kt()) : ''}${v.slice(0, 2).map(lane).join('')}
<i class="off l"></i><i class="off r"></i><i class="head"></i>${['a', 'b'].map(k => `<div class="grip" data-grip="${k}" role="slider" tabindex="0" aria-label="${k === 'a' ? 'Start' : 'End'}" aria-valuemin="0" aria-valuemax="${Math.round(full)}"></div>`).join('')}</div>
<div class="steps">${step('a', 'Start')}${step('b', 'End')}</div>
<div class="acts"><button class="btn quiet s" id="trimPlay" data-act="trimPlay">Play this part</button>${v.length ? '<button class="btn quiet s" data-act="trimFit">Fit to my singing</button>' : ''}<button class="btn quiet s" data-act="trimAll">Whole song</button></div>
<p class="small" style="margin:12px 0 0">Nothing is erased. Come back and pick Whole song any time.</p>
<div class="stack"><button class="btn" data-act="trimDone">Use this part</button><button class="btn quiet" data-act="close">Cancel</button></div>`);
  paintTrim();
}
function setTrim(k, v) {
  const full = au.length(sess()), d = trimDraft;
  if (au.isPlaying()) studioPause();
  if (k === 'a') d.a = Math.max(0, Math.min(v, d.b - MIN_TRIM)); else d.b = Math.min(full, Math.max(v, d.a + MIN_TRIM));
  pos = d.a; paintTrim();
}
function paintTrim() {
  const full = au.length(sess()), x = $('trimBox');
  x.style.setProperty('--a', trimDraft.a / full); x.style.setProperty('--b', trimDraft.b / full); x.style.setProperty('--p', trimDraft.a / full);
  for (const k of ['a', 'b']) {
    $('trim-' + k).textContent = tenths(trimDraft[k]);
    const g = x.querySelector(`[data-grip=${k}]`);
    g.setAttribute('aria-valuenow', Math.round(trimDraft[k])); g.setAttribute('aria-valuetext', tenths(trimDraft[k]));
  }
}
let grip = null;
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('.grip');
  if (!g || !e.isPrimary) return;
  const k = g.dataset.grip, box = $('trimBox').getBoundingClientRect(), full = au.length(sess());
  // Remember where on the handle the finger landed, so it doesn't jump.
  grip = { id: e.pointerId, k, box, full, off: e.clientX - box.left - trimDraft[k] / full * box.width };
  g.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove', e => { if (grip?.id === e.pointerId && trimDraft) setTrim(grip.k, (e.clientX - grip.off - grip.box.left) / grip.box.width * grip.full); });
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, e => { if (grip?.id === e.pointerId) grip = null; });
document.addEventListener('keydown', e => {
  const k = e.target.dataset?.grip, d = { ArrowLeft: -0.5, ArrowDown: -0.5, ArrowRight: 0.5, ArrowUp: 0.5 }[e.key];
  if (k && d) { e.preventDefault(); setTrim(k, trimDraft[k] + d); }
});

/* ---------- saving a take ---------- */
function saveTakeSheet() {
  studioPause();
  const ok = sess().tracks.some(t => t.kind === 'v' && !t.mute && t.clips.length);
  if (!ok) { toast(sess().tracks.some(t => t.kind === 'v' && t.clips.length) ? 'Your vocals are muted. Unmute one first.' : 'Record a vocal first, then save it.'); return; }
  const cover = au.mixRange(sess());
  if (!cover) { toast("There's no vocal in the part you trimmed to. Record there, or change the trim."); return; }
  const lab = wantLabel || nextLabel(), done = takesOn(dayKey()).map(t => t.label);
  sheet(`<h3>Save this take</h3>${nameField(takeName())}<p class="small" style="margin-bottom:6px">Which one is it today?</p><div class="chips" role="group">${LABELS.map(l => `<button class="chip${l === lab ? ' on' : ''}" data-act="label" data-label="${l}" aria-pressed="${l === lab}">${l}</button>`).join('')}</div>
<p class="small" id="labNote">${labelNote(lab, done)}</p><p class="small">It will be ${fmt(cover.to - cover.from)} long. Extra music at the start or end? Trim it off first.</p>
<div class="stack"><button class="btn" data-act="doSave">Save take</button><button class="btn quiet" data-act="trim">Trim first</button><button class="btn quiet" data-act="close">Not yet</button></div>`);
}
const labelNote = (l, done) => (done.includes(l) ? `You already have one of these today. This adds another and keeps both.` : 'It goes in your Progress Playlist with your effects mixed in.');
async function doSave() {
  const label = $('sheet').querySelector('.chip.on').dataset.label, name = $('takeName').value.trim();
  if (name !== takeName()) { sess().takeName = name; saveSession().catch(() => {}); }
  mode = 'working'; renderTransport();
  sheet('<h3>Mixing your take...</h3><p>Keep the app open for a moment.</p><div class="bar"><i id="prog"></i></div>', true);
  awake(true);
  try {
    const mix = await au.mixdown(sess(), p => { const e = $('prog'); if (e) e.style.width = Math.round(p * 100) + '%'; });
    await addTake({ ...mix, label, name });
    wantLabel = null;
    mode = 'idle'; closeSheet(); viewVol = null; go('playlist');
    toast(`Saved ${name ? name + ' ' : ''}to your Progress Playlist as ${label}.`);
    shower(LABELS.every(l => takesOn(dayKey()).some(t => t.label === l)) ? 80 : 44);     // all three done gets extra
    askPersist();
  } catch (e) { mode = 'idle'; closeSheet(); renderTransport(); sorry(e, "That take didn't save. Your recording is still in the Studio, so try again."); }
  awake(false); showUpdate();
}

/* ---------- playlist ---------- */
const player = new Audio();
let now = null;                          // { id, url }
player.addEventListener('ended', () => { player.currentTime = 0; paintTake(); });
for (const ev of ['play', 'pause', 'timeupdate']) player.addEventListener(ev, paintTake);
function stopTakes() { if (!player.paused) player.pause(); }
async function playTake(id) {
  if (busy()) return;
  if (now?.id === id) { if (player.paused) { au.audioMode('playback'); player.play().catch(() => {}); } else player.pause(); return; }
  studioPause(); stopTakes();
  const t = S.takes.find(x => x.id === id);
  try {
    const rec = await db.get('audio', t.audioId);
    if (now) URL.revokeObjectURL(now.url);
    now = { id, url: URL.createObjectURL(new Blob([rec.data], { type: rec.type })), dur: t.dur };
    au.audioMode('playback');
    player.src = now.url;
    if (tab === 'playlist') renderTakes();
    await player.play();
  } catch (e) { if (e.name === 'NotAllowedError') toast('Tap play to listen.'); else if (e.name !== 'AbortError') sorry(e, "That take wouldn't play. Try again."); }
}
function paintTake() {
  if (!now) return;
  const row = document.querySelector(`[data-take="${now.id}"]`);
  if (!row) return;
  const b = row.querySelector('.pb');
  const p = !player.paused;
  if (b.dataset.on !== String(p)) { b.dataset.on = p; b.innerHTML = svg(ICO[p ? 'pause' : 'play']); b.setAttribute('aria-label', p ? 'Pause' : 'Play'); }
  const r = row.querySelector('input');
  if (r && !r.dataset.drag) { r.value = player.currentTime; r.setAttribute('aria-valuetext', fmt(player.currentTime)); fillRanges(row); row.querySelector('.len').textContent = fmt(player.currentTime) + ' / ' + fmt(now.dur); }
}
const vol = () => S.volumes.find(v => v.id === viewVol) || curVol();
function renderTakes() {
  const list = volTakes(vol().id), days = [...new Set(list.map(t => t.day))];
  $('plist').innerHTML = days.map(d => `<div class="day">${dayName(d)}</div>` + list.filter(t => t.day === d).map(t => `
<div class="take" data-take="${t.id}"><div><button class="pb" data-act="playTake" data-id="${t.id}" data-on="false" aria-label="Play ${t.label}">${svg(ICO.play)}</button>
<button class="grow named" data-act="rename" data-id="${t.id}" aria-label="Rename or remove ${esc(t.name || t.label)}"><span class="ttl${t.name ? '' : ' none'}">${esc(t.name || '') || 'Add song name'}${svg(ICO.edit)}</span><span class="small"><span class="tag t${LABELS.indexOf(t.label)}">${t.label}</span> ${clockTime(t.at)}</span></button><span class="small len">${fmt(t.dur)}</span>
<button class="pb bare" data-act="shareTake" data-id="${t.id}" aria-label="Save or share this take">${svg(ICO.share)}</button></div>
${now?.id === t.id ? `<input type="range" data-scrub min="0" max="${t.dur}" step="0.1" value="0" aria-label="Position in take">` : ''}</div>`).join('')).join('')
    || '<p class="card">No takes yet. Record one in the Studio and it lands here.</p>';
  paintTake();
}
const coverHtml = v => `<div class="cover${sh.photoOn(v) ? ' pic' : ''}" style="background:${sh.photoOn(v) ? `linear-gradient(rgba(5,16,11,.55),rgba(5,16,11,.1) 30%,rgba(5,16,11,.12) 45%,rgba(5,16,11,.7)),url('${photoUrl(v)}') center/cover` : sh.coverCss(v.c)}"><b>Progress Playlist</b><strong>${esc(v.title)}</strong><b>${esc(S.settings.name) || '&nbsp;'}</b></div>`;
function renderPlaylist() {
  const v = vol(), n = volTakes(v.id).length;
  $('v-playlist').innerHTML = `
<div class="wash" style="--cv:${sh.photoOn(v) ? v.tint : sh.COVERS[v.c][0]}"><div class="top"><span class="brand">Progress Playlist</span><span class="small">Private to you</span></div>
${S.volumes.length > 1 ? `<div class="chips">${S.volumes.map(x => `<button class="chip${x.id === v.id ? ' on' : ''}" data-act="vol" data-id="${x.id}" aria-pressed="${x.id === v.id}">${esc(x.title)}</button>`).join('')}</div>` : ''}
<div class="pl-head">${coverHtml(v)}<div><h2>${esc(v.title)}</h2><span class="small">${n} take${n === 1 ? '' : 's'}</span><button class="btn quiet s" data-act="cover">Design cover</button></div></div></div>
<div id="plist"></div>
<div class="share"><button class="btn quiet" data-act="shareAll" data-to="phone">Save to phone</button><button class="btn quiet" data-act="shareAll" data-to="drive">Save to Drive</button><button class="btn" data-act="shareAll" data-to="tg">Share to Telegram</button></div>
<div class="card tip"><h3>Your takes live on this phone</h3><p>Nobody else can hear them unless you share them. But they can be lost if you clear your browser data, delete this app from your home screen or switch phones. Save them to your phone or Drive every week.</p></div>
${v === curVol() && n ? `<button class="btn quiet wide" data-act="newVol">Start Vol. ${curVol().n + 1}</button>` : ''}`;
  renderTakes();
}
// The cover being designed: { title, c, use, img, x, y, z, moved }
let cd = null;
function coverSheet() {
  const v = vol();
  cd = { title: v.title, c: v.c, use: sh.photoOn(v), img: null, x: .5, y: .5, z: 1, moved: false };
  const mine = cd;
  sheet(`<h3>Design your cover</h3><canvas class="cvprev" id="cvPrev" width="600" height="600" role="img" aria-label="Cover preview"></canvas>
<div id="photoTools" hidden><p class="small" style="text-align:center;margin:0">Drag the photo to move it</p><div class="sl"><label for="zoom">Zoom</label><input type="range" id="zoom" min="1" max="3" step="0.01" value="1"><span></span></div></div>
<label class="small" for="coverTitle">Cover title</label><input type="text" id="coverTitle" maxlength="24" value="${esc(v.title)}" autocomplete="off" style="margin:4px 0 14px">
<span class="small">Color or photo</span><div class="sw">${sh.COVERS.map((_, i) => `<button style="background:${sh.coverCss(i)}" data-act="swatch" data-c="${i}" aria-label="${['Green', 'Orange', 'Purple', 'Blue', 'Pink'][i]}"></button>`).join('')}<button class="photo" data-act="usePhoto" aria-label="Your photo" hidden></button></div>
<div class="stack" style="margin-top:0"><button class="btn quiet" data-act="pickPhoto" id="pickPhoto">Use a photo</button><button class="btn" data-act="coverDone">Save cover</button></div>`);
  paintCover();
  if (v.photo) sh.loadImage(new Blob([v.photo], { type: 'image/jpeg' })).then(i => { if (cd === mine && !cd.img) { cd.img = i; paintCover(); } }).catch(() => {});
}
const cropOf = d => {
  const w = d.img.width, h = d.img.height, side = Math.min(w, h) / d.z;
  return { img: d.img, side, sx: (w - side) * d.x, sy: (h - side) * d.y };
};
function paintCover() {
  if (!cd || !$('cvPrev')) return;
  const on = cd.use && !!cd.img, b = $('sheet').querySelector('.sw .photo');
  document.fonts.load('700 100px Sora').catch(() => {}).then(() => { if (cd && $('cvPrev')) sh.drawCover($('cvPrev').getContext('2d'), cd, cd.use && cd.img ? cropOf(cd) : null); });
  $('photoTools').hidden = !on; $('cvPrev').classList.toggle('drag', on);
  b.hidden = !cd.img;
  $('pickPhoto').textContent = cd.img ? 'Pick a different photo' : 'Use a photo';
  $('sheet').querySelectorAll('.sw button').forEach(e => { const y = e === b ? on : !cd.use && +e.dataset.c === cd.c; e.classList.toggle('on', y); e.setAttribute('aria-pressed', y); });
}
async function takePhoto(file) {
  const mine = cd;
  try {
    const i = await sh.loadImage(file), k = Math.min(1, 1600 / Math.min(i.width, i.height), 3200 / Math.max(i.width, i.height)), cv = document.createElement('canvas');
    if (!mine || cd !== mine) return;
    cv.width = Math.round(i.width * k); cv.height = Math.round(i.height * k);
    cv.getContext('2d').drawImage(i, 0, 0, cv.width, cv.height);
    Object.assign(cd, { img: cv, use: true, x: .5, y: .5, z: 1, moved: true });
    $('zoom').value = 1; fillRanges($('sheet')); paintCover();
  } catch (e) { sorry(e, "That photo wouldn't open. Try another one."); }
}
let pan = null;
document.addEventListener('pointerdown', e => {
  if (e.target.id !== 'cvPrev' || !cd?.use || !cd.img || !e.isPrimary) return;
  pan = { id: e.pointerId, px: e.clientX, py: e.clientY, x: cd.x, y: cd.y, w: e.target.clientWidth };
  e.target.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove', e => {
  if (pan?.id !== e.pointerId || !cd?.img) return;
  const { side } = cropOf(cd), go = (from, d, room) => (room < 1 ? .5 : Math.max(0, Math.min(1, from - d / pan.w * side / room)));
  cd.x = go(pan.x, e.clientX - pan.px, cd.img.width - side); cd.y = go(pan.y, e.clientY - pan.py, cd.img.height - side);
  cd.moved = true; paintCover();
});
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, e => { if (pan?.id === e.pointerId) pan = null; });
async function saveCover() {
  const v = vol(), d = cd, next = { ...v, title: d.title.trim() || 'Vol ' + v.n, c: d.c, usePhoto: d.use && !!d.img };
  try {
    if (d.img && d.moved) {
      const cv = document.createElement('canvas'), g = cv.getContext('2d'), k = cropOf(d);
      cv.width = cv.height = sh.SIZE;
      g.drawImage(d.img, k.sx, k.sy, k.side, k.side, 0, 0, sh.SIZE, sh.SIZE);
      next.photo = await sh.jpeg(cv);
      // the photo's own color, kept dark enough for white words, tints the page
      const one = document.createElement('canvas'), o = one.getContext('2d');
      one.width = one.height = 1; o.drawImage(cv, 0, 0, 1, 1);
      const p = [...o.getImageData(0, 0, 1, 1).data].slice(0, 3), dim = Math.min(1, 110 / Math.max(...p, 1));
      next.tint = `rgb(${p.map(x => Math.round(x * dim)).join(',')})`;
    }
    await db.put('volumes', next);
    Object.assign(v, next); photoUrls.delete(v.id);
    closeSheet(); renderPlaylist(); toast('Cover saved. It goes with your takes when you save or share them.');
  } catch (e) { sorry(e, "The cover didn't save. Try again."); }
}
const photoUrls = new Map();
const photoUrl = v => { if (!photoUrls.has(v.id)) photoUrls.set(v.id, URL.createObjectURL(new Blob([v.photo], { type: 'image/jpeg' }))); return photoUrls.get(v.id); };

/* ---------- share ---------- */
let share = null;
const DEST = {
  phone: ['Save to phone', isIOS ? 'On the next screen, pick Save to Files.' : 'Downloads as MP3, with your cover on it.'],
  drive: ['Save to Drive', 'On the next screen, pick Drive. The file is already attached, so just choose a folder and save.'],
  tg: ['Share to Telegram', 'Tap the button and pick Telegram on the next screen, then the group. Your take is already attached. Your post gets copied too, so if you don\'t see it there, just paste it in.'],
};
const APP = { drive: ['Drive', 'https://drive.google.com/drive/recent'], tg: ['Telegram', 'tg://'] };
// Posts being written, kept while the app is open so backing out loses nothing.
const posts = new Map();
const postText = s => posts.get(s.key) ?? s.starter;
function shareSheet(to, takeId) {
  const v = vol(), all = volTakes(v.id);
  if (!all.length) { toast('No takes here yet. Record one first.'); return; }
  const wk = addDays(dayKey(), -6);
  const sets = takeId ? { 'This take': all.filter(t => t.id === takeId) }
    : { 'Latest take': all.slice(0, 1), Today: all.filter(t => t.day === dayKey()), 'Last 7 days': all.filter(t => t.day >= wk), [`All of ${v.title}`]: all };
  for (const k in sets) if (!sets[k].length) delete sets[k];
  const keep = { to, v, sets, set: Object.keys(sets)[0], n: 0 };
  setPost(keep); share = keep; drawShare(); prepShare();
}
function setPost(s) {
  const l = s.sets[s.set];
  s.key = l.map(t => t.id).join();
  s.starter = l.length === 1 ? (l[0].name ? `${l[0].name}, ${l[0].label.toLowerCase()}` : l[0].label) : '';
}
function drawShare() {
  const s = share, one = Object.keys(s.sets).length === 1 && s.set === 'This take';
  const h = `<h3>${s.to ? DEST[s.to][0] : 'Save or share this take'}</h3>
${one ? `<p>${s.sets[s.set][0].name ? `<b>${esc(s.sets[s.set][0].name)}</b><br>` : ''}${esc(s.sets[s.set][0].label)}, ${dayName(s.sets[s.set][0].day)}</p>` : `<div class="chips">${Object.keys(s.sets).map(k => `<button class="chip${k === s.set ? ' on' : ''}" data-act="shareSet" data-k="${esc(k)}" aria-pressed="${k === s.set}">${esc(k)} (${s.sets[k].length})</button>`).join('')}</div>`}
${s.to === 'tg' ? `<label class="small" for="post">Write your post</label><textarea id="post" maxlength="1000" rows="3" placeholder="How did it go? What should they listen for?" style="margin:4px 0 12px">${esc(postText(s))}</textarea>` : ''}
${s.to ? `<p class="small">${DEST[s.to][1]}</p>` : ''}
<div class="stack">${s.to ? `<button class="btn" id="shareGo" data-act="shareGo" data-to="${s.to}" disabled>Getting it ready...</button>`
    : Object.keys(DEST).map(k => `<button class="btn${k === 'tg' ? '' : ' quiet'}" data-act="shareGo" data-to="${k}" disabled>${DEST[k][0]}</button>`).join('')}
<button class="btn quiet" data-act="close">Close</button></div>`;
  sheet(h);
}
const viaSheet = (to, files) => (to !== 'phone' || isIOS) && sh.canShare(files);
// The phone only opens its share sheet straight from a tap, so files are made first.
async function prepShare() {
  const s = share, my = s.job = (s.job || 0) + 1, takes = [...s.sets[s.set]].reverse();
  const live = () => share === s && s.job === my;
  try {
    const probe = [new File(['x'], 'x.mp3', { type: 'audio/mpeg' })];
    const groups = takes.length > 1 && !viaSheet(s.to || 'tg', probe) ? [takes] : sh.batches(takes);
    s.groups = groups;
    s.jpeg ??= await sh.coverJpeg(s.v);
    const files = [];
    for (const t of groups[s.n]) { files.push(await sh.takeFile(t, s.jpeg)); if (!live()) return; }
    s.files = files;
    if (!viaSheet(s.to || 'tg', files) && files.length > 1) {
      s.zip = await sh.zip([...files, new File([s.jpeg], 'cover.jpg', { type: 'image/jpeg' })]);
      if (!live()) return;
    } else s.zip = null;
    const before = groups.slice(0, s.n).reduce((n, g) => n + g.length, 0);
    s.goText = groups.length > 1 ? `Send takes ${before + 1} to ${before + files.length} of ${takes.length}` : null;
    shareReady();
  } catch (e) { if (live()) { closeSheet(); sorry(e, "Those takes couldn't be packed up. Try again."); } }
}
function shareReady() {
  $('sheet').querySelectorAll('[data-act=shareGo]').forEach(b => { b.disabled = false; if (b.id === 'shareGo') b.textContent = share.goText || DEST[share.to][0]; });
}
function shareDone(to, saved = false) {
  if (!APP[to]) { closeSheet(); return; }
  const [name, url] = APP[to];
  sheet(`<h3>${saved ? 'Saved to your Downloads' : 'All set'}</h3><p>${saved ? `This phone can't hand it over directly. Open ${name} and add it from there.${to === 'tg' ? ' Your post is copied, ready to paste.' : ''}` : to === 'tg' ? 'Want to go see it in the group?' : 'Want to check that it landed?'}</p><div class="stack"><a class="btn" href="${url}" target="_blank" rel="noopener">Open ${name}</a><button class="btn quiet" data-act="close">Back to my playlist</button></div>`);
}
async function shareGo(to) {
  const s = share;
  if (!s?.files) return;
  // From a single take's menu, stop to write the post first.
  if (to === 'tg' && s.to !== 'tg') { s.to = 'tg'; drawShare(); shareReady(); return; }
  const post = to === 'tg' && s.n === 0 ? postText(s).trim() : '';
  // Not awaited: the share screen must open straight from the tap.
  if (post) { try { navigator.clipboard?.writeText(post).catch(() => {}); } catch { /* they can still type it there */ } }
  const fall = () => {
    if (s.zip) sh.download(s.zip, sh.zipName(s.v)); else s.files.forEach(f => sh.download(f, f.name));
    if (share === s) shareDone(to, true);
    if (to === 'phone') toast('Saved. Look in your Downloads.');
  };
  if (viaSheet(to, s.files)) {
    // Android passes the post along as the caption. On iPhone, extra text can
    // knock the file out of some apps, so there it only goes on the clipboard.
    try { await navigator.share({ files: s.files, ...(post && !isIOS && { text: post }) }); }
    catch (e) { if (e.name === 'AbortError') return; console.error(e); fall(); return; }
  } else { fall(); return; }
  if (share !== s) return;
  if (s.n + 1 < s.groups.length) { s.n++; s.files = null; drawShare(); prepShare(); } else shareDone(to);
}

/* ---------- journal ---------- */
const form = type => S.drafts[type] || { a: { ...todaysNote(type)?.a }, day: todaysNote(type)?.day || null };
function editDraft(type, k, v) {
  const d = S.drafts[type] ||= form(type);
  d.a[k] = v;
  clearTimeout(editDraft.t);
  editDraft.t = setTimeout(flushDrafts, 300);
  editDraft.dirty = true;
}
async function flushDrafts() {
  clearTimeout(editDraft.t);
  if (!editDraft.dirty) return;
  editDraft.dirty = false;
  await saveDrafts().catch(e => sorry(e, "Your note isn't saving. Copy it somewhere safe."));
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function renderJournal() {
  jmode ||= new Date().getDay() === S.settings.checkDay && !todaysNote('sat') ? 'sat' : 'day';
  const f = focusNow(), day = jmode === 'day', { a, day: editing } = form(jmode);
  const ta = ([k, l]) => `<label class="lab${k === 'q5' ? ' hl' : ''}" for="j-${k}">${l}</label><textarea id="j-${k}" data-j="${k}">${esc(a[k] || '')}</textarea>`;
  $('v-journal').innerHTML = `
<div class="top"><span class="brand">Practice journal</span><span class="small">Private to you</span></div>
<h2>Journal</h2>
<div class="focus">${f ? `This week's focus<b>${esc(f)}</b>` : "No focus yet. Set one on Today or in your weekly check-in."}</div>
<div class="seg"><button data-act="jmode" data-mode="day" class="${day ? 'on' : ''}" aria-pressed="${day}">Daily note</button><button data-act="jmode" data-mode="sat" class="${day ? '' : 'on'}" aria-pressed="${!day}">Weekly check-in</button></div>
<div class="card">${day ? `<h3>${editing ? dayName(editing) + "'s note" : 'Today, 2 minutes'}</h3>${DAYQ.map(ta).join('')}<span class="lab">How my voice felt</span><div class="chips" style="margin:6px 0 0">${FEEL.map(x => `<button class="chip${a.felt === x ? ' on' : ''}" data-act="feel" data-v="${x}" aria-pressed="${a.felt === x}">${x}</button>`).join('')}</div>`
    : `<h3>Weekly check-in, 10 to 15 minutes</h3><div class="pickday"><label for="checkDay">My check-in day</label><select id="checkDay"><option value="">Any day</option>${DAYS.map((d, i) => `<option value="${i}"${S.settings.checkDay === i ? ' selected' : ''}>${d}</option>`).join('')}</select></div><p class="small">Listen to one take from this week first.</p><button class="btn quiet s" data-act="go" data-tab="playlist" style="margin-top:8px">Open my playlist</button>${SATQ.map(ta).join('')}`}
<button class="btn wide" data-act="saveNote" style="margin-top:16px">${editing ? 'Update note' : 'Save note'}</button></div>
<div class="day">Past notes</div>
${S.notes.map(e => `<div class="je"><b>${dayName(e.day)}</b> <span class="tag t${e.type === 'day' ? 0 : 1}">${e.type === 'day' ? 'Daily note' : 'Weekly check-in'}</span>${(e.type === 'day' ? [...DAYQ, ['felt', 'How my voice felt']] : SATQ).filter(q => e.a[q[0]]).map(q => `<p><span class="small">${q[1]}</span>\n${esc(e.a[q[0]])}</p>`).join('')}</div>`).join('') || '<p class="note">Nothing yet. Your notes show up here, newest first.</p>'}`;
}
async function doSaveNote() {
  const type = jmode, { a, day } = form(type), out = {};
  for (const [k, v] of Object.entries(a)) if (String(v || '').trim()) out[k] = String(v).trim();
  if (!Object.keys(out).length) { toast('Write at least one line first.'); return; }
  clearTimeout(editDraft.t); editDraft.dirty = false;
  try {
    await saveNote(type, out, day || dayKey());
    renderJournal(); $('v-journal').scrollTop = 0;
    toast(type === 'sat' && out.q5 ? 'Saved. Your focus for the week is set.' : 'Saved.');
    askPersist();
  } catch (e) { sorry(e, "That note didn't save. Try again."); }
}

/* ---------- songs, guide ---------- */
function renderSongs() {
  const typed = $('newSong')?.value || '';
  $('v-songs').innerHTML = `<div class="top"><span class="brand">My songs</span><span class="small">Tap a song to move it</span></div><h2>Song list</h2>
${GROUPS.map((h, g) => `<div class="grp g${g}"><h3>${h}</h3>${S.songs.filter(s => s.g === g).map(s => `<button class="song" data-act="song" data-id="${s.id}"><span class="grow">${esc(s.name)}</span>${svg(ICO.move)}</button>`).join('') || '<p class="note">Nothing here yet</p>'}</div>`).join('')}
<form class="addsong" id="addSong"><input type="text" id="newSong" maxlength="80" placeholder="Add a song" aria-label="Song name" autocomplete="off" enterkeyhint="done" value="${esc(typed)}"><button class="btn" type="submit">Add</button></form>`;
}
function renderGuide() {
  if ($('v-guide').childElementCount) { showBook(); return; }
  $('v-guide').innerHTML = `<div class="top"><span class="brand">Guidebook</span></div><h2 class="gbt">${esc(GUIDEBOOK_TITLE)}</h2>${bookHTML()}`;
  startBook();
}

/* ---------- moving around ---------- */
const VIEWS = { today: renderToday, studio: renderStudio, playlist: renderPlaylist, journal: renderJournal, songs: renderSongs, guide: renderGuide };
function go(t) {
  if (t !== 'studio') studioPause();
  if (t === 'studio') stopTakes();
  const same = t === tab;
  tab = t;
  VIEWS[t]();
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + t));
  document.querySelectorAll('nav button').forEach(b => { const on = b.dataset.tab === t; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('v-' + t).scrollTop = 0;
  if (!same) { $('v-' + t).focus({ preventScroll: true }); rise($('v-' + t)); }
}
const askPersist = () => navigator.storage?.persist?.().catch(() => {});

function welcome() {
  sheet(`${bulbs(7)}<h3>Welcome to the Green Room</h3>
${isIOS && !installed() ? `<p><b>First, put this on your home screen.</b> The home screen app keeps its own takes, so start there.</p>${IOS_STEPS}<p class="small">If you opened this link inside Telegram, open it in Safari first.</p>` : ''}
<label class="small" for="myName">What should we call you?</label><input type="text" id="myName" maxlength="24" autocomplete="given-name" value="${esc(S.settings.name)}" style="margin:4px 0 14px">
<ul><li><b>Your takes and notes live on this phone.</b> Nobody sees them unless you share them.</li>
<li>They can be lost if you clear your browser data, delete the home screen app or switch phones. Save your takes to your phone or Drive.</li>
<li>Grab headphones before you record.</li></ul>
<button class="btn wide" data-act="welcomeDone">${isIOS && !installed() ? 'Use it here for now' : "Let's go"}</button>`, true);
}
async function settingsSheet() {
  const e = await navigator.storage?.estimate?.().catch(() => null), kept = await navigator.storage?.persisted?.().catch(() => false);
  sheet(`<h3>Settings</h3><label class="small" for="myName">Your name</label><input type="text" id="myName" maxlength="24" autocomplete="given-name" value="${esc(S.settings.name)}" style="margin:4px 0 14px">
<p class="small">Your takes and notes live on this phone${e ? `, using about ${Math.max(1, Math.round((e.usage || 0) / 1e6))} MB` : ''}. ${kept ? 'Your phone has agreed not to clear them on its own.' : 'If your phone runs very low on space, it could clear them.'} They can still be lost if you clear browser data, delete the home screen app or switch phones, so save your takes to your phone or Drive.</p>
<div class="stack"><button class="btn" data-act="saveName">Save</button><button class="btn quiet" data-act="delay">Fix recording delay</button></div>`);
}
function delaySheet() {
  studioPause();
  const d = S.settings.delay;
  sheet(`<h3>Fix recording delay</h3><p>Every phone records a little late. The app guesses how late. This test measures it, so your vocals land on the beat.</p>
<ol><li>Go somewhere quiet and turn your volume up.</li><li>Using headphones? Hold one earpiece right against your phone's mic. If not, just set the phone down.</li><li>Tap Start. You'll hear 6 clicks.</li></ol>
<p class="small">${d == null ? 'Right now the app is guessing.' : `Measured: ${Math.round(d * 1000)} ms.`} Run it again if you switch headphones.</p>
<div class="stack"><button class="btn" data-act="runDelay">Start</button>${d == null ? '' : '<button class="btn quiet" data-act="resetDelay">Go back to guessing</button>'}<button class="btn quiet" data-act="close">Close</button></div>`);
}

const A = {
  go: d => go(d.tab),
  close: closeSheet,
  shade: () => { if (!sheetLocked) closeSheet(); },
  settings: settingsSheet,
  async saveName() { S.settings.name = $('myName').value.trim(); closeSheet(); await saveSettings(); go(tab); },
  async welcomeDone() { S.settings.name = $('myName').value.trim(); S.settings.welcomed = true; closeSheet(); await saveSettings(); go('today'); askPersist(); },
  async install() {
    if (!installEvent) { howToInstall(); return; }
    installEvent.prompt(); await installEvent.userChoice; installEvent = null; renderToday();
  },
  recordLabel(d) { wantLabel = d.label; go('studio'); toast(`Ready for your ${d.label.toLowerCase()}. Hit the gold button when you are.`); },
  listen(d) { viewVol = S.takes.find(t => t.id === d.id).volId; go('playlist'); if (now?.id !== d.id || player.paused) playTake(d.id); },
  journal(d) { jmode = d.mode; go('journal'); },
  editFocus() { $('focusCard').innerHTML = focusCard(true); const t = $('focusText'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); },
  async saveFocus() {
    const v = $('focusText').value.trim();
    if (!v && !focusNow()) { toast('Write your focus first.'); return; }
    try { await saveFocus(v); $('focusCard').innerHTML = focusCard(); toast(v ? 'Focus set for the week.' : 'Focus cleared.'); if (v) { const r = $('focusCard').getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, 18); } } catch (e) { sorry(e, "That didn't save. Try again."); }
  },
  // studio
  pick(d) {
    sess().sel = d.id; saveSession().catch(() => {}); renderTracks(); renderFx();
    if (d.id === 'k' && !kt().clips.length) $('file').click();
  },
  mute(d) { const t = track(d.id); t.mute = !t.mute; au.applyFx(sess()); saveSession().catch(() => {}); renderTracks(); },
  addTrack() {
    const used = sess().tracks.map(t => t.name);
    let n = 2; while (used.includes('Vocal ' + n)) n++;
    const t = { id: uid(), kind: 'v', name: 'Vocal ' + n, c: 2 + (n - 2) % 3, vol: 70, rev: 20, echo: 5, preset: 'Bedroom', mute: false, nudge: 0, clips: [] };
    studioPause(); sess().tracks.push(t); sess().sel = t.id; saveSession().catch(() => {}); renderTracks(); renderFx();
    toast('New vocal track added. Hit record to sing on it.');
  },
  loadTrack: () => $('file').click(),
  preset(d) { Object.assign(sel(), au.PRESETS[d.p], { preset: d.p }); au.applyFx(sess()); saveSession().catch(() => {}); renderFx(); },
  undo() { studioPause(); const t = sel(); [t.clips, t.undo] = [t.undo, t.clips]; saveSession().catch(() => {}); renderTracks(); renderFx(); toast('Switched. Tap it again to switch back.'); },
  clearTrack() { sheet(`<h3>Clear ${esc(sel().name)}?</h3><p>This removes the recording from the Studio. Takes in your Playlist stay put.</p><div class="stack"><button class="btn" data-act="doClear">Clear it</button><button class="btn quiet" data-act="close">Keep it</button></div>`); },
  removeTrack() { if (!sel().clips.length) A.doClear(); else A.clearTrack(); },
  async doClear() {
    closeSheet(); studioPause();
    const t = sel();
    if (t.id === 'v1') { t.clips = []; delete t.undo; } else { sess().tracks = sess().tracks.filter(x => x !== t); sess().sel = 'v1'; }
    renderTracks(); renderFx();
    try { await saveSession(); await sweepAudio(); } catch (e) { sorry(e, "That change didn't save."); }
  },
  back() { const was = au.isPlaying(); studioPause(); pos = range().a; paintPos(); if (was) studioPlay(pos); },
  play() { if (au.isPlaying()) studioPause(); else studioPlay(); },
  loop() { loop = !loop; renderTransport(); },
  rec() { if (mode === 'rec') stopRec(); else if (mode === 'idle') startRec(); },
  cancelCount() { cancelRec = true; },
  keepVocals() { closeSheet(); useKaraoke(pickedFile, false); },
  dropVocals() { closeSheet(); useKaraoke(pickedFile, true); },
  saveTake: saveTakeSheet,
  trim: trimSheet,
  trimStep: d => setTrim(d.k, trimDraft[d.k] + +d.d),
  trimPlay() { if (au.isPlaying()) { studioPause(); paintTrim(); } else studioPlay(trimDraft.a); },
  trimAll() { studioPause(); trimDraft = { a: 0, b: au.length(sess()) }; pos = 0; paintTrim(); },
  trimFit() {
    const s = au.sungRange(sess());
    if (!s) { toast("We couldn't find any singing to fit to."); return; }
    studioPause();
    const full = au.length(sess()), a = Math.max(0, s.a - 1), b = Math.min(full, Math.max(s.b + 1.5, a + MIN_TRIM));
    trimDraft = { a: Math.min(a, b - MIN_TRIM), b }; pos = trimDraft.a; paintTrim();
  },
  async trimDone() {
    const { a, b } = trimDraft, full = au.length(sess());
    if (a < 0.05 && b > full - 0.05) delete sess().trim; else sess().trim = { a, b };
    pos = a; closeSheet();
    try { await saveSession(); toast(sess().trim ? `Trimmed to ${fmt(b - a)}.` : 'Back to the whole song.'); } catch (e) { sorry(e, "The trim didn't save. Try again."); }
  },
  label(d, el) {
    $('sheet').querySelectorAll('.chip').forEach(c => { c.classList.toggle('on', c === el); c.setAttribute('aria-pressed', c === el); });
    $('labNote').textContent = labelNote(d.label, takesOn(dayKey()).map(t => t.label));
  },
  doSave,
  delay: delaySheet,
  async runDelay() {
    stopTakes(); mode = 'working';
    sheet('<h3>Listening...</h3><p>Stay quiet for about 5 seconds.</p>', true);
    let d = null, err = null;
    try { d = await au.measureDelay(); } catch (e) { err = e; }
    mode = 'idle'; closeSheet();
    if (err) sorry(err, "The test didn't run. Try again.");
    else if (d == null) toast("We couldn't hear the clicks clearly. Turn the volume up, get closer to the mic and try again.", 7000);
    else { S.settings.delay = d; await saveSettings(); toast(`Done. Your phone runs ${Math.round(d * 1000)} ms late, and new recordings will be corrected.`, 6000); }
    if (tab === 'studio') renderStudio();
  },
  async resetDelay() { S.settings.delay = null; closeSheet(); await saveSettings(); toast('Back to guessing.'); },
  // playlist
  playTake: d => playTake(d.id),
  rename(d) {
    const t = S.takes.find(x => x.id === d.id);
    sheet(`<h3>Edit this take</h3><p class="small">${t.label}, ${dayName(t.day)} at ${clockTime(t.at)}</p>${nameField(t.name || '')}<div class="stack" style="margin-top:0"><button class="btn" data-act="doRename" data-id="${t.id}">Save name</button><button class="btn quiet" data-act="close">Cancel</button><button class="link away" data-act="remove" data-id="${t.id}">Remove this take</button></div>`);
  },
  remove(d) {
    const t = S.takes.find(x => x.id === d.id);
    sheet(`<h3>Remove this take?</h3><p>${t.name ? `<b>${esc(t.name)}</b><br>` : ''}${t.label}, ${dayName(t.day)} at ${clockTime(t.at)}</p><p class="small">This erases the recording from the app for good. Your streak and milestones stay. If you might want it later, save it to your phone or Drive first.</p>
<div class="stack"><button class="btn" data-act="close">Keep it</button><button class="btn quiet" data-act="shareTake" data-id="${t.id}">Save a copy first</button><button class="btn quiet warn" data-act="doRemove" data-id="${t.id}">Remove take</button></div>`);
  },
  async doRemove(d, el) {
    el.disabled = true;
    try {
      await removeTake(d.id);
      if (now?.id === d.id) { stopTakes(); player.removeAttribute('src'); player.load(); URL.revokeObjectURL(now.url); now = null; }
      closeSheet(); renderPlaylist(); toast('Take removed.');
    } catch (e) { el.disabled = false; sorry(e, "That take didn't come off. Try again."); }
  },
  async doRename(d) {
    const name = $('takeName').value.trim();
    try { await renameTake(d.id, name); closeSheet(); renderTakes(); toast(name ? 'Renamed.' : 'Name removed.'); } catch (e) { sorry(e, "That name didn't save. Try again."); }
  },
  vol(d) { viewVol = d.id; renderPlaylist(); },
  cover: coverSheet,
  swatch(d) { cd.c = +d.c; cd.use = false; paintCover(); },
  usePhoto() { cd.use = true; paintCover(); },
  pickPhoto: () => $('photo').click(),
  coverDone: saveCover,
  newVol() { const n = curVol().n + 1; sheet(`<h3>Start Vol. ${n}?</h3><p>New takes go in a fresh playlist. ${esc(curVol().title)} stays right here with everything in it.</p><div class="stack"><button class="btn" data-act="doNewVol">Start Vol. ${n}</button><button class="btn quiet" data-act="close">Not yet</button></div>`); },
  async doNewVol() { closeSheet(); try { await startVolume(); } catch (e) { sorry(e, "That didn't save. Try again."); } viewVol = null; renderPlaylist(); $('v-playlist').scrollTop = 0; },
  shareTake: d => shareSheet(null, d.id),
  shareAll: d => shareSheet(d.to),
  shareSet(d) { Object.assign(share, { set: d.k, n: 0, files: null }); setPost(share); drawShare(); prepShare(); },
  shareGo: d => shareGo(d.to),
  // journal, songs, guide
  jmode(d) { flushDrafts(); jmode = d.mode; const y = $('v-journal').scrollTop; renderJournal(); $('v-journal').scrollTop = y; },
  feel(d) {
    const on = form('day').a.felt === d.v ? '' : d.v;
    editDraft('day', 'felt', on);
    $('v-journal').querySelectorAll('[data-act=feel]').forEach(b => { b.classList.toggle('on', b.dataset.v === on); b.setAttribute('aria-pressed', b.dataset.v === on); });
  },
  saveNote: doSaveNote,
  song(d) {
    const s = S.songs.find(x => x.id === d.id);
    sheet(`<h3>${esc(s.name)}</h3><p>Move it to:</p><div class="stack">${GROUPS.map((g, i) => `<button class="btn${i === s.g ? '' : ' quiet'}" data-act="moveSong" data-id="${s.id}" data-g="${i}">${g}${i === s.g ? ' (here now)' : ''}</button>`).join('')}<button class="link" data-act="dropSong" data-id="${s.id}">Remove from my list</button></div>`);
  },
  async moveSong(d) { const s = S.songs.find(x => x.id === d.id); s.g = +d.g; closeSheet(); renderSongs(); try { await putSong(s); } catch (e) { sorry(e, "That didn't save. Try again."); } },
  async dropSong(d) { closeSheet(); try { await removeSong(d.id); } catch (e) { sorry(e, "That didn't save. Try again."); } renderSongs(); },
  async update() {
    if (busy() || typing()) return;
    await flushDrafts();
    reloading = true;
    const w = (await navigator.serviceWorker.getRegistration())?.waiting;
    if (!w) { location.reload(); return; }
    w.postMessage('update');
    setTimeout(() => location.reload(), 3000);      // in case the phone never says it switched
  },
};
// Touch the mirror: sparkles, and a new note.
document.addEventListener('click', e => {
  if (!e.target.closest('.mirror') || e.target.closest('button,textarea')) return;
  burst(e.clientX, e.clientY);
  const p = $('lip').parentNode;
  $('lip').textContent = NOTES[++lip % NOTES.length];
  p.classList.remove('wrote'); void p.offsetWidth; p.classList.add('wrote');
});
const DURING_REC = new Set(['rec', 'cancelCount']);
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (busy() && !DURING_REC.has(el.dataset.act)) { if (mode === 'rec') toast("You're recording. Tap the gold button to stop first."); return; }
  A[el.dataset.act](el.dataset, el);
});
// Done on the keyboard puts it away, so the buttons underneath can be reached.
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('.sheet') && e.target.type === 'text') e.target.blur(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('count').hidden) cancelRec = true; else if (!$('sheet').hidden && !sheetLocked) closeSheet(); } });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.type === 'range') t.style.setProperty('--v', (t.value - t.min) / (t.max - t.min || 1) * 100 + '%');
  if (t.id === 'coverTitle') { cd.title = t.value; paintCover(); } else if (t.id === 'zoom') { cd.z = +t.value; cd.moved = true; paintCover(); }
  if (t.id === 'post') posts.set(share.key, t.value);
  if (t.dataset.fx) {
    const k = t.dataset.fx;
    if (k === 'nudge' && Math.abs(t.value) < 10) t.value = 0;       // easy to land back on zero
    sel()[k] = +t.value;
    $('o-' + k).textContent = k === 'nudge' ? nudgeText(+t.value) : t.value;
    au.applyFx(sess());
  } else if (t.dataset.j) editDraft(jmode, t.dataset.j, t.value);
  else if (t.id === 'seek') { if (au.isPlaying()) { studioPause(); resume = true; } pos = range().a + +t.value; paintPos(); } else if (t.dataset.scrub !== undefined) t.dataset.drag = 1;
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.fx) {
    saveSession().catch(() => {});
    if (t.dataset.fx === 'nudge') { renderTracks(); if (au.isPlaying()) { const p = au.position(); studioPlay(p); } }
  } else if (t.id === 'takeName' && $('labNote')) {   // keep what they typed, even if they go trim first
    sess().takeName = t.value.trim(); saveSession().catch(() => {});
  } else if (t.id === 'seek') { pos = range().a + +t.value; paintPos(); if (resume) studioPlay(pos); resume = false; } else if (t.id === 'focusText') {     // also saved when they tap away without pressing Save
    if (t.value.trim()) saveFocus(t.value.trim()).catch(err => sorry(err, "That didn't save. Try again."));
  } else if (t.id === 'checkDay') {
    S.settings.checkDay = t.value === '' ? null : +t.value;
    saveSettings().then(() => toast(t.value === '' ? 'Check in on any day you like.' : `Your check-in day is ${DAYS[t.value]}.`)).catch(e => sorry(e, "That didn't save. Try again."));
  } else if (t.dataset.scrub !== undefined) { player.currentTime = +t.value; delete t.dataset.drag; } else if (t.id === 'photo') { const f = t.files[0]; t.value = ''; if (f) takePhoto(f); } else if (t.id === 'file') {
    pickedFile = t.files[0]; t.value = '';
    if (!pickedFile || busy()) return;
    studioPause();
    if (sess().tracks.some(x => x.kind === 'v' && x.clips.length)) {
      sheet(`<h3>New karaoke track</h3><p>You have vocals recorded over the old one. Clear them and start fresh?</p><p class="small">Takes in your Playlist stay put either way.</p><div class="stack"><button class="btn" data-act="dropVocals">Clear vocals, start fresh</button><button class="btn quiet" data-act="keepVocals">Keep my vocals</button><button class="btn quiet" data-act="close">Cancel</button></div>`);
    } else useKaraoke(pickedFile, false);
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id !== 'addSong') return;
  const name = $('newSong').value.trim();
  if (!name) return;
  try { await putSong({ id: uid(), name, g: 1, at: Date.now() }); } catch (err) { sorry(err, "That didn't save. Try again."); return; }
  $('newSong').value = ''; renderSongs(); $('newSong').focus();
});

/* ---------- background, new day, updates ---------- */
let day = dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    flushDrafts();
    if (mode === 'rec') stopRec();       // a call or screen lock: keep what they sang
    else if (mode === 'arming') cancelRec = true;
    else studioPause();
    return;
  }
  lookForUpdate();
  if (day !== dayKey()) { day = dayKey(); if ((tab === 'today' && !typing()) || tab === 'playlist') VIEWS[tab](); }
});
addEventListener('pagehide', flushDrafts);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; if (tab === 'today' && $('sheet').hidden && !typing()) renderToday(); });

let swReg = null, reloading = false;
const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range';
let updateReady = false;
function showUpdate() { $('update').hidden = !updateReady || busy() || typing(); }
// Ask for a new version, then keep looking for a while. iPhones don't reliably
// announce that one has arrived, so the app can't just wait to be told.
let looking = 0;
async function lookForUpdate() {
  if (!swReg) return;
  const my = ++looking;
  swReg.update().catch(() => {});        // offline is fine
  for (let i = 0; i < 40 && my === looking && !updateReady; i++) {
    const r = await navigator.serviceWorker.getRegistration().catch(() => null);
    if (r?.waiting && navigator.serviceWorker.controller) updateReady = true;
    else await new Promise(ok => setTimeout(ok, 1500));
  }
  showUpdate();
}
addEventListener('pageshow', e => { if (e.persisted) lookForUpdate(); });
document.addEventListener('focusin', () => { if (typing()) $('update').hidden = true; });
// Wait a moment, so the notice can't push a button out from under a thumb.
document.addEventListener('focusout', () => setTimeout(showUpdate, 800));
async function startWorker() {
  if (!('serviceWorker' in navigator)) return;
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) location.reload();
    else if (had) { updateReady = true; showUpdate(); }   // switched underneath us: this screen is the old version
    had = true;
  });
  try {
    swReg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    lookForUpdate();
    setInterval(() => { if (!document.hidden) lookForUpdate(); }, 15 * 60 * 1000);
  } catch (e) { console.error(e); }
}

(async () => {
  startWorker();
  try { await load(); } catch (e) {
    console.error(e);
    // Never wipe or replace anything here: what's stored may be fine next time.
    $('v-today').innerHTML = `<h2>Hang on</h2><p class="card">${e?.name === 'VersionError' ? 'This is an older copy of the app. Close it fully and open it again to get the new one.' : "The app couldn't open its storage. Close it fully and open it again. If you're in a private window, use a normal one."} Your takes haven't been touched.</p>`;
    $('nav').inert = true;
    return;
  }
  sweepAudio().catch(() => {});
  go('today');
  drift(() => busy() || au.isPlaying());
  if (!S.settings.welcomed) welcome();
})();
