// Who gives which buff, protection or debuff: the kinds, the data (loaded when a page first needs it) and its wording. No DOM.
import { ELEMENTS } from './store.js';

const WEAPONS = ['Dagger', 'Sword', 'Great sword', 'Katana', 'Staff', 'Rod', 'Bow', 'Axe', 'Hammer', 'Spear', 'Instrument', 'Whip',
  'Throwing weapon', 'Gun', 'Mace', 'Fist'];
const STATS = ['ATK', 'DEF', 'MAG', 'SPR'];
export const RACES = ['Beast', 'Avian', 'Aquatic', 'Demon', 'Human', 'Machina', 'Dragon', 'Fairy', 'Insect', 'Stone', 'Plant', 'Reaper'];
const NAMES = { element: ELEMENTS, stat: STATS, weapon: WEAPONS, race: RACES };

/** key: its text, what it is, `by`: what its values are split by, `foe`: it is put on enemies, `damage`: it can be for only physical or only
 *  magic damage. The order is that of effects.webp. */
export const KINDS = {
  stat: { role: 'Buffs', text: 'Stat buff', by: 'stat', about: 'Raises ATK, DEF, MAG or SPR by a percentage of the base stat. The highest value per stat counts.' },
  amp: { role: 'Buffs', text: 'Element amplify', by: 'element', about: 'Raises the damage of attacks with that element. It covers physical and magic attacks and limit bursts, unless a line says otherwise.' },
  field: { role: 'Buffs', text: 'Element field', by: 'element', about: 'A field on your side that raises the damage of an element for the whole party. It adds to element amplify. A new field of any kind replaces the old one.' },
  lbdmg: { role: 'Buffs', text: 'LB damage', about: 'Raises limit burst damage by a percentage.' },
  lbmod: { role: 'Buffs', text: 'LB modifier', unit: '+', about: 'Adds to the modifier of a limit burst. Unlike the other kinds, several of these add up. Most units only boost themselves.' },
  imbue: { role: 'Buffs', text: 'Element imbue', by: 'element', unit: 'yes', about: 'Gives physical attacks an element, so that element amplify works for a weapon and limit burst without one.' },
  killer: { role: 'Buffs', text: 'Killer', by: 'race', damage: true, about: 'Raises the damage against enemies of a race. The highest value per race counts, on top of the passive killers of a unit and its gear. If an enemy has two races, each killer counts half.' },
  statfield: { role: 'Buffs', text: 'Stat field', by: 'stat', about: 'A field on your side that raises ATK, DEF, MAG or SPR. It adds to a stat buff. A new field of any kind replaces the old one.' },
  lbfield: { role: 'Buffs', text: 'LB damage field', about: 'A field on your side that raises limit burst damage. It adds to the LB damage buff. A new field of any kind replaces the old one.' },
  overdrive: { role: 'Buffs', text: 'Overdrive', about: 'Boosts every unit of an element or category for a short time, on top of the other kinds. Values are for EX1.' },
  general: { role: 'Protection', text: 'General mitigation', about: 'Lowers physical and magic damage taken. It works together with physical and magic mitigation.' },
  physical: { role: 'Protection', text: 'Physical mitigation', about: 'Lowers physical damage taken. It works together with general mitigation.' },
  magical: { role: 'Protection', text: 'Magic mitigation', about: 'Lowers magic damage taken. It works together with general mitigation.' },
  barrier: { role: 'Protection', text: 'Shield', unit: 'HP', about: 'An HP barrier that takes damage before HP does.' },
  mirage: { role: 'Protection', text: 'Mirage', unit: 'hits', about: 'Evades that many attacks completely. It only works against some physical attacks.' },
  break: { role: 'Breaks', text: 'Stat break', by: 'stat', foe: true, about: 'Lowers a stat of enemies: ATK and MAG breaks protect you, DEF and SPR breaks raise your damage.' },
  imperil: { role: 'Breaks', text: 'Element imperil', by: 'element', foe: true, about: 'Lowers the resistance of enemies to an element.' },
  ifield: { role: 'Breaks', text: 'Imperil field', by: 'element', foe: true, about: 'A field on the side of the enemies that lowers their resistance to an element. It adds to element imperil. A new field replaces the old one.' },
  weapon: { role: 'Breaks', text: 'Weapon imperil', by: 'weapon', foe: true, about: 'Raises the damage enemies take from attacks with that type of weapon.' },
};
/** What the kinds are grouped by. It says nothing about the units: healers mitigate and attackers break, too. */
export const ROLES = ['Buffs', 'Protection', 'Breaks'];
export const namesOf = kind => NAMES[KINDS[kind].by] ?? [];

