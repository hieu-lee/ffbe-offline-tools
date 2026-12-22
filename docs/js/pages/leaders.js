// Leader skills by element and category.
import { CATEGORIES, ELEMENTS, elementIndex, keyName, roster, state } from '../store.js';
import { filters, forWhom, h, line, paged, refreshLinks, title } from '../ui.js';

const GROUPS = [...ELEMENTS.keys()].map(i => `e${i}`).concat(Object.keys(CATEGORIES));

export default function leaders() {
  const bar = filters();
  const groups = h('div', { class: 'groups' });
  let drawn;

  function update() {
    bar.update();
    const wanted = [elementIndex() >= 0 && `e${elementIndex()}`, state.c].filter(Boolean), key = [state.from, ...wanted].join();
    if (key === drawn) {
      refreshLinks(groups);
      return;
    }
    drawn = key;
    const names = wanted.length ? wanted : GROUPS;
    groups.replaceChildren(...names.map(group => block(group, wanted.length ? 20 : 6)));
  }

  const node = h('div', null, h('h1', { tabindex: -1 }, 'Leaders'),
    h('p', { class: 'intro' }, 'How much a leader raises ATK or MAG, and for whom. Pick an element or a category to narrow it down.'),
    bar, groups);
  return { node, update };
}

function block(group, size) {
  // A leader without keys boosts every unit, so it belongs in every group.
  const found = roster().leaders.filter(l => !l.keys.length || l.keys.includes(group)).sort((a, b) => b.value - a.value);
  const list = h('ul', { class: 'lines' });
  const page = paged(list, size, l => {
    const also = l.keys.filter(k => k !== group);
    return line(l.unit, l.keys.length ? also.length > 0 && `Only ${forWhom(also)} units` : 'All units', `${l.value}%`);
  });
  page.show(found);
  return h('section', { class: 'panel' }, title(keyName(group)),
    found.length ? list : h('p', { class: 'note' }, 'No leader for this choice.'), page.more);
}
