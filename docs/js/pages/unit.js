// One unit: where its number comes from, what would raise it, what it brings and what goes well with it.
import { fieldsFor, leadersFor, overdrivesFor } from '../advice.js';
import { STATS, burst, deals, effective, factors, gains, own, short, strongest } from '../calc.js';
import { ELEMENTS, VERSIONS, data, elementFor, keyName, link, roster, setup, state } from '../store.js';
import { amplifyLimit, drawDigits, elementIcons, forAnyOf, forWhom, h, line, mainCategories, marks, refreshLinks, settings, sprite, title } from '../ui.js';

export default function unitPage() {
  const slug = state.path.split('/')[1];
  const unit = data.units.find(u => u.slug === slug);
  if (!unit) {
    return { node: h('div', null, h('h1', { tabindex: -1 }, 'Unit not found'),
      h('p', null, 'The link may be old. ', h('a', { href: link('damage') }, 'Look for the unit in the ranking'), '.')) };
  }
  const number = h('p', { class: 'digits', role: 'img' });
  const caption = h('p', { class: 'note' });
  const main = mainCategories(unit);
  const tagLinks = main.map(c => h('a', { class: 'tag' }, keyName(c)));
  const tags = h('p', { class: 'facts' }, elementIcons(unit), tagLinks, h('small', null, [...marks(unit), ...unit.c.filter(c => !main.includes(c)).map(keyName)].join(', ')));
  const compare = h('a', { class: 'button' }, 'Add to calculator');
  const team = h('a', { class: 'button' }, 'Build a team around it');
  const left = h('div'), right = h('div');
  const panel = unit.d && settings();
  let ownPanel, together, drawnForm, drawnFrom;

  function update() {
    tagLinks.forEach((a, i) => { a.href = link('damage', { c: main[i], e: '' }); });
    compare.href = link('calculator', { add: unit.id });
    team.href = link('team', { t: unit.id, e: '', c: '', from: VERSIONS[state.from].has(unit) ? state.from : '' });
    // The same number as in the list the visitor comes from: with a chosen element only its amplify counts.
    const e = elementFor(unit);
    const { form, row, party, value } = unit.d ? strongest(unit, setup(), e) : {};
    if (!ownPanel || form !== drawnForm || state.from !== drawnFrom) { // neither depends on the settings
      ownPanel = brings(unit, form);
      together = form && partners(unit, form);
    }
    drawnForm = form;
    drawnFrom = state.from;
    if (!form) {
      left.replaceChildren(ownPanel);
      return;
    }
    panel.update();
    drawDigits(number, value);
    caption.textContent = `Max Burst (${short(value)}) with ${form.b}, ${own(form).shift ? 'Brave Shift form' : 'base form'}${e < 0 ? '' : deals(form, e) ? `, counting its ${ELEMENTS[e]} amplify` : `. ${ELEMENTS[e]} support does not help: it deals ${dealt(form)}`}`;
    left.replaceChildren(explain(form, row, party), ownPanel);
    right.replaceChildren(raise(row, party), together);
    refreshLinks(together);
  }

  const scale = Math.max(1, Math.min(3, Math.floor(370 / unit.z[0]), Math.floor(300 / unit.z[1])));
  const node = h('article', null,
    h('div', { class: 'portrait' },
      h('div', { class: 'stage', style: { '--w': `${unit.z[0] * scale}px` } }, sprite(unit, `${unit.n}, battle sprite`)),
      h('div', null,
        h('h1', { tabindex: -1 }, unit.n),
        unit.s?.length > 0 && h('p', { class: 'note' }, `Also known as ${unit.s.join(', ')}`),
        unit.d ? [number, caption, tags, h('p', { class: 'actions' }, compare, team)]
          : [tags, h('p', null, unit.v ? 'No damage number: its limit burst deals no damage, or a kind of damage the formula does not cover.'
            : 'Listed for its leader skill.')])),
    panel, h('div', { class: 'columns' }, left, right));
  return { node, update };
}

/** The element of the limit burst in words. */
const dealt = form => !form.e ? 'the element of the weapon' : `${form.e.map(e => ELEMENTS[e]).join(', ') || 'non-elemental'} damage`;

const whole = n => Math.round(n).toLocaleString('en');

