// Damage calculator: up to six attacks side by side against one enemy.
// The address keeps only what differs from the ranking: "u=810000427!lb=900~custom!name=Rain".
import { TYPES, calculatorInputs, capped, damage, short, strongest } from '../calc.js';
import { data, dealers, elementFor, elementIndex, set, setup, state, unitLink } from '../store.js';
import { h, icon, title, unitInput } from '../ui.js';

const MAX = 6;
const ENEMY = { def: 3300000, spr: 3300000 };
const BLANK = {
  type: 'physical', level: 120, atk: 10000, mag: 10000, mod: 1000, vmin: 1, vmax: 1, amplify: 0, field: 0, imperil: 0, lb: 0,
  killer: 0, jump: 0, evoMag: 0, evoDamage: 0, chain: 1, overdrive: 0, bonus: 0,
};
const EXTRA = { resist: 0, single: 0, name: '' };

// key: [label, attack types that use it (all when missing)]
const INPUTS = {
  atk: ['ATK or DEF, buffed', ['physical', 'hybrid', 'fixedAtk', 'fixedHybrid']],
  mag: ['MAG or SPR, buffed', ['magical', 'hybrid', 'evoke', 'fixedMag', 'fixedHybrid']],
  level: ['Unit level'],
  mod: ['Total modifier'],
  vmin: ['Variance, lowest'],
  vmax: ['Variance, highest'],
  chain: ['Chain modifier'],
  lb: ['Limit burst %'],
  jump: ['Jump %', ['physical', 'hybrid']],
  killer: ['Killer %', ['physical', 'magical', 'hybrid']],
  evoMag: ['Evoke magic %', ['evoke']],
  evoDamage: ['Evoke damage %', ['evoke']],
  amplify: ['Elemental amplify %'],
  field: ['Element field %', ['physical', 'magical', 'hybrid']],
  imperil: ['Weapon imperil %'],
  overdrive: ['General amplify %'],
  bonus: ['DV party bonus %'],
  resist: ['Enemy resistance %'],
};

let remembered = '', enemyBefore = {}; // units and enemy stay when you leave the page and come back through the menu

const unitOf = id => data.dealers.find(u => u.id === id);

function defaults(id) {
  const unit = unitOf(id);
  return { ...BLANK, ...EXTRA, ...(unit ? { ...calculatorInputs(unit, setup(), elementFor(unit)), name: unit.n } : { name: 'Custom unit' }) };
}

/** "810000427!lb=900" -> { id, values } */
export function parse(text) {
  const [id, ...changes] = text.split('!');
  if (id !== 'custom' && !unitOf(id)) return null;
  const values = defaults(id);
  let hasField = false, hasAmplify = false;
  for (const change of changes) {
    const [key, value] = change.split('=');
    if (key === 'name') values.name = value;
    else if (key === 'type') values.type = Object.hasOwn(TYPES, value) ? value : values.type;
    else if (Object.hasOwn(values, key) && Number.isFinite(+value)) {
      values[key] = +value;
      if (key === 'amplify') hasAmplify = true;
      if (key === 'field') hasField = true;
    }
  }
  // Old links edited a combined amplify. New links include the field with every edited amplify.
  if (hasAmplify && !hasField) values.field = 0;
  return { id, values };
}

export function write({ id, values }) {
  const base = defaults(id);
  const changes = Object.keys(values).filter(k => values[k] !== base[k] || (k === 'field' && values.amplify !== base.amplify));
  return [id, ...changes.map(k => `${k}=${String(values[k]).replace(/[!~=]/g, ' ')}`)].join('!');
}

