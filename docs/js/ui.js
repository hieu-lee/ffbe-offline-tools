// Small DOM helpers and the pieces that several pages share.
import { SETUP } from './calc.js';
import { KINDS, RACES, amount, chips, sourceText, spread, targetText, uptimeText, valueOf } from './support.js';
import { CATEGORIES, ELEMENTS, VERSIONS, data, find, keyName, link, set, setup, state, unitLink } from './store.js';

/** h('a', { class: 'x', href: '#', onclick: f, style: { '--w': '50%' } }, 'text', node) */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [name, value] of Object.entries(v)) el.style.setProperty(name, value);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c != null && c !== false));
  return el;
}

export const icon = unit => h('img', { class: 'icon', src: `img/icon/${unit.id}.webp`, width: 56, height: 38, loading: 'lazy', alt: '' });

export const sprite = (unit, alt = '') => h('img', {
  class: 'sprite', src: `img/unit/${unit.id}.webp`, width: unit.z[0], height: unit.z[1], loading: 'lazy', alt,
});

export const elementIcons = unit => unit.e.length > 0 && h('span', {
  class: 'els', role: 'img', 'aria-label': unit.e.map(e => ELEMENTS[e]).join(', '),
}, unit.e.map(e => h('i', { style: { '--i': e } })));

const FX = [...Object.keys(KINDS), 'DEF', 'MAG', 'SPR', ...RACES]; // the icons in effects.webp; ATK shares that of the stat buff
export const fx = name => h('i', { class: 'fx', style: { '--i': Math.max(0, FX.indexOf(name)) } });

/** One effect of a unit: value, how long and how often, where it comes from, what it needs. `i` picks an element, stat, weapon or race. */
export function effect(x, i = -1) {
  const what = [i < 0 && KINDS[x.kind].by && spread(x.kind, x.values, true), targetText(x)].filter(Boolean).join(', ');
  return h('div', { class: 'effect' },
    h('p', { class: 'much' }, h('b', null, amount(x.kind, valueOf(x, i))), ' ', h('span', null, what)),
    h('p', { class: `up up${x.up}` }, h('i'), uptimeText(x)),
    h('p', { class: 'from' }, sourceText(x)),
    h('p', { class: 'needs' }, chips(x).map(([text, title]) => h('span', { title }, text))));
}

export const mainCategories = unit => unit.c.filter(c => CATEGORIES[c]);

/** "NV+", "JP": what a unit is, in short. */
export const marks = unit => [['7★', 'NV', 'NV+'][unit.v], unit.jp && 'JP'].filter(Boolean);

export const title = text => h('h2', { class: 'bar' }, h('span', null, text));

/** Buttons of which one can be on. `on()` tells which; pressing it again turns it off unless `keep`. */
export function choice(label, options, on, pick, { keep = false, className = 'chips' } = {}) {
  const buttons = Object.entries(options).map(([value, { text, title }]) => h('button', {
    type: 'button', class: 'key', title, 'aria-label': title, value,
    onclick: () => {
      if (on() !== value) pick(value);
      else if (!keep) pick('');
    },
  }, text));
  const node = h('div', { class: className, role: 'group', 'aria-label': label }, buttons);
  node.update = () => buttons.forEach(b => b.setAttribute('aria-pressed', on() === b.value));
  node.update();
  return node;
}

/** On phones some rows of buttons scroll sideways: bring the chosen ones into view. */
export function reveal(node) {
  for (const chosen of node.querySelectorAll('.chips [aria-pressed=true]')) chosen.parentNode.scrollLeft = chosen.offsetLeft - 60;
}

/** Version, element and category filters, shared by the team, damage, leader and support pages.
 *  A new choice asks for a new party (`t`), except where `keepParty` says that units are looked up for the present one. */
export function filters(keepParty = false) {
  const pick = change => set(keepParty ? change : { ...change, t: '' });
  const versions = choice('Version', VERSIONS, () => state.from, from => pick({ from }), { keep: true, className: 'versions' });
  const elements = choice('Element', Object.fromEntries(ELEMENTS.map((name, i) => [
    name.toLowerCase(), { title: name, text: h('i', { style: { '--i': i } }) },
  ])), () => state.e, e => pick({ e }), { className: 'elements' });
  const groups = choice('Category', Object.fromEntries(
    Object.entries(CATEGORIES).map(([k, [short, full]]) => [k, { text: short, title: full }]),
  ), () => state.c, c => pick({ c }));
  const others = h('select', { 'aria-label': 'Role, game or other group', onchange: () => pick({ c: others.value }) },
    h('option', { value: '' }, 'Role, game or other group'),
    Object.entries(data.groups).map(([value, name]) => h('option', { value }, name)));
  const node = h('div', { class: 'filters' }, versions, elements, groups, others);
  node.update = () => {
    versions.update();
    elements.update();
    groups.update();
    others.value = data.groups[state.c] ? state.c : '';
  };
  return node;
}

