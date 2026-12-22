// expected.json holds inputs and results the community spreadsheet had computed: they prove the port of its formulas.
// data.json is exactly what visitors get; it comes from the game's tables.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fieldsFor, leadersFor, overdrivesFor } from '../docs/js/advice.js';
import { DEFAULTS, attack, burst, calculatorInputs, capped, damage, gains, HIT_CAP, OWN, own, short, strongest } from '../docs/js/calc.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const data = read('../docs/data.json');
const expected = read('./expected.json');

for (const [tab, count] of [['JP Units', 78], ['GL Calcs', 155]]) {
  test(`Max Burst matches the sheet for all ${count} rows of the tab ${tab}`, () => {
    const { party, rows } = expected.tabs[tab];
    assert.equal(rows.length, count);
    for (const row of rows) {
      const digits = row.burst.replace(/E.*|\./g, '').length; // the export keeps 6 digits: "1.27897E+17"
      const ours = burst(row, party);
      assert.equal(Number(ours.toPrecision(digits)), Number(row.burst), row.name);
    }
  });
}

const unit = name => {
  const found = data.units.filter(u => u.n === name);
  assert.equal(found.length, 1, name);
  return found[0];
};

test('values decoded from the game agree with those the players collected in the sheet', () => {
  // limit burst modifier with the boosts the sheet counts, main base stat
  for (const [name, modifier, base] of [
    ['Journey Seeker Bartz', 2025, 837], ['Brave Dragoon Fang', 1500, 837], ['Indomitable Hero Snow', 1250, 837],
    ['Crimson Knight Rain', 1090, 837], ['Traitor to the Empire Celes', 1090, 837], ['Hero Resurrected Taivas', 1030, 837],
    ['Clive Rosfield', 1100, 837], ['Black-Robed Witch Helena', 930, 837], ['Blade Breaker Esther', 970, 837],
    ['Fundamental Force', 840, 837], ['Dark Fina -Esper of Destruction-', 630, 837], ['Phantom Thief Xon', 610, 601],
  ]) {
    const u = own(strongest(unit(name), DEFAULTS).form);
    assert.deepEqual([name, u.mod + u.boost, u.base], [name, modifier, base]);
  }
  assert.deepEqual(unit('Blitzball Legend Jecht').l[0], ['e7', 1200]);
  assert.deepEqual(unit('Blade Breaker Esther').fa, [30, 30, 70, 30, 30, 30, 30, 30]);
  assert.deepEqual(unit('Ashal').o, [['rebel', 'General amplify', 30, 0]]);
  assert.deepEqual(unit('Dark Roca').l[0], ['e5', 1000]);
});

test('decoded limit bursts: growing ones, boosts for one form only, SPR evocation', () => {
  assert.deepEqual(data.values, OWN); // both sides read the compact lists in the same order
  const forms = name => unit(name).d.map(own).map(f => [f.mod, f.boost]);
  // 260 + 110 on the first use, one more step on the second
  assert.deepEqual(forms('Flaring Aether Rain')[1], [480, 101]);
  // 120 and 100 count for both forms, the morale boost (+1) names only the first one's limit burst
  assert.deepEqual(forms('Unsung Hero Ramza'), [[1150, 221], [1200, 220]]);
  assert.equal(own(unit('High Summoner Braska').d[0]).stat, 3);
  // a passive gives Cid a stronger limit burst than the one in the unit's row
  assert.equal(forms('Cid').some(([mod, boost]) => mod + boost === 50), true);
  // a damage field is set by one unit and helps its whole category
  assert.deepEqual(unit('Ultimate Power Rain').o, [['savior', 'Damage field', 50, 0]]);
});

test('decoded leader for a category the game does not name', () => {
  const [key] = Object.entries(data.groups).find(([, name]) => name === 'Fullmetal Alchemist');
  assert.ok(unit('Scar').l.some(([keys, value]) => keys === key && value === 750));
});

test('decoded breaks and weapon imperils', () => {
  const dancer = unit('Blood Dancer Ellesperis');
  assert.deepEqual(dancer.br, [89, 90, 89, 89]); // ATK DEF MAG SPR, over both forms
  assert.deepEqual(unit('Red-Eyed Sage Sol').br, [85, 89, 85, 89]); // the game writes some breaks as positive numbers
  assert.deepEqual([dancer.w[3], new Set(dancer.w)], [40, new Set([25, 40])]); // katana 40%, every other weapon 25%
});

