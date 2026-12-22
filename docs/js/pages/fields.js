// Fields, imperils and overdrives. Values per element are one table: a unit per row, an element per column.
import { ELEMENTS, elementIndex, roster, set, state, unitLink } from '../store.js';
import { amplifyLimit, choice, filters, forWhom, h, icon, line, paged, refreshLinks, reveal, title } from '../ui.js';

const TABS = {
  '': { text: 'Amplify fields', about: 'Ally-side fields that raise elemental damage.', field: 'fa', list: 'amplify' },
  imperil: { text: 'Imperil fields', about: 'Enemy-side fields that lower elemental resistance.', field: 'fi', list: 'imperil' },
  resist: { text: 'Imperil skills', about: 'Skills and limit bursts that lower the elemental resistance of an enemy.', field: 'r', list: 'resist' },
  stats: { text: 'Stat and limit burst fields', about: 'Ally-side fields that raise ATK and MAG or limit burst damage.' },
  overdrives: { text: 'Overdrives', about: 'Overdrives boost every unit of an element or category. Values are for EX1.' },
};

export default function fields() {
  const now = () => TABS[state.tab] ? state.tab : '';
  const tabs = choice('Kind', TABS, now, tab => set({ tab }), { keep: true, className: 'chips segment' });
  const bar = filters();
  const intro = h('p', { class: 'intro' });
  const box = h('div');
  let drawn;

  function update() {
    tabs.update();
    bar.update();
    const tab = TABS[now()], e = elementIndex(), key = `${now()} ${e} ${state.c} ${state.from}`;
    if (key === drawn) {
      refreshLinks(box);
      return;
    }
    drawn = key;
    bar.classList.toggle('short', now() !== 'overdrives'); // the tables have their own element buttons
    reveal(node);
    intro.textContent = tab.about + (tab.field ? ' Press an element to see its best units; gold marks the highest value.' : '');
    const pressed = document.activeElement.dataset.element;
    box.replaceChildren(...tab.field ? matrix(roster()[tab.list], tab.field, e) : [now() === 'stats' ? stats() : overdrives(e)]);
    if (pressed) box.querySelector(`[data-element=${pressed}]`)?.focus();
  }

  const node = h('div', null, h('h1', { tabindex: -1 }, 'Fields and overdrives'), tabs, intro, bar, box);
  return { node, update };
}

const groups = entries => h('div', { class: 'groups' }, entries.map(([name, list]) => {
  const ul = h('ul', { class: 'lines' });
  const page = paged(ul, 12, x => line(x.unit, x.about, `${x.value}%`));
  page.show(list.sort((a, b) => b.value - a.value));
  return h('section', { class: 'panel' }, title(name), ul, page.more);
}));

const stats = () => groups(['ATK and MAG', 'Limit burst damage'].map((name, i) =>
  [name, roster().units.filter(u => u.fs?.[i]).map(unit => ({ unit, value: unit.fs[i] }))]));

function overdrives(e) {
  const wanted = roster().overdrives.filter(o => (e < 0 && !state.c) || o.keys[0] === `e${e}` || o.keys[0] === state.c);
  const kinds = [...new Set(wanted.map(o => o.kind))];
  return kinds.length ? groups(kinds.map(kind =>
    [kind, wanted.filter(o => o.kind === kind).map(o => ({ ...o, about: forWhom(o.keys) }))]))
    : h('p', { class: 'note' }, 'No overdrive boosts this choice.');
}

function matrix(units, field, e) {
  const best = ELEMENTS.map((_, i) => Math.max(...units.map(u => u[field][i])));
  const sum = u => u[field].reduce((a, b) => a + b);
  const rows = units.filter(u => e < 0 || u[field][e])
    .sort((a, b) => (e < 0 ? 0 : b[field][e] - a[field][e]) || sum(b) - sum(a));
  const body = h('tbody');
  const page = paged(body, 40, u => h('tr', null,
    h('th', { scope: 'row' }, icon(u),
      h('span', { class: 'who' }, h('a', { href: unitLink(u), 'data-unit': u.slug }, u.n), field === 'fa' && u.fo && h('small', null, amplifyLimit(u)))),
    u[field].map((v, i) => h('td', { class: v && v === best[i] && 'best', style: v ? { '--a': v / best[i] } : null }, v ? [h('span', { class: 'spoken' }, `${ELEMENTS[i]} `), `${v}%`] : ''))));
  page.show(rows);
  return [h('table', { class: 'matrix' },
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Unit'), ELEMENTS.map((name, i) => h('th', { scope: 'col' }, h('button', {
      type: 'button', class: 'el', title: `Best ${name} units first`, 'aria-label': name, 'aria-pressed': String(i === e),
      'data-element': name.toLowerCase(), style: { '--i': i }, onclick: () => set({ e: i === e ? '' : name.toLowerCase() }),
    }))))), body), page.more];
}