/** Party support, gear and enemy: the same for every unit. */
export function settings() {
  const now = () => {
    const values = setup();
    return Object.values(SETUP).flat().filter(([key, , , standard]) => values[key] !== standard).map(([key]) => `${key}:${values[key]}`).join();
  };
  const inputs = {};
  const changed = h('span', { class: 'changed' }, 'changed');
  const node = h('details', { class: 'panel party' }, h('summary', null, 'Party support, gear and enemy ', changed),
    h('p', { class: 'note' }, "Every unit gets the same support and gear. A unit's own buff, amplify, killer or imperil replaces the party's when it is higher."),
    Object.entries(SETUP).map(([name, fields]) => h('fieldset', null, h('legend', null, name), h('div', { class: 'grid' },
      fields.map(([key, label, unit, standard]) => {
        inputs[key] = h('input', {
          type: 'number', inputmode: 'decimal', min: key === 'defence' ? 1 : 0, step: 'any',
          oninput: () => {
            const value = Math.max(0, inputs[key].valueAsNumber || 0);
            const rest = now().split(',').filter(part => part && !part.startsWith(`${key}:`));
            set({ set: (value === standard ? rest : [...rest, `${key}:${value}`]).join() });
          },
        });
        return h('label', null, label + (unit && ` (${unit})`), inputs[key]);
      })))));
  const reset = h('button', { type: 'button', class: 'button', onclick: () => {
    node.firstChild.focus(); // first, because a focused input keeps what was typed
    set({ set: '' });
  } }, 'Back to the defaults');
  node.append(reset);
  node.update = () => {
    const values = setup();
    for (const [key, input] of Object.entries(inputs)) {
      if (input !== document.activeElement) input.value = values[key];
    }
    reset.disabled = changed.hidden = !now();
  };
  node.update();
  return node;
}

export function fillNames(list, units) {
  if (list.children.length) return;
  list.append(...units.map(u => h('option', { value: u.n, label: u.s?.length ? [u.n, ...u.s].join(', ') : '' }))); // Firefox shows only the label
}

/** An input that finds one of `units` by name and gives it to `pick`. */
export function unitInput(id, units, pick, none) {
  const list = h('datalist', { id });
  const input = h('input', {
    type: 'text', list: id, placeholder: 'Type a unit name', autocomplete: 'off',
    onfocus: () => fillNames(list, units),
    oninput: () => input.setCustomValidity(''),
    onchange: () => {
      if (!input.value.trim()) return;
      const unit = find(units, input.value);
      if (!unit) {
        input.setCustomValidity(none);
        input.reportValidity();
        return;
      }
      input.value = '';
      pick(unit);
    },
  });
  return { input, list };
}

/** A line in a list: icon, name, what it is for, value. */
export const line = (unit, about, value, extra) => h('li', { class: 'line' },
  icon(unit),
  h('span', { class: 'who' }, h('a', { href: unitLink(unit), 'data-unit': unit.slug }, unit.n), about && h('small', null, about)),
  h('b', null, value), extra);

/** Links carry the filters and settings; bring those of lines that stay on the page up to date. */
export const refreshLinks = node => node.querySelectorAll('[data-unit]').forEach(a => { a.href = link(`unit/${a.dataset.unit}`); });

/** ['rebel', 'e2'] reads "Rebellion and Lightning". */
export const forWhom = keys => keys.map(keyName).join(' and ') || 'all units';

/** The same for the result of a ranking in advice.js: "Saviors or Chaos". */
export const forAnyOf = lists => lists.map(forWhom).join(' or ');

/** A few amplify fields raise only physical or only magic damage. */
export const amplifyLimit = unit => unit.fo ? `${unit.fo} damage only` : '';

/** Shows `size` items of a list and a button for more. `draw` turns an item into a node. */
export function paged(list, size, draw) {
  const more = h('button', { type: 'button', class: 'button more', hidden: true });
  let items = [], shown = 0;
  const grow = (step = size) => {
    const from = shown;
    shown = Math.min(items.length, shown + step);
    list.append(...items.slice(from, shown).map(draw));
    more.hidden = shown === items.length;
    more.textContent = `Show ${Math.min(size, items.length - shown)} more of ${items.length}`;
    return list.children[from];
  };
  more.addEventListener('click', () => grow()?.querySelector('a')?.focus());
  return {
    more,
    show(next) {
      const step = next.length === items.length ? Math.max(shown, size) : size; // only the order changed: keep the length
      items = next;
      shown = 0;
      list.replaceChildren();
      grow(step);
    },
  };
}

/** Damage in the game's own damage digits, as a whole number of trillions, millions or units. */
export function drawDigits(node, n) {
  const [size, name, word] = [[1e12, 'T', 'trillion'], [1e6, 'M', 'million']].find(([size]) => n >= size * 1000) ?? [1, '', ''];
  const text = Math.round(n / size).toLocaleString('en');
  node.setAttribute('aria-label', `${text} ${word}`);
  node.replaceChildren(...[...text].map(c =>
    h('i', { class: c === ',' && 'comma', style: { '--i': c === ',' ? 10 : c } })), name);
}
