// Where you choose how the room is: the hour, the view, the weather, the lamps, walls and wood (mood.js). It changes as you
// choose, with the room to be seen beside the panel.
import { ICON } from '../icons.js';
import { CHOICES, USUAL } from './mood.js';

export function openMood(lib) {
  const { ui } = lib.app;
  const group = ([k, { name, of }]) => `<section><h3 id="mood-${k}">${name}</h3><div class="mood-row" role="radiogroup" aria-labelledby="mood-${k}" data-k="${k}">${of.map(([id, label, dot]) => `<button type="button" role="radio" data-v="${id}">${dot ? `<i style="--c:${dot}"></i>` : ''}${label}</button>`).join('')}</div></section>`;
  const body = ui.openPanel('mood', 'Your room', `<div class="mood">${Object.entries(CHOICES).map(group).join('')}<section><button type="button" class="btn wide" data-usual>${ICON.reset}<span>As it was at first</span></button></section></div>`);
  const box = body.querySelector('.mood');
  const show = () => {
    for (const r of box.querySelectorAll('[data-k]'))
      for (const b of r.children) {
        const on = b.dataset.v === lib.choice[r.dataset.k];
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('usual' in b.dataset) lib.setMood({ ...USUAL });
    else lib.setMood({ ...lib.choice, [b.parentNode.dataset.k]: b.dataset.v });
    show();
  });
  box.addEventListener('keydown', (e) => {
    const b = e.target.closest('[role="radio"]');
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!b || !d) return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...b.parentNode.children];
    const next = all[(all.indexOf(b) + d + all.length) % all.length];
    next.click();
    next.focus();
  });
  show();
  for (const r of box.querySelectorAll('[data-k]')) {
    const on = r.querySelector('[aria-checked="true"]');
    if (on && r.scrollWidth > r.clientWidth) r.scrollLeft = on.offsetLeft - r.offsetLeft - (r.clientWidth - on.offsetWidth) / 2;
  }
}
