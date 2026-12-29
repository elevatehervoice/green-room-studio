// The finished guidebook, shown as pages you swipe through sideways like a book.
// Page pictures live in app/guidebook and are made from the PDF with
// tools/guidebook.sh. Which page they were on is remembered on this phone.
import { GUIDEBOOK_PAGES, GUIDEBOOK_PDF, GUIDEBOOK_LINK } from './config.js';

const KEY = 'grs-guide-page';
const pad = n => String(n).padStart(2, '0');
const src = n => `guidebook/page-${pad(n)}.webp`;
let book, raf = 0;

export function bookHTML() {
  const pages = Array.from({ length: GUIDEBOOK_PAGES }, (_, i) =>
    `<button class="pg" data-book="zoom" data-n="${i + 1}" aria-label="Page ${i + 1}, tap to see it bigger"><img src="${src(i + 1)}" alt="" width="612" height="792" ${i < 2 ? '' : 'loading="lazy" '}decoding="async" draggable="false"></button>`).join('');
  return `<div class="book" id="book" aria-roledescription="book" aria-label="Guidebook, swipe left and right to turn pages">${pages}</div>
<div class="bookbar"><button class="pb" data-book="prev" aria-label="Previous page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z"/></svg></button>
<span class="small" id="pgNum" aria-live="polite">Page 1 of ${GUIDEBOOK_PAGES}</span>
<button class="pb" data-book="next" aria-label="Next page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z"/></svg></button></div>
<p class="small booktip">Swipe to turn the page. Tap a page to see it bigger.</p>
<div class="card final"><h3>Open it another way</h3><p class="small">${GUIDEBOOK_LINK ? 'Open the whole guidebook as a PDF to save or print it, or view it online in Canva.' : 'Opens the whole guidebook as a PDF, so you can save it to your phone or print it.'}</p><div class="bookways"><a class="btn s pdf" href="${GUIDEBOOK_PDF}" target="_blank" rel="noopener">Open as a PDF</a>${GUIDEBOOK_LINK ? `<a class="btn s quiet pdf" href="${GUIDEBOOK_LINK}" target="_blank" rel="noopener noreferrer">View online</a>` : ''}</div></div>`;
}

const width = () => book.clientWidth;
const current = () => Math.round(book.scrollLeft / width()) + 1;

// Pages lean away as they slide, like paper turning.
function paint() {
  raf = 0;
  const w = width(), x = book.scrollLeft;
  book.querySelectorAll('.pg img').forEach((p, i) => {
    const d = Math.max(-1, Math.min(1, (i * w - x) / w));
    p.style.transformOrigin = d < 0 ? 'right center' : 'left center';
    p.style.transform = `perspective(1000px) rotateY(${d * -70}deg)`;
    p.style.opacity = 1 - Math.abs(d) * 0.5;
  });
  const n = current();
  document.getElementById('pgNum').textContent = `Page ${n} of ${GUIDEBOOK_PAGES}`;
  try { localStorage.setItem(KEY, n); } catch { /* private mode */ }
}

export function startBook() {
  book = document.getElementById('book');
  if (!book) return;
  book.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(paint); }, { passive: true });
  addEventListener('resize', () => { const n = current(); requestAnimationFrame(() => { turn(n, false); paint(); }); });
  let saved = 1;
  try { saved = +localStorage.getItem(KEY) || 1; } catch { /* private mode */ }
  requestAnimationFrame(() => { turn(saved, false); paint(); });
}

// The Guide tab is hidden until opened, so measure again once it shows.
export function showBook() {
  if (!book) return;
  let saved = 1;
  try { saved = +localStorage.getItem(KEY) || 1; } catch { /* private mode */ }
  requestAnimationFrame(() => { turn(saved, false); paint(); });
}

function turn(n, smooth = true) {
  n = Math.max(1, Math.min(GUIDEBOOK_PAGES, n));
  book.scrollTo({ left: (n - 1) * width(), behavior: smooth ? 'smooth' : 'auto' });
}

function zoom(n) {
  const z = document.createElement('div');
  z.className = 'zoom'; z.setAttribute('role', 'dialog'); z.setAttribute('aria-modal', 'true'); z.setAttribute('aria-label', `Page ${n}, bigger`);
  z.innerHTML = `<div class="zoomin"><img src="${src(n)}" alt="Page ${n} of the guidebook"></div><button class="btn s zoomx" data-book="unzoom">Close</button>`;
  document.getElementById('app').append(z);
  z.querySelector('.zoomx').focus();
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-book]');
  if (!el) return;
  const k = el.dataset.book;
  if (k === 'prev') turn(current() - 1);
  else if (k === 'next') turn(current() + 1);
  else if (k === 'zoom') zoom(+el.dataset.n);
  else if (k === 'unzoom') { el.closest('.zoom').remove(); book?.querySelector(`[data-n="${current()}"]`)?.focus({ preventScroll: true }); }
});
document.addEventListener('keydown', e => {
  const z = document.querySelector('.zoom');
  if (z && e.key === 'Escape') { z.remove(); return; }
  if (!book || !book.closest('.view.on') || z || e.target.closest('input,textarea')) return;
  if (e.key === 'ArrowLeft') turn(current() - 1);
  else if (e.key === 'ArrowRight') turn(current() + 1);
});
