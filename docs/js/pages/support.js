// Who gives what: every buff, protection and debuff with the units that have it, best first.
import { elementIndex, link, roster, set, state, unitLink } from '../store.js';
import { DAMAGE, KINDS, MOST, ROLES, damageOf, loadSupport, namesOf, partOf, ranking, readOthers, targets, valueOf, writeOthers } from '../support.js';
import { choice, effect, filters, forWhom, fx, h, icon, line, marks, paged, reveal, title } from '../ui.js';

const PARTY = 6;
const partyOf = () => (state.t ?? '').split(',').filter(id => id && id !== 'none');
const kindOf = () => Object.hasOwn(KINDS, state.k ?? '') ? state.k : 'amp';

/** The chosen element, stat, weapon or race of a kind, -1 for any. The element is the one all pages share. */
const chosenPart = kind => KINDS[kind].by === 'element' ? elementIndex() : partOf(kind, state.s);

export default async function supportPage() {
  await loadSupport();
  const kinds = ROLES.map(role => {
    const own = Object.entries(KINDS).filter(([, k]) => k.role === role);
    const node = choice(role, Object.fromEntries(own.map(([key, { text }]) => [key, { text: [fx(key), text] }])),
      kindOf, k => set({ k, s: '', to: '', d: '' }), { keep: true, className: 'chips kinds' });
    return h('section', { class: 'role' }, h('h2', null, role), node);
  });
  const versions = filters(true); // its element and category rows only show where they fit
  const about = h('p', { class: 'intro' });
  const parts = h('div'), target = h('div'), box = h('div');
  const always = h('input', { type: 'checkbox', onchange: () => set({ up: always.checked ? '1' : '' }) });
  const sort = h('select', { onchange: () => set({ sort: sort.value }) },
    [['', 'Highest value'], ['up', 'Always up first']].map(([value, text]) => h('option', { value }, text)));
  const others = otherEffects();
  const options = h('div', { class: 'tools' }, target, h('label', { class: 'check' }, always, 'Can always be up'), h('label', null, 'Sort by', sort));
  const summary = h('p', { class: 'note', 'aria-live': 'polite' });
  const joined = h('p', { class: 'note', 'aria-live': 'polite' }, h('span'), ' ', h('a'));
  let joins = []; // of each row on screen: redraws its button for the party
  let drawnKind, drawn, pickers = [];

  function update() {
    const kind = kindOf(), spec = KINDS[kind], overdrive = kind === 'overdrive';
    if (kind !== drawnKind) {
      pickers = [];
      parts.replaceChildren();
      if (spec.by && spec.by !== 'element') {
        pickers.push(choice(spec.by, Object.fromEntries(namesOf(kind).map(n => [n.toLowerCase(), { text: spec.by === 'race' || spec.by === 'stat' && !spec.foe ? [fx(n), n] : n }])),
          () => state.s ?? '', s => set({ s })));
        parts.append(pickers[0]);
      }
      const to = choice('Target', Object.fromEntries(Object.entries(targets(kind)).map(([key, [text]]) => [key, { text }])),
        () => Object.hasOwn(targets(kind), state.to ?? '') ? state.to ?? '' : '', value => set({ to: value }), { keep: true });
      pickers.push(to);
      if (spec.damage) {
        pickers.push(choice('Damage', Object.fromEntries(Object.entries(DAMAGE).map(([key, text]) => [key, { text }])),
          () => damageOf(kind, state.d), d => set({ d }), { keep: true }));
      }
      target.replaceChildren(...pickers.slice(pickers.indexOf(to)));
      about.textContent = spec.about;
      drawnKind = kind;
    }
    kinds.forEach(section => section.lastChild.update());
    versions.update();
    versions.classList.toggle('short', !overdrive && spec.by !== 'element');
    versions.classList.toggle('plain', !overdrive);
    pickers.forEach(p => p.update());
    options.hidden = others.hidden = overdrive;
    others.update();
    always.checked = state.up === '1';
    sort.value = state.sort === 'up' ? 'up' : '';

    const key = [kind, state.e, state.c, state.from, state.s, state.to, state.d, state.up, state.sort, state.set, state.and].join();
    showParty(overdrive);
    if (key === drawn) return;
    drawn = key;
    reveal(node);
    summary.hidden = overdrive;
    if (overdrive) box.replaceChildren(...overdrives());
    else units(kind);
  }

  /** Units join without leaving the list, so the rows stay and only their buttons change. */
  function showParty(overdrive) {
    const n = partyOf().length, full = n >= PARTY;
    joined.hidden = overdrive || !state.t;
    const texts = full ? ['Your party is full.', 'Make room on the Team page'] : [`Your party has ${n} of ${PARTY} units.`, 'See it on the Team page'];
    texts.forEach((text, i) => {
      if (joined.children[i].textContent !== text) joined.children[i].textContent = text; // screen readers read it out on every write
    });
    joined.children[1].href = link('team', { t: state.t });
    box.style.setProperty('--add', state.t ? '124px' : '0px'); // room for the button, so that rows without it line up
    joins.forEach(update => update());
  }

  function units(kind) {
    joins = [];
    const i = chosenPart(kind), to = lettersOf(kind, state.to), always = state.up === '1', damage = damageOf(kind, state.d);
    const more = readOthers(state.and).map(x => ({ kind: x.kind, i: partOf(x.kind, x.part), to: lettersOf(x.kind, x.to), always, damage: x.damage }));
    const found = ranking(roster().units, { kind, i, to, always, damage }, state.sort === 'up', more);
    const top = Math.max(...found.map(x => valueOf(x.effects[0], i))), list = h('ul', { class: 'givers' });
    const page = paged(list, 40, x => giver(x, i, top, more, joins));
    page.show(found);
    const what = [{ kind, i, damage }, ...more].map(nameOf).join(' + ');
    summary.textContent = found.length ? `${what}: ${found.length} ${found.length === 1 ? 'unit' : 'units'}`
      : `${what}: no unit with these filters. Try another target or version${more.length ? ', ask for fewer effects' : ''}${always ? ', or turn off “Can always be up”' : ''}.`;
    box.replaceChildren(list, page.more);
  }

  const node = h('div', null, h('h1', { tabindex: -1 }, 'Who gives what'),
    h('p', { class: 'intro' }, 'Every unit that has an effect is listed, whatever its role. Only the highest value of a kind counts, and different kinds add up. So get the best source of each.'),
    h('div', { class: 'roles' }, kinds), about, h('div', { class: 'tools' }, versions, parts), options, others, summary, joined, box);
  return { node, update };
}

