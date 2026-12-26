import { fieldType } from './calc.js';

// Which leaders, overdrives and fields help a given party. A party is a list of units.

/** Keys are "e0".."e7" for elements and category keys for everything else. */
const has = (unit, key) => /^e\d$/.test(key) ? unit.e.includes(+key[1]) : unit.c.includes(key);

const gets = (unit, { keys, only }) => (!only || unit.field === only) && keys.every(key => has(unit, key));

/** In a team for one element (-1: any), support for another element is no help even if a member happens to have it. */
const fits = (element, keys) => element < 0 || keys.every(key => !/^e\d$/.test(key) || key === `e${element}`);

/** One result per supporter: { unit, kind, value, anyOf, n }. n members of the party get at least `value` percent, each
 *  because it has all the keys of one list in `anyOf`. The value that gives the party the most counts; best supporter first. */
function best(party, element, entries) {
  const byUnit = new Map(); // supporter -> its entries that fit the team and help someone
  for (const x of entries) {
    if (!fits(element, x.keys) || !party.some(member => gets(member, x))) continue;
    if (!byUnit.has(x.unit)) byUnit.set(x.unit, []);
    byUnit.get(x.unit).push(x);
  }
  const results = [];
  for (const [unit, helpful] of byUnit) {
    let top;
    for (const { value, kind } of helpful) {
      const enough = helpful.filter(x => x.value >= value);
      const n = party.filter(member => enough.some(x => gets(member, x))).length;
      if (!top || n * value > top.n * top.value) top = { unit, kind, value, n, anyOf: enough.map(x => x.keys) };
    }
    results.push(top);
  }
  return results.sort((a, b) => b.n * b.value - a.n * a.value || b.value - a.value);
}

export const leadersFor = (party, leaders, element) => best(party, element, leaders);

/** The best few of each effect, because a stat overdrive and an amplify overdrive do not compete. */
export const overdrivesFor = (party, overdrives, element, perKind) =>
  [...new Set(overdrives.map(o => o.kind))].flatMap(kind =>
    best(party, element, overdrives.filter(o => o.kind === kind)).slice(0, perKind));

/** Fields act on the element of the attack, whatever the unit's own is, so this party is a list of { unit, form }.
 *  Enemy imperils reach every attack class. Amplify fields may target just physical or magic attacks. */
export function fieldsFor(party, units, field, element) {
  const amplify = field === 'fa';
  const attacks = party.map(({ unit, form }) => ({ e: form.e ?? unit.e, field: fieldType(form) }));
  return best(amplify ? attacks.filter(a => a.field) : attacks, element, units.flatMap(unit =>
    unit[field].map((value, e) => ({ unit, keys: [`e${e}`], value, only: amplify && unit.fo })).filter(x => x.value)));
}