export default function calculator() {
  const cards = h('div', { class: 'attacks' });
  const total = h('p', { class: 'total', 'aria-live': 'polite' });
  const chart = h('ul', { class: 'bars' });
  const { input: add, list: names } = unitInput('dealers', data.dealers, unit => append(unit.id), 'No single damage dealer fits this name. Pick one from the list.');
  const full = h('p', { class: 'note', role: 'status' }, `${MAX} attacks are the most. Remove one to add another.`);
  const custom = h('button', { type: 'button', class: 'button', onclick: () => append('custom') }, 'Add an empty unit');
  const enemy = Object.entries({ def: 'Enemy DEF', spr: 'Enemy SPR' }).map(([k, label]) => {
    const input = h('input', { type: 'number', min: 1, inputmode: 'numeric', oninput: () => set({ [k]: Math.max(1, input.valueAsNumber || 1) }) });
    return { k, input, label: h('label', null, label, input) };
  });
  let units = [], written = null;

  function append(id) {
    if (units.length >= MAX) return;
    save([...units, parse(id)]);
    if (units.length === MAX) cards.lastChild.querySelector('.remove').focus(); // both ways to add are off now
  }

  function save(next) {
    units = next;
    remembered = next.map(write).join('~') || 'none';
    set({ ...(state.u ? null : enemyBefore), u: remembered, add: '' });
  }

  function update() {
    if (state.add || !state.u) {
      const kept = (state.u || remembered).split('~').map(parse).filter(Boolean);
      const added = parse(state.add ?? '');
      const values = setup(), e = elementIndex();
      const first = () => dealers().map(u => [strongest(u, values, e).value, u.id]).sort((a, b) => b[0] - a[0]).slice(0, 2).map(x => parse(x[1]));
      save(added && kept.length < MAX ? [...kept, added] : remembered ? kept : added ? [added] : first());
      return;
    }
    if (state.u !== remembered || written === null) {
      units = state.u.split('~').map(parse).filter(Boolean).slice(0, MAX);
      remembered = state.u;
    }
    enemyBefore = { def: state.def, spr: state.spr };
    const shape = units.map(u => u.id).join('~');
    if (shape !== written) {
      cards.replaceChildren(...units.map((u, i) => card(u, i)));
      written = shape;
    }
    for (const { k, input } of enemy) {
      if (input !== document.activeElement) input.value = state[k] || ENEMY[k];
    }
    add.disabled = custom.disabled = units.length >= MAX;
    full.hidden = units.length < MAX;
    results();
  }

  function results() {
    const target = { def: +state.def || ENEMY.def, spr: +state.spr || ENEMY.spr };
    const hits = units.map(({ values }) => {
      const d = damage({ ...values, ...target });
      return Object.fromEntries(Object.entries(d).map(([k, n]) => [k, capped(n, values.single)]));
    });
    const sum = k => hits.reduce((a, d) => a + d[k], 0);
    total.replaceChildren(...units.length
      ? ['Team total ', h('b', null, short(sum('average'))), ` on average, from ${short(sum('min'))} to ${short(sum('max'))}`]
      : ['Add a unit to calculate its damage.']);
    const top = Math.max(...hits.map(d => d.average));
    chart.replaceChildren(...units.map(({ values }, i) => h('li', null, h('span', null, values.name),
      h('b', null, short(hits[i].average)), h('span', { class: 'meter', style: { '--w': top ? hits[i].average / top : 0 } }))));
    [...cards.children].forEach((el, i) => el.show(units[i].values, hits[i]));
  }

  function card(attack, i) {
    const known = unitOf(attack.id);
    const change = (key, value) => {
      units[i].values[key] = value; // not attack.values: Back and Forward replace the list under the cards
      save(units);
    };
    const average = h('b'), range = h('small');
    const remove = h('button', { type: 'button', class: 'remove', onclick: () => {
      save(units.filter((_, k) => k !== i));
      (cards.children[Math.min(i, units.length - 1)]?.querySelector('.remove') ?? add).focus();
    } }, '×');
    const type = h('select', { onchange: () => change('type', type.value) },
      Object.entries(TYPES).map(([value, label]) => h('option', { value }, label)));
    const single = h('input', { type: 'checkbox', onchange: () => change('single', +single.checked) });
    const inputs = Object.entries(INPUTS).map(([key, [label, types]]) => {
      const input = h('input', { type: 'number', step: 'any', inputmode: key === 'resist' ? null : 'decimal',
        oninput: () => change(key, input.valueAsNumber || 0) });
      return { key, types, input, node: h('label', null, label, input) };
    });
    const name = h('input', { type: 'text', 'aria-label': 'Unit name', maxlength: 40, oninput: () => change('name', name.value) });
    const el = h('section', { class: 'panel attack' },
      h('header', null, known && icon(known), known ? h('h2', null, h('a', { href: unitLink(known) }, known.n)) : name,
        remove),
      h('p', { class: 'result' }, average, range),
      h('div', { class: 'grid' }, h('label', null, 'Damage type', type), inputs.map(x => x.node)),
      h('label', { class: 'check' }, single, 'Single hit, stops at 9,999,999,999'));
    el.show = (values, hit) => {
      average.textContent = short(hit.average);
      range.textContent = `${short(hit.min)} to ${short(hit.max)}`;
      remove.setAttribute('aria-label', `Remove ${values.name}`);
      type.value = values.type;
      single.checked = Boolean(values.single);
      if (name !== document.activeElement) name.value = values.name;
      for (const { key, types, input, node } of inputs) {
        node.hidden = Boolean(types) && !types.includes(values.type);
        if (input !== document.activeElement) input.value = values[key];
      }
    };
    return el;
  }

  const node = h('div', null,
    h('h1', { tabindex: -1 }, 'Damage calculator'),
    h('p', { class: 'intro' }, 'Compare up to six attacks against one enemy. Units bring their own values and your party settings; change any number. If the enemy is imperiled, enter that as a negative resistance.'),
    h('div', { class: 'tools' }, h('label', null, 'Add a unit', add), names, custom, enemy.map(e => e.label)), full,
    h('section', { class: 'panel' }, title('Average damage'), total, chart),
    cards);
  return { node, update };
}