function explain(form, row, party) {
  const u = effective(row, party), f = factors(row, party), mine = own(form), values = setup();
  const from = key => u.raised[key] ? ' from the party' : ' of its own';
  const better = (value, support) => value > support ? `${value}% of its own` : `${support}% from the party`;
  const parts = [
    [`${STATS[mine.stat]}, squared`, `${whole(u.stat)}²${u.defence > 1 ? ` ÷ ${whole(u.defence)} enemy defence` : ''}`, short(f.stat)],
    ['Limit burst modifier', mine.boost ? `${mine.mod} + ${mine.boost} from its own boosts` : '', f.base],
    ['Chain modifier', '', f.chain],
    ['Weapon variance', '', f.variance],
    ['Limit burst damage', `300% passive + ${better(mine.lb, values.lb)} + ${values.lbField}% field`, f.lb],
    mine.evocation ? ['Evoke magic', '300% passive', f.killer] : ['Killers', `300% passive + ${better(mine.killer, values.killer)}`, f.killer],
    mine.evocation > 0 && ['Evoke damage', `300% passive${mine.evoke ? ` + ${mine.evoke}% of its own` : ''}`, f.evoDamage],
    ['Elemental amplify', row.plain ? 'none, the limit burst has no element' : `${u.amplify}%${from('amplify')}${u.field ? ` + ${u.field}% field` : ''}`, f.amplify],
    ['Weapon imperil', `${u.imperil}%${from('imperil')}`, f.imperil],
    ['General amplify', '', f.overdrive],
    [`Level ${u.level}`, '', f.level],
    ['Average damage roll', '', f.roll],
  ].filter(Boolean);
  return h('section', { class: 'panel' }, title('Where the number comes from'),
    h('p', null, `${STATS[mine.stat]} ${whole(u.stat)}: ${whole(u.geared)} before buffs, plus ${u.unitStat + u.cardStat} base stat × ${whole(u.percent)}%.`),
    h('p', { class: 'note' }, `Those ${whole(u.percent)}% are ${[
      `${u.leader}% leader skill`, `${u.buff}% stat buff${from('buff')}`,
      u.statOverdrive && `${u.statOverdrive}% stat overdrive`, u.focus && `${u.focus}% from storing ${STATS[mine.stat]}`,
    ].filter(Boolean).join(', ')}.`),
    h('table', { class: 'factors' }, h('tbody', null, parts.map(([name, how, x]) => h('tr', null,
      h('th', { scope: 'row' }, name, how && h('small', null, how)),
      h('td', null, typeof x === 'string' ? x : `× ${+x.toFixed(3)}`)))),
    h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Max Burst'), h('td', null, short(burst(row, party)))))));
}

function raise(row, party) {
  const list = gains(row, party), top = list[0][1];
  return h('section', { class: 'panel' }, title('What would raise it most'),
    h('p', { class: 'note' }, 'Extra damage if this came on top of the settings above.'),
    h('ul', { class: 'bars' }, list.map(([label, gain]) => h('li', null,
      h('span', null, label), h('b', null, `+${gain.toFixed(1)}%`),
      h('span', { class: 'meter', style: { '--w': gain / top } })))));
}

function partners(unit, form) {
  const others = list => list.filter(x => (x.unit ?? x) !== unit);
  const draw = kind => x => line(x.unit, `${kind}${x.kind ? `, ${x.kind.toLowerCase()},` : ''} for ${forAnyOf(x.anyOf)}${kind === 'Amplify field' && x.unit.fo ? `, ${amplifyLimit(x.unit)}` : ''}`, `${x.value}%`);
  return h('section', { class: 'panel' }, title('Goes well with'),
    state.from && h('p', { class: 'note' }, `Only ${VERSIONS[state.from].text} units, as chosen in the filters.`), h('ul', { class: 'lines' },
    leadersFor([unit], others(roster().leaders), -1).slice(0, 3).map(draw('Leader')),
    fieldsFor([{ unit, form }], others(roster().amplify), 'fa', -1).slice(0, 3).map(draw('Amplify field')),
    fieldsFor([{ unit, form }], others(roster().imperil), 'fi', -1).slice(0, 2).map(draw('Enemy imperil field')),
    overdrivesFor([unit], others(roster().overdrives), -1, 1).map(draw('Overdrive'))));
}

const WEAPONS = ['Dagger', 'Sword', 'Great sword', 'Katana', 'Staff', 'Rod', 'Bow', 'Axe', 'Hammer', 'Spear', 'Instrument', 'Whip',
  'Throwing weapon', 'Gun', 'Mace', 'Fist'];

/** [90, 80, 80, 80] with four names reads "ATK 90%; DEF, MAG, SPR 80%"; a long rest is only "all others". */
function grouped(list, names, what) {
  const values = [...new Set(list)].filter(Boolean).sort((a, b) => b - a);
  return values.map((value, i) => {
    const group = names.filter((_, k) => list[k] === value), rest = i > 0 && i === values.length - 1 && !list.includes(0);
    return `${group.length === names.length ? `All ${what}` : rest && group.length > 3 ? 'all others' : group.join(', ')} ${value}%`;
  }).join('; ');
}

const perElement = list => grouped(list, ELEMENTS, 'elements');

/** The unit's own buffs and everything it does for others. */
function brings(unit, form) {
  const mine = form && own(form);
  const items = [
    mine && [`Base ${STATS[mine.stat]}`, `${mine.base} at level ${mine.level}, EX3, all pots`],
    form && ['Deals', dealt(form)],
    ...(unit.l ?? []).map(([keys, value]) => ['Leader', `${value}% for ${forWhom(keys ? keys.split('&') : [])}`]),
    ...(unit.o ?? []).map(([key, kind, value, alone]) => [`Overdrive, ${forWhom([key])}`, `${kind} ${value}%${alone ? ', only for itself' : ''}`]),
    unit.fa && ['Amplify field', [perElement(unit.fa), amplifyLimit(unit)].filter(Boolean).join(', ')],
    unit.fi && ['Enemy imperil field', perElement(unit.fi)],
    unit.fs?.[0] > 0 && ['Stat field', `${unit.fs[0]}%`],
    unit.fs?.[1] > 0 && ['Limit burst field', `${unit.fs[1]}%`],
    form?.a.some(Boolean) && ['Own amplify', perElement(form.a)],
    unit.br && ['Breaks', grouped(unit.br, STATS, 'stats')],
    unit.r && ['Lowers resistance', perElement(unit.r)],
    unit.w && ['Weapon imperil', grouped(unit.w, WEAPONS, 'weapons')],
  ].filter(Boolean);
  return h('section', { class: 'panel' }, title('What it brings'),
    h('dl', null, items.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])));
}
