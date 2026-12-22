// Team builder: the best damage dealers for a filter, and the support that covers the chosen party.
import { fieldsFor, leadersFor, overdrivesFor } from '../advice.js';
import { own, short, strongest } from '../calc.js';
import { dealers, elementIndex, keyName, link, roster, set, setup, state, unitLink } from '../store.js';
import { amplifyLimit, filters, forAnyOf, h, line, refreshLinks, settings, sprite, title } from '../ui.js';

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
    amplify: panel('Amplify field'),
    overdrives: panel('Overdrive'),
    imperil: panel('Enemy imperil field'),
  };
  const more = [[panels.leaders, 'leaders'], [panels.amplify, 'fields'], [panels.overdrives, 'fields', 'overdrives'], [panels.imperil, 'fields', 'imperil']];

  let drawn, filter, kept; // kept: units that were in the party keep their card, so that removing one is no dead end

  function update() {
    bar.update();
    options.update();
    const e = elementIndex(), values = setup();
    const ranked = dealers().map(unit => ({ unit, ...strongest(unit, values, e) })).sort((a, b) => b.value - a.value);
    const picked = state.t ? state.t.split(',') : ranked.slice(0, PARTY - 1).map(x => x.unit.id);
    if (filter !== `${state.e} ${state.c} ${state.from}`) kept = new Set();
    filter = `${state.e} ${state.c} ${state.from}`;
    if (state.t) picked.forEach(id => kept.add(id));
    const shown = ranked.filter((x, i) => i < SHOWN || kept.has(x.unit.id));
    const attackers = ranked.filter(x => picked.includes(x.unit.id)).slice(0, PARTY), members = attackers.map(x => x.unit);

    const what = [e >= 0 && keyName(`e${e}`), state.c && keyName(state.c)].filter(Boolean).join(' ');
    heading.firstChild.textContent = what ? `${what} damage dealers` : 'Damage dealers';
    const full = members.length === PARTY;
    count.textContent = !ranked.length ? 'No unit fits all filters. Choose another element, category or version.'
      : full ? `All ${PARTY} party slots are used. Press a unit in a gold frame to make room for another.`
        : `${members.length} of ${PARTY} party slots used. Press a unit to add or remove it; the support below follows your party.`;
    all.textContent = ranked.length === 1 ? 'See it in the ranking' : `Rank all ${ranked.length} units`;
    all.href = link('damage');
    for (const [panel, path, tab] of more) panel.more.href = link(path, { tab });
    all.hidden = !ranked.length;

    const ids = units => units.map(u => u.id).join(), key = `${state.from} ${e} ${ids(shown.map(x => x.unit))} ${attackers.map(x => x.unit.id + own(x.form).shift)}`;
    if (key === drawn) { // only a setting changed: same units, new numbers
      shown.forEach((x, i) => { cards.children[i].lastChild.textContent = short(x.value); });
      refreshLinks(node);
      return;
    }
    drawn = key;
    cards.replaceChildren(...shown.map(x => card(x, members)));

    const draw = x => line(x.unit, [x.kind, forAnyOf(x.anyOf), x.limit].filter(Boolean).join(', '), `${x.value}%`,
      h('span', { class: 'coverage' }, `${x.n} of ${members.length}`));
    const none = members.length ? 'No unit offers this for the party.' : 'Add a unit to the party to see who supports it.';
    panels.leaders.fill(leadersFor(members, roster().leaders, e).slice(0, 6), draw, none);
    panels.amplify.fill(fieldsFor(attackers, roster().amplify, 'fa', e).slice(0, 6).map(x => ({ ...x, limit: amplifyLimit(x.unit) })), draw, none);
    panels.imperil.fill(fieldsFor(attackers, roster().imperil, 'fi', e).slice(0, 6), draw, none);
    panels.overdrives.fill(overdrivesFor(members, roster().overdrives, e, 2), draw, none);
  }

  function card({ unit, value }, members) {
    const on = members.includes(unit), full = !on && members.length >= PARTY;
    const toggle = () => {
      const ids = on ? members.filter(m => m !== unit) : [...members, unit];
      set({ t: ids.map(m => m.id).join() || 'none' });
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
    heading, h('p', { class: 'note' }, 'The gold number is Max Burst: the damage of one limit burst with every boost up. Qa stands for quadrillion.'),
    count, cards, h('p', { class: 'center' }, all), options,
    h('p', { class: 'note' }, 'The count beside each supporter tells how many party members it works for.'),
    h('div', { class: 'columns' }, Object.values(panels).map(p => p.node)));
  return { node, update };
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
