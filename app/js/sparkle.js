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