/** Which targets a choice lets through. The first one is the default. */
const TARGETS = {
  ally: { '': ['All allies', 'at'], one: ['One ally', 'oxr'], self: ['Itself', 's'], any: ['Any', 'atoxrs'] },
  foe: { '': ['Any', 'aor'], all: ['All enemies', 'a'], one: ['One enemy', 'or'] },
};
export const targets = kind => TARGETS[KINDS[kind].foe ? 'foe' : 'ally'];

/** What a kind with `damage` can be narrowed down to. */
export const DAMAGE = { '': 'All damage', physical: 'Physical', magic: 'Magic' };
const forDamage = (x, damage) => !damage || x.notes.includes(`${damage} damage`) || !x.notes.some(isDamage);
const isDamage = note => note === 'physical damage' || note === 'magic damage';

export const MOST = 4; // other effects at once
let raw, loading;
const decoded = new Map();

export const loadSupport = () => loading ??= fetchSupport().catch(error => {
  loading = undefined; // the next page tries again
  throw error;
});

async function fetchSupport() {
  const response = await fetch('support.json');
  if (!response.ok) throw new Error(`support.json: ${response.status}`);
  raw = await response.json();
}

/** Everything a unit gives, best first in each kind. */
export function supportOf(unit) {
  if (!decoded.has(unit.id)) {
    const [shift, entries] = raw.units[unit.id] ?? [null, []];
    decoded.set(unit.id, entries.map(([k, who, values, turns, up, [cd, uses, first, delay], src, name, forms, needs = [], notes = [], top = 0]) => {
      const kind = raw.kinds[k], size = namesOf(kind).length || 1;
      return {
        kind, who, turns, up, cd, uses, first, delay, forms, top, shift, src: raw.texts[src], name: raw.texts[name],
        values: values.length === size ? values : Array.from({ length: size }, (_, i) => values[0] >> i & 1 ? values[1] : 0),
        needs: needs.map(i => raw.texts[i]), notes: notes.map(i => raw.texts[i]),
      };
    }));
  }
  return decoded.get(unit.id);
}

/** The value for one element, stat, weapon or race (-1: its highest one). */
export const valueOf = (effect, i = -1) => i < 0 ? Math.max(...effect.values) : effect.values[i];

/** Highest value first, or with `steady` first what can always be up, then what has gaps. Equal ones: uptime, number of targets, turns. */
const order = (i, steady) => (a, b) => steady && b.up - a.up || valueOf(b, i) - valueOf(a, i) || b.up - a.up
  || REACH.indexOf(a.who) - REACH.indexOf(b.who) || b.turns - a.turns;
const REACH = 'atoxrs'; // from all to only itself

/** What of a unit fits, best first: { kind, i, to: letters of allowed targets, always: only what can be kept up, damage: a key of DAMAGE } */
export const matching = (unit, { kind, i, to, always, damage }, steady) => supportOf(unit)
  .filter(x => x.kind === kind && to.includes(x.who) && valueOf(x, i) > 0 && (!always || x.up === 2) && forDamage(x, damage)).sort(order(i, steady));

/** [{ unit, effects, also }] of every unit that has it, ranked by its best effect, `steady` as in `order`.
 *  `others`: more choices the unit has to meet; `also` holds its best effect for each of them. */
export const ranking = (units, choice, steady, others = []) => units
  .map(unit => ({ unit, effects: matching(unit, choice, steady), also: others.map(other => matching(unit, other, steady)[0]) }))
  .filter(x => x.effects.length && x.also.every(Boolean))
  .sort((a, b) => order(choice.i, steady)(a.effects[0], b.effects[0]));