const lettersOf = (kind, to) => (targets(kind)[to] ?? targets(kind)[''])[1];

/** "Element amplify (Light)", "Killer (Demon, magic)" */
const nameOf = ({ kind, i, damage }) => {
  const parts = [namesOf(kind)[i], damage].filter(Boolean);
  return KINDS[kind].text + (parts.length ? ` (${parts.join(', ')})` : '');
};

/** The icon of the chosen race, else that of the kind. */
const iconOf = ({ kind, i }) => fx(KINDS[kind].by === 'race' && i >= 0 ? namesOf(kind)[i] : kind);

/** More effects that the same unit has to have, each with its own element, stat, weapon or race and target. */
function otherEffects() {
  const rows = h('ul', { class: 'others' });
  const add = h('button', { type: 'button', class: 'button', onclick: () => {
    const now = readOthers(state.and), used = [kindOf(), ...now.map(x => x.kind)];
    const kind = ['general', 'amp', 'stat', 'break', 'imperil', 'field'].find(k => !used.includes(k));
    write([...now, { kind, part: KINDS[kind].by === 'element' ? state.e : '', to: '', damage: '' }]);
    rows.lastChild.querySelector('select').focus();
  } });
  const write = list => set({ and: writeOthers(list) });
  const change = (n, values) => write(readOthers(state.and).map((x, i) => i === n ? { ...x, ...values } : x));
  const select = (label, options, value, onchange) => {
    const node = h('select', { 'aria-label': label, onchange: () => onchange(node.value) }, options);
    node.value = value;
    return node;
  };
  const option = ([value, text]) => h('option', { value }, text);
  const row = ({ kind, part, to, damage }, n) => h('li', null, iconOf({ kind, i: partOf(kind, part) }),
    select('Effect', ROLES.map(role => h('optgroup', { label: role }, Object.entries(KINDS).filter(([key, k]) => k.role === role && key !== 'overdrive')
      .map(([key, k]) => option([key, k.text])))), kind, value => {
      change(n, { kind: value, part: KINDS[value].by === 'element' ? state.e : '', to: '', damage: '' });
      rows.children[n].querySelector('select').focus();
    }),
    KINDS[kind].by && select(`Which ${KINDS[kind].by}`, [['', `Any ${KINDS[kind].by}`], ...namesOf(kind).map(name => [name.toLowerCase(), name])].map(option),
      part, value => {
        change(n, { part: value });
        rows.children[n].firstChild.replaceWith(iconOf({ kind, i: partOf(kind, value) })); // the row stays while it is used
      }),
    select('Target', Object.entries(targets(kind)).map(([key, [text]]) => option([key, text])), to, value => change(n, { to: value })),
    KINDS[kind].damage && select('Damage', Object.entries(DAMAGE).map(option), damage, value => change(n, { damage: value })),
    h('button', { type: 'button', class: 'remove', 'aria-label': `Remove ${KINDS[kind].text}`, onclick: () => {
      write(readOthers(state.and).filter((_, i) => i !== n));
      add.focus();
    } }, '×'));
  let drawn;
  const node = h('div', { class: 'tools' }, rows, add);
  node.update = () => {
    const now = readOthers(state.and), key = writeOthers(now), kinds = now.map(x => x.kind).join();
    add.textContent = now.length ? 'And another effect' : 'Must also have another effect';
    add.hidden = now.length === MOST;
    rows.hidden = !now.length;
    if (key === drawn?.key) return;
    if (kinds !== drawn?.kinds || !rows.contains(document.activeElement)) rows.replaceChildren(...now.map(row)); // else the visitor is using one of them
    drawn = { key, kinds };
  };
  return node;
}

