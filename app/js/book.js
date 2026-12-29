// The finished guidebook, shown as pages you swipe through sideways like a book.
// Page pictures live in app/guidebook and are made from the PDF with
// tools/guidebook.sh. Which page they were on is remembered on this phone.
import { GUIDEBOOK_PAGES, GUIDEBOOK_PDF, GUIDEBOOK_LINK } from './config.js';

const KEY = 'grs-guide-page';
const pad = n => String(n).padStart(2, '0');
const src = n => `guidebook/page-${pad(n)}.webp`;
let book, raf = 0, pdfFile = null;
const phone = () => matchMedia('(pointer: coarse)').matches;
const appMode = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;

// The PDF is read ahead of time, because phones only open the share sheet
// straight from a tap. On a phone it goes to the share sheet (Save to Files,
// Books, Print), so the app is never left showing a PDF with no way back.
function readPdf() {
  if (pdfFile || !phone()) return;
  fetch(GUIDEBOOK_PDF).then(r => r.ok ? r.blob() : null).then(b => {
    if (b) pdfFile = new File([b], 'The Green Room Frequency Guidebook.pdf', { type: 'application/pdf' });
  }).catch(() => {});
}
function openPdf() {
  try {
    if (pdfFile && navigator.canShare?.({ files: [pdfFile] })) {
      navigator.share({ files: [pdfFile], title: 'The Green Room Frequency Guidebook' }).catch(() => {});
      return;
    }
  } catch { /* fall through */ }
  const a = document.createElement('a');
  a.href = GUIDEBOOK_PDF;
  if (appMode()) a.download = 'The Green Room Frequency Guidebook.pdf'; else { a.target = '_blank'; a.rel = 'noopener'; }
  document.body.append(a); a.click(); a.remove();
}

export function bookHTML() {
  const pages = Array.from({ length: GUIDEBOOK_PAGES }, (_, i) =>
    `<button class="pg" data-book="zoom" data-n="${i + 1}" aria-label="Page ${i + 1}, tap to see it bigger"><img src="${src(i + 1)}" alt="" width="612" height="792" ${i < 2 ? '' : 'loading="lazy" '}decoding="async" draggable="false"></button>`).join('');
  return `<div class="book" id="book" aria-roledescription="book" aria-label="Guidebook, swipe left and right to turn pages">${pages}</div>
<div class="bookbar"><button class="pb" data-book="prev" aria-label="Previous page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z"/></svg></button>
<span class="small" id="pgNum" aria-live="polite">Page 1 of ${GUIDEBOOK_PAGES}</span>
<button class="pb" data-book="next" aria-label="Next page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z"/></svg></button></div>
<p class="small booktip">Swipe to turn the page. Tap a page to see it bigger.</p>
<div class="card final"><h3>Open it another way</h3><p class="small">${GUIDEBOOK_LINK ? 'Save the whole guidebook to your phone or print it, or view it online in Canva.' : 'Save the whole guidebook to your phone or print it.'}</p><div class="bookways"><button class="btn s pdf" data-book="pdf">Save or print the PDF</button>${GUIDEBOOK_LINK ? `<a class="btn s quiet pdf" href="${GUIDEBOOK_LINK}" target="_blank" rel="noopener noreferrer">View online</a>` : ''}</div></div>`;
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
  readPdf();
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
  z.innerHTML = `<div class="zoombar"><span class="small">Page ${n} &middot; tap the page to zoom</span><button class="btn s zoomx" data-book="unzoom">Close</button></div>
<div class="zoomin"><img src="${src(n)}" alt="Page ${n} of the guidebook" data-book="zoomtoggle"></div>`;
  document.getElementById('app').append(z);
  z.querySelector('.zoomx').focus();
}
function unzoom() {
  document.querySelector('.zoom')?.remove();
  book?.querySelector(`[data-n="${current()}"]`)?.focus({ preventScroll: true });
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-book]');
  if (!el) return;
  const k = el.dataset.book;
  if (k === 'prev') turn(current() - 1);
  else if (k === 'next') turn(current() + 1);
  else if (k === 'zoom') zoom(+el.dataset.n);
  else if (k === 'unzoom') unzoom();
  else if (k === 'zoomtoggle') el.classList.toggle('big');
  else if (k === 'pdf') openPdf();
});
document.addEventListener('keydown', e => {
  const z = document.querySelector('.zoom');
  if (z && e.key === 'Escape') { unzoom(); return; }
  if (!book || !book.closest('.view.on') || z || e.target.closest('input,textarea')) return;
  if (e.key === 'ArrowLeft') turn(current() - 1);
  else if (e.key === 'ArrowRight') turn(current() + 1);
});