/** The other effects a unit has to have, from the address: "amp:light:one,killer:demon::magic" is [{ kind, part, to, damage }, ...]. */
export const readOthers = (text = '') => text.split(',').map(entry => entry.split(':'))
  .filter(([kind]) => Object.hasOwn(KINDS, kind) && kind !== 'overdrive').slice(0, MOST)
  .map(([kind, part = '', to = '', damage = '']) => ({
    kind, part: partOf(kind, part) < 0 ? '' : part, to: Object.hasOwn(targets(kind), to) ? to : '', damage: damageOf(kind, damage),
  }));

export const writeOthers = others => others.map(({ kind, part, to, damage }) => [kind, part, to, damage].join(':').replace(/:+$/, '')).join();

/** Number of an element, stat, weapon or race by its name in the address, -1 for any. */
export const partOf = (kind, part) => namesOf(kind).findIndex(name => name.toLowerCase() === part);

/** The kind of damage in the address, '' for all. */
export const damageOf = (kind, damage) => KINDS[kind].damage && Object.hasOwn(DAMAGE, damage ?? '') ? damage ?? '' : '';

// ---------- wording ----------

const count = n => n.toLocaleString('en');

/** "300%", "+120", "3 hits", "10,000 HP"; an imbue has no number. */
export function amount(kind, value) {
  const { unit } = KINDS[kind];
  return unit === '+' ? `+${count(value)}` : unit === 'hits' ? `${value} ${value === 1 ? 'hit' : 'hits'}` : unit === 'HP' ? `${count(value)} HP`
    : unit === 'yes' ? 'Yes' : `${count(value)}%`;
}

/** [90, 80, 80, 80] with four names reads "ATK 90%; DEF, MAG, SPR 80%"; a long rest is only "all others". `bare` leaves out a single number. */
export function spread(kind, values, bare = false) {
  const names = namesOf(kind), what = { element: 'elements', stat: 'stats', weapon: 'weapons', race: 'races' }[KINDS[kind].by];
  const steps = [...new Set(values)].filter(Boolean).sort((a, b) => b - a);
  return steps.map((value, n) => {
    const group = names.filter((_, i) => values[i] === value), rest = n > 0 && n === steps.length - 1 && !values.includes(0);
    const who = group.length === names.length ? `All ${what}` : rest && group.length > 3 ? 'all others' : group.join(', ');
    return KINDS[kind].unit === 'yes' || bare && steps.length === 1 ? who : `${who} ${value}%`;
  }).join('; ');
}

export const targetText = ({ kind, who }) => KINDS[kind].foe ? { a: 'all enemies', o: 'one enemy', r: 'a random enemy' }[who]
  : { a: 'all allies', t: 'all other allies', o: 'one ally', x: 'one other ally', r: 'a random ally', s: 'itself' }[who];

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** How long it lasts and how often it can be used: "4 turns, can always be up", "up 5 of 6 turns", "2 turns, once per battle". */
export function uptimeText({ src, turns, up, cd, uses, forms, shift, delay }) {
  if (!turns) return cd > 1 ? `this turn only, every ${cd} turns` : 'this turn only'; // some old breaks end with the turn they are used in
  const lasts = turns >= 99 ? 'until KO' : plural(turns, 'turn');
  if (src.startsWith('start') && delay) return turns >= 99 ? `from turn ${delay + 1} on` : turns === 1 ? `turn ${delay + 1} only` : `turns ${delay + 1} to ${delay + turns}`;
  if (src.startsWith('start')) return turns >= 99 ? 'the whole battle' : turns === 1 ? 'first turn' : `first ${turns} turns`;
  if (uses) return `${lasts}, ${uses === 1 ? 'once per battle' : `${uses} times per battle`}`;
  if (src.startsWith('hit')) return `${lasts}, only when hit`;
  if (src.startsWith('turn ')) return `${lasts}, by chance`;
  if (src === 'evoke') return `${lasts}, after evoking an esper`;
  if (src === 'mania') return `${lasts}, only in Mania Mode`;
  if (up === 2) return `${lasts}, can always be up`;
  return cd <= turns && forms === 2 && shift ? `${lasts}, only while shifted` : `up ${turns} of ${cd} turns`;
}