function giver({ unit, effects, also }, i, top, others, joins) {
  const [best, ...rest] = effects, value = valueOf(best, i), name = h('a', { href: unitLink(unit) }, unit.n), join = h('div', { class: 'join' });
  const add = () => {
    set({ t: [...partyOf(), unit.id].join() });
    name.focus(); // the button is gone
  };
  const showJoin = () => {
    const party = partyOf();
    join.replaceChildren(...party.includes(unit.id) ? [h('small', null, 'In your party')] : state.t && party.length < PARTY
      ? [h('button', { type: 'button', class: 'button', 'aria-label': `Add ${unit.n} to your party`, onclick: add }, 'Add to party')] : []);
  };
  joins.push(showJoin);
  showJoin();
  const more = rest.length > 0 && h('details', { ontoggle: event => {
    if (event.target.childElementCount === 1) event.target.append(...rest.map(x => effect(x, i)));
  } }, h('summary', null, `${rest.length} more of this kind from this unit`));
  return h('li', { style: { '--w': value / top } },
    icon(unit),
    h('div', { class: 'who' }, name, h('small', null, marks(unit).join(', '))),
    effect(best, i),
    also.length > 0 && h('div', { class: 'also' }, also.map((x, n) => h('div', null, iconOf(others[n]), h('div', null, h('small', null, nameOf(others[n])), effect(x, others[n].i))))),
    more, join);
}

function overdrives() {
  const e = elementIndex();
  const wanted = roster().overdrives.filter(o => (e < 0 && !state.c) || o.keys[0] === `e${e}` || o.keys[0] === state.c);
  const kinds = [...new Set(wanted.map(o => o.kind))];
  if (!kinds.length) return [h('p', { class: 'note' }, 'No overdrive boosts this choice. Choose another element, category or version.')];
  return [h('div', { class: 'groups' }, kinds.map(kind => {
    const list = h('ul', { class: 'lines' });
    const page = paged(list, 12, o => line(o.unit, forWhom(o.keys), `${o.value}%`));
    page.show(wanted.filter(o => o.kind === kind).sort((a, b) => b.value - a.value));
    return h('section', { class: 'panel' }, title(kind), list, page.more);
  }))];
}
