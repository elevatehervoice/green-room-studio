// The fun part: twinkles on the mirror, sparkles under a fingertip, and a
// glitter shower when a take is saved. Skipped if the phone asks for less motion.
const PATH = 'M12 0c.9 7.6 3.5 10.9 12 12-8.5 1.1-11.1 4.4-12 12-.9-7.6-3.5-10.9-12-12 8.5-1.1 11.1-4.4 12-12z';
const INK = ['#fff', '#fff0c2', '#f3c64a', '#ffb3a0', '#c3a6ff', '#a9f0cb'];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a, b) => a + Math.random() * (b - a);
const star = (cls, style) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" style="${style}"><path d="${PATH}"/></svg>`;

// Placed by hand around the words, so they never sit on top of them. [right %, top %, size, delay]
export const twinkles = () => [[7, 15, 24, 0], [22, 10, 11, 1.3], [3, 31, 11, 2.4], [34, 18, 9, 3.1], [16, 25, 10, .7], [3, 61, 12, 1.9]]
  .map(([r, t, s, d], i) => star('twk', `right:${r}%;top:${t}%;width:${s}px;height:${s}px;fill:${INK[i % 3]};animation-delay:${d}s`)).join('');

function fly(x, y, dx, dy, size, ms, delay = 0) {
  const box = document.createElement('div');
  box.innerHTML = star('fly', `left:${x}px;top:${y}px;width:${size}px;height:${size}px;fill:${INK[Math.floor(rnd(0, INK.length))]}`);
  const e = box.firstChild, spin = rnd(-200, 200);
  document.body.append(e);
  const at = (f, s) => `translate(-50%,-50%) translate(${dx * f}px,${dy * f}px) rotate(${spin * f}deg) scale(${s})`;
  e.animate([{ transform: at(0, 0), opacity: 0 }, { transform: at(.45, 1), opacity: 1, offset: .25 }, { transform: at(.85, .8), opacity: 1, offset: .7 }, { transform: at(1, 0), opacity: 0 }],
    { duration: ms, delay, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' }).onfinish = () => e.remove();
}
export function burst(x, y, n = 14) {
  if (calm()) return;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + rnd(-.2, .2), r = rnd(34, 110); fly(x, y, Math.cos(a) * r, Math.sin(a) * r, rnd(8, 24), rnd(600, 1100)); }
}
export function shower(n = 44) {
  if (calm()) return;
  const b = document.getElementById('app').getBoundingClientRect();
  for (let i = 0; i < n; i++) fly(rnd(b.left, b.right), b.top + rnd(-20, b.height * .35), rnd(-40, 40), rnd(b.height * .25, b.height * .6), rnd(8, 26), rnd(1300, 2400), rnd(0, 700));
}

// Lipstick notes, borrowed from the guidebook. A new one each day, or tap the mirror for another.
export const NOTES = ['feeling over perfect', 'let it be messy', 'the rough ones are the proof', 'consistent beats perfect', "notice, don't judge", 'your voice, nobody else\'s', 'cracks and all', 'somebody needs to hear you'];


// Slow gold specks drifting up behind everything, like the Green Room Frequency site.
// They stop while you record or play, so the phone keeps all its attention on the audio.
export function drift(quiet) {
  if (calm()) return;
  const box = document.getElementById('app'); if (!box) return;
  const cv = document.createElement('canvas'); cv.className = 'drift'; cv.setAttribute('aria-hidden', 'true');
  box.append(cv);
  const cx = cv.getContext('2d'); let W = 0, H = 0, dots = [], shown = true;
  const make = () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(.6, 2), vy: rnd(.08, .28), sw: rnd(0, 6.28), tw: rnd(0, 6.28) });
  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 2), b = box.getBoundingClientRect(); W = b.width; H = b.height;
    cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); dots = Array.from({ length: 14 }, make);
  };
  size(); addEventListener('resize', size);
  (function frame() {
    const hush = quiet() || document.hidden;
    if (hush) { if (shown) { cx.clearRect(0, 0, W, H); shown = false; } }
    else {
      shown = true; cx.clearRect(0, 0, W, H);
      for (const p of dots) {
        p.y -= p.vy; p.sw += .01; p.tw += .03;
        if (p.y < -10) { p.y = H + 10; p.x = rnd(0, W); }
        const x = p.x + Math.sin(p.sw) * 12, a = .2 + .4 * (.5 + .5 * Math.sin(p.tw));
        const g = cx.createRadialGradient(x, p.y, 0, x, p.y, p.r * 4);
        g.addColorStop(0, `rgba(255,240,194,${a})`); g.addColorStop(.35, `rgba(243,198,74,${a * .5})`); g.addColorStop(1, 'rgba(243,198,74,0)');
        cx.fillStyle = g; cx.beginPath(); cx.arc(x, p.y, p.r * 4, 0, 6.283); cx.fill();
      }
    }
    requestAnimationFrame(frame);
  })();
}

// Each screen's pieces drift up into place when you open it.
export function rise(view) {
  if (calm() || !view || !view.animate) return;
  [...view.children].slice(0, 10).forEach((e, i) => e.animate(
    [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
    { duration: 480, delay: i * 55, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }));
}
