// One unit: where its number comes from, what would raise it, what it brings and what goes well with it.
import { fieldsFor, leadersFor, overdrivesFor } from '../advice.js';
import { STATS, attacks, burst, deals, effective, factors, gains, own, short, strongest } from '../calc.js';
import { ELEMENTS, VERSIONS, data, elementFor, keyName, link, roster, setup, state } from '../store.js';
import { KINDS, ROLES, loadSupport, spread, supportOf } from '../support.js';
import { amplifyLimit, drawDigits, effect, elementIcons, forAnyOf, forWhom, fx, h, line, mainCategories, marks, refreshLinks, settings, sprite, title } from '../ui.js';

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
    caption.textContent = `Max Burst (${short(value)}) with ${named(form)}, ${formName(form)}${e < 0 ? '' : deals(form, e) ? `, counting its ${ELEMENTS[e]} amplify` : `. ${ELEMENTS[e]} support does not help: it deals ${dealt(form)}`}`;
    left.replaceChildren(explain(form, row, party), ownPanel);
    right.replaceChildren(ways(unit, e), raise(row, party), together);
    refreshLinks(together);
  }

  const gives = h('div', { class: 'gives' });
  const scale = Math.max(1, Math.min(3, Math.floor(370 / unit.z[0]), Math.floor(300 / unit.z[1])));
  const node = h('article', null,
    h('div', { class: 'portrait' },
      h('div', { class: 'stage', style: { '--w': `${unit.z[0] * scale}px` } }, sprite(unit, `${unit.n}, battle sprite`)),
      h('div', null,
        h('h1', { tabindex: -1 }, unit.n),
        unit.s?.length > 0 && h('p', { class: 'note' }, `Also known as ${unit.s.join(', ')}`),
        unit.d ? [number, caption, tags, h('p', { class: 'actions' }, compare, team)]
          : [tags, h('p', null, 'An older 7-star unit. Only Neo Vision units have a damage number.')])),
    panel, h('div', { class: 'columns' }, left, right), gives);
  loadSupport().then(() => gives.append(h('h2', { class: 'bar' }, h('span', null, 'What it does for a team')),
    h('div', { class: 'columns three' }, ROLES.map(role => roleOf(unit, role)))),
    () => gives.append(h('p', { class: 'note' }, 'What it does for a team did not load. Reload the page to try again.')));
  return { node, update };
}

/** The attack in words: "Quadruple Black Magic: Darkga ×4". */
const formName = form => ['base form', 'Brave Shift form', 'super limit burst'][own(form).shift];
const named = form => own(form).twice ? `${form.b}, used twice with two weapons` : form.b;

/** The element of the attack in words. */
const dealt = form => !form.e ? 'the element of the weapon' : `${form.e.map(e => ELEMENTS[e]).join(', ') || 'non-elemental'} damage`;

const whole = n => Math.round(n).toLocaleString('en');