const SOURCES = {
  ability: 'Ability', burst: 'Limit burst', super: 'Super limit burst', start: 'Start of battle', 'start+': 'Start of battle and after a Brave Shift',
  turn: 'Start of every turn', attack: 'Normal attack', evoke: 'Evocation', mania: 'Mania Mode ability',
};

export function sourceText({ src, name }) {
  const [, hit, turn, chance] = src.match(/^(?:hit by (\w+)|(turn)) (\d+)%$/) ?? [];
  return `${hit ? `When hit by a ${hit} attack` : SOURCES[turn ?? src]}${chance ? ` (${chance}% chance)` : ''}: ${name}`;
}

/** Notes that limit what an effect is good for, each with an explanation. */
const limits = ({ kind, notes }) => notes.map(n => n === 'added' ? [`adds to other ${KINDS[kind].foe ? 'imperils' : 'buffs'}`, 'It counts on top of the highest one of its kind']
  : n === 'singing' ? ['cannot act meanwhile', 'The unit sings: it does nothing else and does not evade']
  : n === 'allies too' ? ['hits your allies too', 'It lowers the same of your own party']
  : n === 'enemies too' ? ['on enemies too', 'The enemies get it as well']
  : n === '*' ? ['cannot be dispelled', 'Enemies cannot remove it']
  : n === 'attacks' ? ['not for magic spells', 'Only for limit bursts and abilities']
  : n === 'magic' ? ['not for abilities', 'Only for limit bursts and magic spells'] : [`only ${n}`, 'It works for nothing else']);

/** The limits in one text, for places without room for chips. */
const limitText = effect => limits({ ...effect, notes: effect.notes.filter(n => n !== '*') }).map(([text]) => text).join(', ');

/** Short notes: what it needs, in which form, when it starts and other odd things. */
export function chips(effect) {
  const { forms, shift, first, delay, needs, notes, top, kind, src, cd } = effect;
  const shifted = forms === 2 && shift?.[0] === 'shift', [, ready, lasts, wait] = shift ?? [];
  return [
    shifted && ['Brave Shift form', `${ready ? `Ready after ${plural(ready, 'turn')}, lasts` : 'Lasts'} ${plural(lasts, 'turn')}${wait ? `, then ${plural(wait, 'turn')} of cooldown` : ''}`],
    forms === 1 && shift?.[0] === 'shift' && ['Base form', 'Not in its Brave Shift form'],
    src === 'super' && [`from turn ${first + 1}, every ${cd} turns`, 'A super limit burst charges for some turns'],
    src !== 'super' && first < 0 && ['not on turn 1', 'It has to charge first'],
    src !== 'super' && first > 0 && [`from turn ${first + 1}`, 'It has to charge first'],
    delay > 0 && [`starts ${plural(delay, 'turn')} later`, 'It does not start at once'],
    top > 0 && [`up to ${amount(kind, top)} with morale`, 'Grows with the morale of the party'],
    KINDS[kind].damage && !notes.some(isDamage) && ['physical and magic', 'It raises both kinds of damage'],
    ...limits(effect),
    ...needs.map(n => n === 'upgraded' ? ['upgraded ability', 'Its ability needs the upgrade'] : /^EX\d/.test(n) ? [n, `The unit needs ${n}`]
      : n === 'refills in battle' ? [n, 'You can get its uses back during the battle']
      : n === 'EX bonus' ? [n, 'Comes with the EX bonus of the unit'] : n === 'own trust gear' ? [n, 'Needs its Trust Master or Super Trust Master reward'] : [n, 'It needs this']),
  ].filter(Boolean);
}

// ---------- what a party covers ----------

/** For each stat, element, weapon or race of a kind (or just for the chosen element) the member with the best effect: { unit, x: effect, i }. */
const bests = (kind, members, parts, always, damage) => parts.map(i => {
  const choice = { kind, i, to: targets(kind)[''][1], always, damage };
  return members.flatMap(unit => matching(unit, choice).slice(0, 1).map(x => ({ unit, x, i }))).sort((a, b) => order(i)(a.x, b.x))[0];
});

const partsOf = (kind, element) => {
  const { by } = KINDS[kind];
  return by === 'element' && element >= 0 ? [element] : by ? namesOf(kind).map((_, i) => i) : [-1];
};

