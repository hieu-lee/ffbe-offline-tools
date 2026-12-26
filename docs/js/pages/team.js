// Team builder: the best damage dealers for a filter, and the support that covers the chosen party.
import { fieldsFor, leadersFor, overdrivesFor } from '../advice.js';
import { short, strongest } from '../calc.js';
import { data, dealers, elementFor, elementIndex, keyName, link, roster, set, setup, state, unitLink } from '../store.js';
import { KINDS, ROLES, coverage, loadSupport } from '../support.js';
import { amplifyLimit, filters, forAnyOf, fx, h, icon, line, refreshLinks, settings, sprite, title, unitInput } from '../ui.js';

const PARTY = 6;
const SHOWN = 12;

export default function team() {
  const bar = filters(), options = settings();
  const cards = h('ol', { class: 'cards' });
  const count = h('p', { class: 'note', 'aria-live': 'polite' });
  const all = h('a', { class: 'button' });
  const heading = h('h2', { class: 'bar' }, h('span'));
  const panels = {
    leaders: panel('Leader'),
    amplify: panel('Element field'),
    overdrives: panel('Overdrive'),
    imperil: panel('Imperil field'),
  };
  const more = [[panels.leaders, 'leaders'], [panels.amplify, 'support', 'field'], [panels.overdrives, 'support', 'overdrive'], [panels.imperil, 'support', 'ifield']];
  const slots = h('ol', { class: 'slots' });
  const { input: add, list: names } = unitInput('everyone', data.units, join, 'No single unit fits this name. Pick one from the list.');
  const covered = h('div', { class: 'columns three' });
  let members = [], ready; // ready: whether the buffs of all units did load, undefined until then

  let drawn, filter, kept; // kept: units that were in the party keep their card, so that removing one is no dead end

  function update() {
    bar.update();
    options.update();
    const e = elementIndex(), values = setup();
    const ranked = dealers().map(unit => ({ unit, ...strongest(unit, values, e) })).sort((a, b) => b.value - a.value);
    // Any unit can be in the party; without a choice it is the best damage dealers.
    members = state.t ? [...new Set(state.t.split(','))].map(id => data.units.find(u => u.id === id)).filter(Boolean).slice(0, PARTY)
      : ranked.slice(0, PARTY - 1).map(x => x.unit);
    if (filter !== `${state.e} ${state.c} ${state.from}`) kept = new Set();
    filter = `${state.e} ${state.c} ${state.from}`;
    if (state.t) members.forEach(u => kept.add(u.id));
    const shown = ranked.filter((x, i) => i < SHOWN || kept.has(x.unit.id));
    const attackers = members.filter(u => u.d).map(unit => ({ unit, ...strongest(unit, values, elementFor(unit)) })), fighters = attackers.map(x => x.unit);

    const what = [e >= 0 && keyName(`e${e}`), state.c && keyName(state.c)].filter(Boolean).join(' ');
    heading.firstChild.textContent = what ? `${what} damage dealers` : 'Damage dealers';
    const full = members.length === PARTY;
    count.textContent = !ranked.length ? 'No unit fits all filters. Choose another element, category or version.'
      : full ? `All ${PARTY} party slots are used. To make room, remove one under “Your party” below.`
        : `${members.length} of ${PARTY} party slots used. Press a unit to add or remove it; the support below follows your party.`;
    all.textContent = ranked.length === 1 ? 'See it in the ranking' : `Rank all ${ranked.length} units`;
    all.href = link('damage');
    for (const [panel, path, tab] of more) panel.more.href = link(path, { k: tab, t: tab && state.t });
    all.hidden = !ranked.length;

    const ids = units => units.map(u => u.id).join(), key = `${state.from} ${e} ${ids(shown.map(x => x.unit))} ${members.map(u => u.id)} ${attackers.map(x => x.unit.d.indexOf(x.form))} ${ready}`;
    if (key === drawn) { // only a setting changed: same units, new numbers
      shown.forEach((x, i) => { cards.children[i].lastChild.textContent = short(x.value); });
      refreshLinks(node);
      covered.querySelectorAll('a').forEach(a => { a.href = coverLink(a.dataset.kind, members); });
      return;
    }
    drawn = key;
    cards.replaceChildren(...shown.map(x => card(x)));
    slots.replaceChildren(...members.map(slot));
    add.disabled = full;
    add.placeholder = full ? 'The party is full' : 'Type a unit name';
    covered.replaceChildren(...ready ? ROLES.map(role => covers(role, members))
      : ready === false ? [h('p', { class: 'note' }, 'The buffs of the units did not load. Reload the page to try again.')] : []);

    const draw = x => line(x.unit, [x.kind, forAnyOf(x.anyOf), x.limit].filter(Boolean).join(', '), `${x.value}%`,
      h('span', { class: 'coverage' }, `${x.n} of ${fighters.length}`));
    const none = fighters.length ? 'No unit offers this for the party.' : 'Add a damage dealer to the party to see who supports it.';
    panels.leaders.fill(leadersFor(fighters, roster().leaders, e).slice(0, 6), draw, none);
    panels.amplify.fill(fieldsFor(attackers, roster().amplify, 'fa', e).slice(0, 6).map(x => ({ ...x, limit: amplifyLimit(x.unit) })), draw, none);
    panels.imperil.fill(fieldsFor(attackers, roster().imperil, 'fi', e).slice(0, 6), draw, none);
    panels.overdrives.fill(overdrivesFor(fighters, roster().overdrives, e, 2), draw, none);
  }

  const party = units => set({ t: units.map(u => u.id).join() || 'none' });

  function join(unit) {
    if (members.includes(unit)) return;
    party([...members, unit]);
    if (add.disabled) slots.lastChild.querySelector('.remove').focus(); // the input cannot keep the focus
  }

  function slot(unit, i) {
    return h('li', null, icon(unit), h('a', { href: unitLink(unit), 'data-unit': unit.slug }, unit.n),
      h('button', { type: 'button', class: 'remove', 'aria-label': `Remove ${unit.n}`, onclick: () => {
        party(members.filter(m => m !== unit));
        (slots.children[Math.min(i, members.length - 1)]?.querySelector('.remove') ?? add).focus();
      } }, '×'));
  }

  function card({ unit, value }) {
    const on = members.includes(unit), full = !on && members.length >= PARTY;
    const toggle = () => {
      party(on ? members.filter(m => m !== unit) : [...members, unit]);
      cards.querySelector(`[data-id="${unit.id}"]`)?.focus();
    };
    return h('li', { class: 'card' },
      h('button', {
        type: 'button', 'data-id': unit.id, 'aria-pressed': String(on), disabled: full, onclick: toggle,
        'aria-label': `${unit.n} in the party`,
      }, sprite(unit)),
      h('a', { href: unitLink(unit), 'data-unit': unit.slug }, unit.n),
      h('b', null, short(value)));
  }

  const node = h('div', null,
    h('section', { class: 'hero' },
      h('h1', { tabindex: -1 }, 'Build your team'),
      h('p', null, 'Pick an element, a category, or both. You get the strongest units for it, and the leaders, fields and overdrives that boost them.'),
      bar),
    heading, h('p', { class: 'note' }, 'The gold number is Max Burst: the damage of the unit’s strongest turn, a limit burst or other skills, with every boost up. Qa stands for quadrillion.'),
    count, cards, h('p', { class: 'center' }, all), options,
    h('section', { class: 'panel' }, title('Your party'), slots, h('div', { class: 'tools' }, h('label', null, 'Add any unit', add), names)),
    h('h2', { class: 'bar' }, h('span', null, 'What your party covers')),
    h('p', { class: 'note' }, 'The best source of each kind for the whole team. Press a line to see who gives more, or who can fill a gap.'),
    covered,
    h('h2', { class: 'bar' }, h('span', null, 'Who boosts this party')),
    h('p', { class: 'note' }, 'The count beside each supporter tells how many damage dealers of the party it works for.'),
    h('div', { class: 'columns' }, Object.values(panels).map(p => p.node)));
  loadSupport().then(() => true, () => false).then(loaded => {
    ready = loaded;
    update();
  });
  return { node, update };
}

const coverLink = (kind, members) => link('support', { k: kind, t: members.map(u => u.id).join() || 'none' });

/** One group of kinds: the best the party has of each kind, and what is missing. */
function covers(role, members) {
  return h('section', { class: 'panel' }, title(role), h('ul', { class: 'covers' }, Object.entries(KINDS)
    .filter(([kind, spec]) => spec.role === role && kind !== 'overdrive').map(([kind, { text }]) => {
      const { value, notes } = coverage(kind, members, elementIndex());
      return h('li', { class: value ? null : 'gap' }, h('a', { href: coverLink(kind, members), 'data-kind': kind }, fx(kind),
        h('span', { class: 'who' }, text, notes.map(([name, note]) => h('small', { class: name }, note))), h('b', null, value ?? 'Find one')));
    })));
}

function panel(name) {
  const list = h('ul', { class: 'lines' });
  const more = h('a', { class: 'button', 'aria-label': `See all: ${name}` }, 'See all');
  return {
    more,
    node: h('section', { class: 'panel' }, title(name), list, more),
    fill(items, draw, none) {
      list.replaceChildren(...items.length ? items.map(draw) : [h('li', { class: 'note' }, none)]);
    },
  };
}