test('decoded element of the limit burst', () => {
  const hits = name => unit(name).d.map(form => form.e);
  assert.ok(hits('Pure-Hearted Vivi').some(e => String(e) === '7')); // a Fire unit that deals Dark
  assert.ok(unit('Lid').d.some(form => form.e === undefined)); // physical, no element
  assert.ok(unit('Archmage Kefka').d.some(form => form.e.length === 0)); // magic, no element
});

test('every unit once, marked when Global never had it', () => {
  assert.equal(new Set(data.units.map(u => u.n)).size, data.units.length);
  assert.equal(new Set(data.units.map(u => u.id)).size, data.units.length);
  const jp = name => unit(name).jp;
  assert.deepEqual(['Aya Brea', 'Voidmage Roca', 'Richt', 'Crimson Knight Rain'].map(jp), [undefined, undefined, undefined, undefined]);
  assert.deepEqual(['Richt (JP)', 'Rising Star of Hope Roca', 'Asellus', 'Black Flame Hyoh'].map(jp), [1, 1, 1, 1]);
  assert.ok(!data.units.some(u => u.id === '347000107')); // in the tables, but nobody can get it
});

test('Max Burst of a unit is the sheet formula with the same party and gear for everyone', () => {
  const form = (v, dark) => ({ v, a: [0, 0, 0, 0, 0, 0, 0, dark] });
  const unitBurst = (form, ...rest) => strongest({ d: [form, { ...form, v: [1, 0, ...form.v.slice(2)] }] }, ...rest).value;
  const plain = form([400, 100, 0, 800, 1000, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0], 300);
  const s = { ...DEFAULTS, leader: 1250, field: 70, gear: 5000, card: 200, defence: 2 };
  // ATK: base and card 1000 x (1 + 400% passives), 1000 of its own, 5000 gear; buffs 600 + 300 + 1250%
  const atk = 1000 * 5 + 1000 + 5000 + 1000 * 21.5;
  const rest = 0.925 * 1.5 * 6 * (1 + 8) * 1.5 * (1 + 5.5) * 1.3 * 2; // roll, variance, chain, LB, imperil, killer, general, level
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${a} ${b}`);
  near(unitBurst(plain, s), atk ** 2 / 2 * 500 * rest * (1 + 3 + 0.7));
  near(unitBurst(plain, s, 0), atk ** 2 / 2 * 500 * rest * (1 + 2 + 0.7)); // a Fire weapon in a Fire team: only the party's amplify
  near(unitBurst({ ...plain, e: [7] }, s, 0), atk ** 2 / 2 * 500 * rest * (1 + 3)); // deals Dark: only its own amplify
  near(unitBurst({ ...plain, e: [0] }, s), atk ** 2 / 2 * 500 * rest * (1 + 2 + 0.7)); // deals Fire: its Dark amplify is no use
  near(unitBurst({ ...plain, e: [] }, s), atk ** 2 / 2 * 500 * rest); // magic without an element
  const better = form([400, 100, 0, 800, 1000, 100, 0, 500, 300, 700, 300, 60, 0, 0, 0], 0);
  near(unitBurst(better, s), (atk + 1000 * 4) ** 2 / 2 * 500 * rest * (1 + 2 + 0.7) * 11 / 9 * 7 / 6.5 * 1.6 / 1.5);
});

test('evocation uses evoke magic and evoke damage, no killer and no amplify field; DEF attacks get the small leader bonus', () => {
  const evoker = { v: [100, 0, 2, 800, 0, 120, 1, 0, 0, 0, 0, 0, 1, 400, 0], a: [0, 0, 0, 0, 0, 0, 0, 0] };
  const { row } = attack(evoker, DEFAULTS);
  assert.deepEqual([row.m[2], row.m[3], row.m[5]], [300, 700, 0]); // evoke magic, passive 300 + own 400, no field
  const tank = { v: [100, 0, 1, 800, 0, 120, 0, 0, 0, 0, 0, 0, 0, 0, 0], a: [0, 0, 0, 0, 0, 0, 0, 0] };
  assert.equal(attack(tank, DEFAULTS).row.m[13], DEFAULTS.leaderDefence);
});

test('what would raise the damage most', () => {
  // stat 1000 + base 100 x 900% = 1900; +100% adds 100. Limit burst +400%, killer +300%, amplify +100%, imperil +50%, general +20%
  const row = { m: [500, 400, 300, 0, 100, 0, 50, 1, 1, 0, 20, 900, 0, 0, 90, 10, 1000], level: 100 };
  const list = gains(row, [0, 0, 0, 0, 1]);
  const by = Object.fromEntries(list.map(([label, gain]) => [label, Number(gain.toFixed(2))]));
  assert.deepEqual(by, {
    '+100% elemental amplify': 50, // x2 to x3
    '+50% weapon imperil': 33.33, // x1.5 to x2
    '+30% general amplify': 25, // x1.2 to x1.5
    '+100% killer': 25, // x4 to x5
    '+100% limit burst damage': 20, // x5 to x6
    '+100% stat buff or leader skill': 10.8, // 1900 to 2000, squared
  });
  assert.deepEqual(list.map(x => x[1]), list.map(x => x[1]).toSorted((a, b) => b - a));
  assert.ok(gains({ ...row, evocation: 1 }, [0, 0, 0, 0, 1]).some(([label]) => label === '+100% evoke magic'));
  assert.ok(!gains({ ...row, plain: true }, [0, 0, 0, 0, 1]).some(([label]) => label === '+100% elemental amplify'));
});

test('support is ranked by what it gives the whole party', () => {
  const a = { n: 'a', e: [7], c: ['royal'] }, b = { n: 'b', e: [7, 0], c: [] }, party = [a, b];
  const leader = (value, ...keys) => ({ unit: { value }, keys, value });
  const order = (list, e = -1) => leadersFor(party, list, e).map(x => [x.value, x.n]);
  assert.deepEqual(order([leader(1000, 'e7'), leader(1500, 'royal'), leader(1200, 'e1')]), [[1000, 2], [1500, 1]]);
  assert.deepEqual(order([leader(500), leader(900, 'royal', 'e0')]), [[500, 2]]); // no unit is both
  assert.deepEqual(order([leader(1500, 'e0'), leader(100, 'e7')], 7), [[100, 2]]); // Fire is no help in a Dark team
  // one leader for "royal or Fire" helps both; a higher value for one member only does not hide what the whole party gets
  const either = { n: 'either' }, entry = (value, ...keys) => ({ unit: either, keys, value });
  const c = { n: 'c', e: [0], c: [] };
  const pick = list => leadersFor([a, c], list, -1).map(x => [x.value, x.n, x.anyOf]);
  assert.deepEqual(pick([entry(900, 'royal'), entry(900, 'e0'), entry(900, 'e3')]), [[900, 2, [['royal'], ['e0']]]]);
  assert.deepEqual(pick([entry(900, 'royal'), entry(500, 'e0')]), [[500, 2, [['royal'], ['e0']]]]);
  assert.deepEqual(pick([entry(1100, 'royal'), entry(500, 'e0')]), [[1100, 1, [['royal']]]]);
  const drive = (kind, value, key) => ({ unit: { kind, value }, keys: [key], kind, value });
  assert.deepEqual(overdrivesFor(party, [drive('x', 300, 'royal'), drive('x', 200, 'e7'), drive('y', 30, 'e7')], -1, 1).map(x => x.value), [200, 30]);
  const field = { fa: [100, 0, 0, 0, 0, 0, 0, 70] };
  const fields = (e, evocation, ...forms) => fieldsFor(forms.map((form, i) => ({ unit: party[i], form: { v: Array(12).fill(0).concat(evocation), ...form } })),
    [{ ...field, fi: field.fa }], evocation ? 'fi' : 'fa', e).map(x => [x.value, x.n]);
  assert.deepEqual(fields(-1, 0, {}, {}), [[70, 2]]); // the weapon has the element of the unit
  assert.deepEqual(fields(0, 0, {}, {}), [[100, 1]]);
  assert.deepEqual(fields(-1, 0, { e: [0] }, { e: [0] }), [[100, 2]]); // the attack counts, not the unit
  assert.deepEqual(fields(-1, 0, { e: [] }, { e: [1] }), []);
  assert.deepEqual(fields(-1, 1, { e: [7] }), [[70, 1]]); // enemy imperil reaches evocation, amplify does not
  assert.deepEqual(fieldsFor([{ unit: a, form: { v: Array(12).fill(0).concat(1), e: [7] } }], [field], 'fa', -1), []);
});

test('party settings replace a unit\'s own value only when they are higher', () => {
  const row = { m: [1000, 0, 0, 0, 100, 0, 50, 1, 1, 200, 0, 0, 0, 300, 100, 0, 1000] };
  const own = 2.2 * 0.925 * 1000 * (1000 + 100 * 5) ** 2 * 1.5 * 2;
  assert.equal(burst(row, [0, 0, 0, 0, 1]).toPrecision(9), own.toPrecision(9));
  assert.equal(burst(row, [200, 100, 50, 300, 1]).toPrecision(9), own.toPrecision(9));
  const raised = 2.2 * 0.925 * 1000 * (1000 + 100 * 10) ** 2 / 10 * 2 * 3;
  assert.equal(burst(row, [400, 200, 100, 600, 10]).toPrecision(9), raised.toPrecision(9));
});

const TYPE = { 'Physical Dam': 'physical', 'Magical Dam': 'magical', 'Hybrid Dam': 'hybrid', 'Evoke Dam': 'evoke' };
const sheetAttack = ({ type, ...rest }) => ({ ...rest, type: TYPE[type] });

test('Calculator matches the sheet in all six columns and in the team total', () => {
  const total = [0, 0, 0];
  const { columns } = expected.calculator;
  assert.equal(columns.length, 6);
  for (const c of columns) {
    const hit = Object.values(damage(sheetAttack(c.inputs)));
    hit.forEach((n, i) => {
      assert.equal(String(Math.round(n)), c.raw[i], c.inputs.name);
      const shown = capped(n, c.inputs.mode === 'Single-Hit');
      assert.equal(String(Math.round(shown)), c.shown[i], c.inputs.name);
      total[i] += shown;
    });
  }
  total.forEach((n, i) => assert.ok(Math.abs(n - expected.calculator.total[i]) <= 1));
});

test('Calculator damage types the sheet has formulas for but no example of', () => {
  const a = {
    level: 100, atk: 1000, mag: 2000, def: 100, spr: 400, mod: 10, vmin: 1, vmax: 2, amplify: 100, imperil: 50, lb: 100,
    killer: 300, jump: 100, evoMag: 100, evoDamage: 400, resist: -100, chain: 0, bonus: 0, overdrive: 10,
  };
  const max = type => Math.round(damage({ ...a, type }).max);
  // stat x modifier 10 x level 2 x variance 2 x amplify 2 x imperil 1.5 x limit burst 2 x resistance 2 x overdrive 1.1
  assert.equal(max('physical'), 10000 * 528 * 4 * 2); // killer, jump
  assert.equal(max('magical'), 10000 * 528 * 4); // killer, no jump
  assert.equal(max('evoke'), 10000 * 528 * 2 * 5); // evoke magic, evoke damage; no killer
  assert.equal(max('hybrid'), 10000 * 528 * 4 * 2);
  const { min, average } = damage({ ...a, type: 'physical' });
  assert.equal(Math.round(min), 42240000 / 2 * 0.85);
  assert.equal(Math.round(average), 42240000 * 0.75 * 0.925);
});

test('a single hit stops at 9,999,999,999, multi-hit does not', () => {
  assert.equal(capped(2e10, true), HIT_CAP);
  assert.equal(HIT_CAP, 9999999999);
  assert.equal(capped(2e10, false), 2e10);
});

test('a unit sent to the calculator keeps its ranking number', () => {
  for (const u of data.units.filter(x => x.d)) {
    const a = { ...calculatorInputs(u, DEFAULTS), def: 1, spr: 1, resist: 0 };
    const ratio = damage(a).average / strongest(u, DEFAULTS).value;
    assert.ok(Math.abs(ratio - 1) < 1e-4, `${u.n}: ${ratio}`); // the attack stat is rounded to a whole number
  }
});

test('large numbers are shortened', () => {
  assert.equal(short(1.27897e17), '127.9 Qa');
  assert.equal(short(2.11472e15), '2.11 Qa');
  assert.equal(short(4.73712932442844e14), '473.7 T');
  assert.equal(short(11983823232), '12.0 B');
  assert.equal(short(9999999999), '10.0 B');
  assert.equal(short(0), '0');
});