/** What to know before counting on an effect: a break may hit only one enemy, a buff may leave out the unit that gives it. */
const caveat = x => [KINDS[x.kind].foe && x.who !== 'a' && `only ${targetText(x)}`, x.who === 't' && 'not for itself',
  limitText(KINDS[x.kind].damage ? { ...x, notes: x.notes.filter(n => !isDamage(n)) } : x)].filter(Boolean).join(', '); // coverage() tells the damage

/** Each side has room for one field, whatever it raises. */
function oneField(kind, members, element) {
  if (!kind.endsWith('field')) return false;
  const kinds = Object.keys(KINDS).filter(k => k.endsWith('field') && !KINDS[k].foe === !KINDS[kind].foe);
  return new Set(kinds.flatMap(k => bests(k, members, partsOf(k, element))).filter(Boolean).map(b => `${b.unit.id} ${b.x.name}`)).size > 1;
}

/** The best the members have of a kind for the whole team, in words: { value, notes: [[class, text], ...] }; no value: nobody has it.
 *  Stats, elements, weapons and races can come from different members, so each one counts by itself; so do physical and magic damage. */
export function coverage(kind, members, element = -1) {
  if (!KINDS[kind].damage) return coverageFor(kind, members, element);
  const [physical, magic] = ['physical', 'magic'].map(damage => coverageFor(kind, members, element, damage));
  if (JSON.stringify(physical) === JSON.stringify(magic)) return physical;
  return {
    value: amount(kind, Math.max(physical.top, magic.top)),
    notes: [['Physical', physical], ['Magic', magic]].flatMap(([name, { top, notes: [[, first], ...rest] }]) => top
      ? [[null, `${name}: ${first}`], ...rest] : [['missing', `Nobody for ${name.toLowerCase()} damage`]]),
  };
}

function coverageFor(kind, members, element, damage) {
  const parts = partsOf(kind, element), split = parts.length > 1;
  const best = bests(kind, members, parts, false, damage), steady = bests(kind, members, parts, true, damage);
  if (!best.some(Boolean)) return { top: 0, notes: [[null, 'Nobody yet']] };
  const top = list => Math.max(...list.map(b => b ? valueOf(b.x, b.i) : 0));
  const values = list => split ? spread(kind, list.map(b => b ? valueOf(b.x, b.i) : 0)) : amount(kind, top(list));
  const all = (list, text) => [...new Set(list.filter(Boolean).map(text))], who = list => all(list, b => b.unit.n).join(', ');
  const caveats = list => { // one that not all of them share says what it is about
    const texts = all(list, b => caveat(b.x)), about = text => list.filter(b => b && caveat(b.x) === text).map(b => namesOf(kind)[b.i]).join(', ');
    return texts.length === 1 ? texts[0] : texts.filter(Boolean).map(text => `${about(text)}: ${text}`).join('; ');
  };
  const line = (...texts) => texts.filter(Boolean).join(', ');
  const uptimes = all(best, b => uptimeText(b.x)), uptime = uptimes.length === 1 && uptimes[0], missing = parts.filter((_, n) => !best[n]);
  const kept = steady.some(Boolean) && values(steady), news = tell => (!split || tell(steady) !== tell(best)) && tell(steady); // not what is told above
  const always = kept === values(best) && who(steady) === who(best) ? !uptime && 'All can always be up'
    : kept ? `Always up: ${line(kept, news(who))}${news(caveats) ? ` (${news(caveats)})` : ''}` : !uptime && 'Not always up';
  return {
    top: top(best), value: amount(kind, top(best)),
    notes: [
      ...split ? [[null, line(values(best), uptime)], ['by', who(best)], ['by', caveats(best)]] : [[null, line(who(best), uptime, caveats(best))]],
      ['by', oneField(kind, members, element) && 'One field at a time: a new one replaces the old one'],
      [kept && 'steady', always],
      ['missing', KINDS[kind].by === 'stat' && missing.length > 0 && `Nobody for ${missing.map(i => namesOf(kind)[i]).join(', ')}`],
    ].filter(([, text]) => text),
  };
}
