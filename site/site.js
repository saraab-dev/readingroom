// The hour of the library: the pictures are the app's own room at each of them.
const WHAT = { dawn: 'Dawn, with mountains outside', morning: 'Morning, by the sea', noon: 'Noon over a courtyard', golden: 'The golden hour, in the garden', dusk: 'Dusk in the desert', night: 'Night, and the courtyard lit' };
const root = document.documentElement;
const room = document.getElementById('room');
const box = document.querySelector('.hours');
const path = box.querySelector('.path');
const all = [...path.querySelectorAll('button')];
const now = document.getElementById('now');
box.hidden = false;

const high = () => path.querySelector('svg').clientHeight / 100;
/** Where the i-th hour is on the curve (M50 88 Q300 -56 550 88). */
function place() {
  const k = high();
  all.forEach((b, i) => {
    const t = i / 5;
    b.style.setProperty('--y', `${((1 - t) ** 2 * 88 + 2 * t * (1 - t) * -56 + t * t * 88) * k}px`);
  });
  sun();
}
function sun() {
  const i = all.findIndex((b) => b.dataset.hour === root.dataset.hour);
  const s = path.querySelector('.sun').style;
  s.setProperty('--x', `${((i + 0.5) / 6) * 100}%`);
  s.setProperty('--y', all[i].style.getPropertyValue('--y'));
}
function picture(hour) {
  let p = room.querySelector(`[data-for="${hour}"]`);
  if (!p) {
    p = room.querySelector('picture').cloneNode(true);
    p.classList.remove('on');
    p.dataset.for = hour;
    p.querySelector('source').srcset = `img/${hour}-tall.webp`;
    p.querySelector('img').src = `img/${hour}-wide.webp`;
    room.append(p);
  }
  return p;
}
async function show(hour, said = true) {
  root.dataset.hour = hour;
  for (const b of all) {
    const on = b.dataset.hour === hour;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  sun();
  if (said) now.textContent = WHAT[hour];
  const p = picture(hour);
  await p.querySelector('img').decode().catch(() => {});
  if (root.dataset.hour !== hour) return; // (another was chosen meanwhile)
  for (const q of room.querySelectorAll('picture')) {
    q.classList.toggle('on', q === p);
    q.querySelector('img').alt = q === p ? `The library: two curved bookcases with ivy, an armchair, a desk and an arched window. ${WHAT[hour]}.` : '';
  }
}
path.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) show(b.dataset.hour);
});
path.addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const next = all[(all.findIndex((b) => b.dataset.hour === root.dataset.hour) + d + all.length) % all.length];
  show(next.dataset.hour);
  next.focus();
});
path.addEventListener('pointerover', (e) => e.target.dataset.hour && e.target.localName === 'button' && picture(e.target.dataset.hour)); // (it is likely to be wanted)
new ResizeObserver(place).observe(path);
place();
show(root.dataset.hour, false);
now.textContent = `By your clock: ${WHAT[root.dataset.hour][0].toLowerCase()}${WHAT[root.dataset.hour].slice(1)}`;
