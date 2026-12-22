// Damage ranking. A row is built once; a changed setting only rewrites numbers and, if needed, the order.
import { own, short, strongest } from '../calc.js';
import { dealers, elementIndex, keyName, roster, search as searchUnits, set, setup, state, unitLink } from '../store.js';
import { elementIcons, filters, h, mainCategories, marks, paged, settings, sprite } from '../ui.js';

// What the list shows and sorts by: [label, number of a result, its text]
const SORTS = {
  '': ['Max Burst', x => x.value, short],
  mod: ['Limit burst modifier', x => own(x.form).mod + own(x.form).boost, n => `× ${n}`],
  base: ['Base stat', x => own(x.form).base, n => `${n}`],
  name: ['Name', x => x.value, short],
};

export default function damage() {
  const bar = filters(), panel = settings();
  const search = h('input', { type: 'search', placeholder: 'Unit name', oninput: () => set({ q: search.value }) });
  const sort = h('select', { onchange: () => set({ sort: sort.value }) },
    Object.entries(SORTS).map(([value, [label]]) => h('option', { value }, label)));
  const list = h('ol', { class: 'ranking' });
  const page = paged(list, 60, draw);
  const summary = h('p', { class: 'note', 'aria-live': 'polite' });
  const clear = h('button', { type: 'button', class: 'button', onclick: () => {
    search.focus(); // the button is about to hide
    search.value = '';
    set({ q: '', e: '', c: '', from: '' });
  } }, 'Clear search and filters');
  const without = h('p', { class: 'note' });
  const rows = new Map();
  let results = new Map(), order = null;

  function draw(unit) {
    if (!rows.has(unit)) {
      const rank = h('span', { class: 'rank' }), value = h('b'), meter = h('span', { class: 'meter' });
      rows.set(unit, { rank, value, meter, el: h('li', null, h('a', { href: unitLink(unit) }, rank, sprite(unit),
        h('span', { class: 'who' }, unit.n, h('small', null, marks(unit).join(', '), h('span', null, mainCategories(unit).map(c => `, ${keyName(c)}`)))),
        elementIcons(unit), meter, value)) });
    }
    paint(unit);
    return rows.get(unit).el;
  }

  function paint(unit) {
    const row = rows.get(unit), { text, rank, share } = results.get(unit);
    row.value.textContent = text;
    row.rank.textContent = rank;
    row.meter.style.setProperty('--w', share);
    row.el.firstChild.href = unitLink(unit);
  }

  function update() {
    bar.update();
    panel.update();
    if (search !== document.activeElement) search.value = state.q ?? '';
    sort.value = SORTS[state.sort] ? state.sort : '';

    const [, metric, write] = SORTS[sort.value], values = setup(), e = elementIndex();
    const sorted = searchUnits(dealers(), state.q ?? '').map(unit => {
      const x = strongest(unit, values, e);
      return { unit, value: x.value, shown: metric(x) };
    }).sort(sort.value === 'name' ? (a, b) => a.unit.n.localeCompare(b.unit.n, 'en') : (a, b) => b.shown - a.shown || b.value - a.value);
    const top = Math.max(...sorted.map(x => x.shown));
    results = new Map(sorted.map(({ unit, shown }, i) => [unit, { text: write(shown), rank: i + 1, share: shown / top }]));

    const next = sorted.map(x => x.unit.id).join();
    if (next !== order) page.show(sorted.map(x => x.unit));
    else for (const unit of rows.keys()) if (results.has(unit)) paint(unit);
    order = next;

    summary.textContent = sorted.length === 1 ? '1 unit' : `${sorted.length} units`;
    without.textContent = `Neo Vision units without a number, because their limit burst deals no damage or a kind the formula does not cover: ${roster().units.filter(u => u.v && !u.d).length}.`;
    clear.hidden = !(state.q || state.e || state.c || state.from);
  }

  const node = h('div', null,
    h('h1', { tabindex: -1 }, 'Damage ranking'),
    h('p', { class: 'intro' }, 'Max Burst is the damage of one limit burst with every boost up, before enemy defence. Use it to compare units, not as the number you will see in battle. Qa stands for quadrillion, T for trillion.'),
    h('div', { class: 'tools' }, h('label', null, 'Search', search), h('label', null, 'Sort by', sort)),
    bar, panel, h('div', { class: 'tools' }, summary, clear), list, page.more,
    without);
  return { node, update };
}