function explain(form, row, party) {
  const u = effective(row, party), f = factors(row, party), mine = own(form), values = setup();
  const stats = [STATS[mine.stat], ...mine.second ? [STATS[mine.second]] : []].map((name, i) => `${name} ${whole(u.stats[i])}`);
  const from = key => u.raised[key] ? ' from the party' : ' of its own';
  const better = (value, support) => value > support ? `${value}% of its own` : `${support}% from the party`;
  const parts = [
    mine.second ? ['Half of each stat, squared', `(${u.stats.map(n => `${whole(n)}²`).join(' + ')}) ÷ 2${u.defence > 1 ? ` ÷ ${whole(u.defence)} enemy defence` : ''}`, short(f.stat)]
      : [`${STATS[mine.stat]}, squared`, `${whole(u.stat)}²${u.defence > 1 ? ` ÷ ${whole(u.defence)} enemy defence` : ''}`, short(f.stat)],
    [mine.skill ? 'Modifier of all casts' : 'Limit burst modifier', mine.boost || mine.mp ? [mine.mod, mine.boost && `${mine.boost} from its own boosts`,
      mine.mp && `${mine.mp} × ${whole(values.mp)} MP`].filter(Boolean).join(' + ') : '', f.base],
    ['Chain modifier', '', f.chain],
    ['Weapon variance', '', f.variance],
    !mine.skill && ['Limit burst damage', `300% passive + ${better(mine.lb, values.lb)} + ${values.lbField}% field`, f.lb],
    row.fixed ? ['Fixed attack', 'No killers or elemental amplification fields', 1]
      : mine.evocation ? ['Evoke magic', '300% passive', f.killer] : ['Killers', `300% passive + ${better(mine.killer, values.killer)}`, f.killer],
    mine.evocation > 0 && ['Evoke damage', `300% passive${mine.evoke ? ` + ${mine.evoke}% of its own` : ''}`, f.evoDamage],
    mine.jump > 0 && ['Jump damage', `${whole(mine.jump)}% of its own, on average over all hits of the skill`, f.jump],
    ['Elemental amplify', row.plain ? 'none, the attack has no element' : `${u.amplify}%${from('amplify')}${u.field ? ` + ${u.field}% field` : ''}`, f.amplify],
    ['Weapon imperil', `${u.imperil}%${from('imperil')}`, f.imperil],
    ['General amplify', '', f.overdrive],
    [`Level ${u.level}`, '', f.level],
    ['Average damage roll', '', f.roll],
  ].filter(Boolean);
  return h('section', { class: 'panel' }, title('Where the number comes from'),
    h('p', null, `${stats.join(', ')}${mine.second ? `. ${STATS[mine.stat]}` : ''}: ${whole(u.geared)} before buffs, plus ${u.unitStat + u.cardStat} base stat × ${whole(u.percent)}%.`),
    h('p', { class: 'note' }, `Those ${whole(u.percent)}% are ${[
      `${u.leader}% leader skill`, `${u.buff}% stat buff${from('buff')}`,
      u.statOverdrive && `${u.statOverdrive}% stat overdrive`, u.focus && `${whole(u.focus)}% from storing ${STATS[mine.stat]}`,
    ].filter(Boolean).join(', ')}.${mine.focus2 ? ` ${STATS[mine.second]} gets ${whole(mine.focus2)}% more from storing it.` : ''}`),
    h('table', { class: 'factors' }, h('tbody', null, parts.map(([name, how, x]) => h('tr', null,
      h('th', { scope: 'row' }, name, how && h('small', null, how)),
      h('td', null, typeof x === 'string' ? x : `× ${+x.toFixed(3)}`)))),
    h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Max Burst'), h('td', null, short(burst(row, party)))))));
}

/** The best other attacks, when it has any. One that both forms have shows up once, a much weaker one not at all. */
function ways(unit, element) {
  const [best, ...others] = attacks(unit, setup(), element).sort((a, b) => b.value - a.value)
    .filter((x, i, all) => all.findIndex(y => y.form.b === x.form.b && short(y.value) === short(x.value)) === i && x.value > all[0].value / 20);
  return h('section', { class: 'panel', hidden: !others.length }, title('Its other attacks'),
    h('p', { class: 'note' }, 'Skills that another attack always beats are left out.'), h('ul', { class: 'bars' }, others.slice(0, 5).map(x => h('li', null,
    h('span', null, `${named(x.form)}${own(x.form).shift === own(best.form).shift ? '' : ` (${formName(x.form)})`}`), h('b', null, short(x.value)),
    h('span', { class: 'meter', style: { '--w': x.value / best.value } })))));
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
  const draw = kind => x => line(x.unit, `${kind}${x.kind ? `, ${x.kind.toLowerCase()},` : ''} for ${forAnyOf(x.anyOf)}${kind === 'Element field' && x.unit.fo ? `, ${amplifyLimit(x.unit)}` : ''}`, `${x.value}%`);
  return h('section', { class: 'panel' }, title('Goes well with'),
    state.from && h('p', { class: 'note' }, `Only ${VERSIONS[state.from].text} units, as chosen in the filters.`), h('ul', { class: 'lines' },
    leadersFor([unit], others(roster().leaders), -1).slice(0, 3).map(draw('Leader')),
    fieldsFor([{ unit, form }], others(roster().amplify), 'fa', -1).slice(0, 3).map(draw('Element field')),
    fieldsFor([{ unit, form }], others(roster().imperil), 'fi', -1).slice(0, 2).map(draw('Imperil field')),
    overdrivesFor([unit], others(roster().overdrives), -1, 1).map(draw('Overdrive'))));
}

/** Everything the unit gives in one role; what only helps itself is folded away. */
function roleOf(unit, role) {
  const kinds = Object.keys(KINDS).filter(k => KINDS[k].role === role);
  const list = effects => kinds.map(kind => [kind, effects.filter(x => x.kind === kind)]).filter(([, own]) => own.length)
    .map(([kind, own]) => [h('h3', null, fx(kind), KINDS[kind].text), own.map(x => effect(x))]);
  const all = supportOf(unit).filter(x => kinds.includes(x.kind)), self = all.filter(x => x.who === 's');
  return h('section', { class: 'panel' }, title(role), list(all.filter(x => x.who !== 's')),
    all.length === self.length && h('p', { class: 'note' }, all.length ? 'Nothing for others.' : 'Nothing.'),
    self.length > 0 && h('details', null, h('summary', null, `${self.length} only for itself`), list(self)));
}

/** Its base values, leader skill and overdrive. */
function brings(unit, form) {
  const mine = form && own(form);
  const items = [
    mine && [`Base ${STATS[mine.stat]}`, `${mine.base} at level ${mine.level}, EX3, all pots`],
    form && ['Deals', dealt(form)],
    ...(unit.l ?? []).map(([keys, value]) => ['Leader', `${value}% for ${forWhom(keys ? keys.split('&') : [])}`]),
    ...(unit.o ?? []).map(([key, kind, value, alone]) => [`Overdrive, ${forWhom([key])}`, `${kind} ${value}%${alone ? ', only for itself' : ''}`]),
    form?.a.some(Boolean) && ['Own amplify', spread('amp', form.a)],
  ].filter(Boolean);
  return h('section', { class: 'panel', hidden: !items.length }, title('Leader, overdrive and stats'),
    h('dl', null, items.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])));
}
