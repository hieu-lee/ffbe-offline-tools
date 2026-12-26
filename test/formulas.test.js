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
  const forms = name => unit(name).d.map(own).filter(f => !f.skill).map(f => [f.mod, f.boost]);
  // a boost counts for both damage effects of a limit burst: the sheet has 590 for 2B
  assert.deepEqual(forms('2B -Neo Vision-')[0], [420, 170]);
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

test('every Neo Vision unit has a number, with the turn that does the most damage', () => {
  assert.deepEqual(data.units.filter(u => u.v && !u.d).map(u => u.n), []);
  const best = name => {
    const { form } = strongest(unit(name), DEFAULTS), f = own(form);
    return [form.b, f.mod + f.boost, f.skill, f.twice, form.e];
  };
  // the total modifiers of these are in the sheet, too: 1850 without half of DEF and two weapons; 4 casts of 1650; 4 of 1250
  assert.deepEqual(best('Expert Sharpshooter Irvine'), ['Hyper Shot', 7400, 1, 1, undefined]);
  assert.deepEqual(best('Supreme Deva Akstar'), ['Quadruple Blade Art: Devastation Slash ×4', 6600, 1, 0, undefined]);
  assert.deepEqual(best('Little Great Mage Popoi').slice(1), [5000, 1, 0, [0]]);
  // 4 x (72 + 500 trust gear + 20 passive + 30 buff)
  assert.deepEqual(best("Dark Fina -Warrior's Prayer-"), ['Quadruple Black Magic: Darkga ×4', 2488, 1, 0, [7]]);
  // three casts that only boost the last one: (800 + 350 from limit bursts + 250) without half of SPR
  assert.deepEqual(best('Mage Popp'), ['Quadruple Ability (Popp): I can do it now!, Of course I can!, Here goes nothing!, Medroa', 2800, 1, 0, [0, 1]]);
  // the cast before the last one stores MAG for it
  assert.equal(own(strongest(unit('Mage Popp'), DEFAULTS).form).focus, 300);
  // stored in an earlier turn: 300% for one of four casts
  assert.equal(own(unit('Lady Shantotto').d.find(form => form.b === 'Quadruple Black Magic: Darkga ×4')).focus, 75);
  assert.equal(best('Azure Blade of Oath Lasswell')[2], 0); // a limit burst is still the best of most units
  const turns = name => unit(name).d.map(form => form.b);
  assert.deepEqual(best('Lion').slice(0, 2), ['Triple Pirate Daughter: Trick Attack (Lion), Sneak Attack (Lion), Pirate Pummel', 3050]); // a Light weapon for a Light skill
  assert.ok(!turns('Paladin Sylvie').some(b => b.includes('Stone'))); // unlocked for other allies only
  // its command for four casts excludes the strongest spell, whatever its level
  assert.ok(!turns('Poron').some(b => /Quadruple.*(Mezoragon|Mahiaros)/.test(b)));
  assert.ok(turns('Gau').includes('Triple Wild Child: Cat Scratch ×3')); // unlocked by an ability with random results
  assert.ok(turns('Serge').includes('Luminaire') && !turns('Serge').some(b => /Luminaire ×/.test(b))); // needs 5000 of the 6000 the gauge holds
});

test('skills that turn MP into damage, jumps and attacks with two stats', () => {
  const attackOf = (name, b) => own(unit(name).d.find(form => form.b === b));
  assert.equal(attackOf('Deity of War Taivas', 'Ultimative Blinke').mp, 1);
  assert.equal(attackOf('Ronso Warrior Kimahri', 'Ronso Jump+').jump, 550);
  // a hit of 500 + 180 and a jump of 50 + 180, both twice: +500% for the jump only
  const freya = attackOf('Dragon Knight Freya', "Rain Dragon's Vault");
  assert.equal(Math.round((freya.mod + freya.boost) * (1 + freya.jump / 100)), 2 * 680 + 2 * 230 * 6);
  const kall = attackOf('Kall', 'Isberg Klinga'); // 195000 for ATK and MAG in the table
  assert.deepEqual([kall.mod, kall.stat, kall.second, kall.focus, kall.focus2], [1950, 0, 2, 0, 300]);

  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${a} ${b}`);
  const setup = { ...DEFAULTS, gear: 5000, card: 200, leader: 1250, mp: 6000 };
  const hit = (extra, v = [100, 0, 0, 800, 1000, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0]) => {
    const { row, party } = attack({ v: [...v, ...extra], a: Array(8).fill(0) }, setup);
    return burst(row, party);
  };
  const lb = hit([]);
  near(hit([1]), lb / 9); // 300% + 300% + 200% limit burst damage do not help a skill
  near(hit([1, 0, 0.5]), lb / 9 * 31); // 100 + 0.5 x 6000 MP
  near(hit([1, 1, 0, 600]), lb / 9 * 7);
  // ATK 1000 x 5 + 1000 + 5000 gear + 1000 x 21.5; MAG 700 x 5 + 500 + half the gear + 700 x 21.5
  near(hit([0, 0, 0, 0, 2, 500, 500]), lb * (32500 ** 2 + 21550 ** 2) / 2 / 32500 ** 2);
  // its own MAG buff is 100% better than that of the party, and 300% MAG are stored
  near(hit([0, 0, 0, 0, 2, 500, 500, 700, 300]), lb * (32500 ** 2 + (21550 + 700 * 4) ** 2) / 2 / 32500 ** 2);
});

test('decoded leader for a category the game does not name', () => {
  const [key] = Object.entries(data.groups).find(([, name]) => name === 'Fullmetal Alchemist');
  assert.ok(unit('Scar').l.some(([keys, value]) => keys === key && value === 750));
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
  assert.ok(!gains({ ...row, skill: 1 }, [0, 0, 0, 0, 1]).some(([label]) => label === '+100% limit burst damage'));
  // with a second stat of 1000 + 100 x 900%: both rise by 100
  const both = gains({ ...row, second: { unitStat: 90, geared: 1000, leader: 0, buff: 0, focus: 0 } }, [0, 0, 0, 0, 1]);
  assert.equal(Number(both.find(([label]) => label.includes('stat buff'))[1].toFixed(2)), 10.8);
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

test('fixed attacks retain the ice amp but skip killers and amplification fields', () => {
  const kall = unit('Kall');
  const { form, row, party, value } = strongest(kall, DEFAULTS, 1);
  assert.deepEqual([form.b, own(form).shift], ['Isberg Klinga', 2]);
  assert.equal(own(strongest(unit('Crimson Knight Rain'), DEFAULTS).form).shift, 1);
  assert.equal(short(value), '10.1 Qa');
  assert.equal(short(strongest(unit('Dragon Knight Baran'), DEFAULTS).value), '3.17 Qa');
  assert.equal(strongest(unit('Fastest in the Skies Setzer'), DEFAULTS).form.b, 'True Slot - Special');
  assert.equal(gains(row, party).some(([name]) => name.includes('killer')), false);
  assert.equal(gains(row, party).some(([name]) => name.includes('elemental amplify')), true);
  const inputs = calculatorInputs(kall, DEFAULTS, 1);
  assert.deepEqual([inputs.type, inputs.mod, inputs.killer, inputs.amplify, inputs.field], ['fixedHybrid', 7850, 0, 200, 0]);

  // The isolated game formula with 10k ATK/MAG, 100k DEF/SPR and both EX bonuses active.
  const example = { ...inputs, atk: 10000, mag: 10000, def: 100000, spr: 100000, lb: 0, imperil: 0, resist: 0,
    killer: 600, field: 70, amplify: 0, chain: 1, vmin: 1, vmax: 1, overdrive: 0, bonus: 0 };
  const max = changes => Math.round(damage({ ...example, ...changes }).max);
  assert.equal(max({}), 17270000);
  assert.equal(max({ amplify: 200 }), 51810000);
  assert.equal(max({ vmax: 1.5 }), 25905000);
  assert.equal(max({ imperil: 40, lb: 300, amplify: 200, vmax: 1.5 }), 435204000);
  assert.equal(max({ type: 'hybrid', killer: 0 }), 29359000);
  assert.equal(max({ type: 'fixedMag', atk: 20000 }), 17270000);
  assert.equal(max({ type: 'fixedAtk', mag: 20000 }), 17270000);
});

test('field recommendations and attack choices follow attack class, independent of scaling stat', () => {
  const kall = unit('Kall'), regina = unit('Ultimate Regina');
  const fixed = kall.d.find(f => f.b === 'Isberg Klinga');
  const spell = kall.d.find(f => f.b.includes('Blizzaja'));
  const cannon = regina.d.find(f => f.b === 'Regina Cannon'); // physical even though it scales with MAG
  const cold = unit('King of Destruction Zoma').d.find(f => f.b.includes('Cold Breath'));
  const mug = unit('Lion').d.find(f => f.b.includes('Mug'));
  const ice = { fa: [0, 70], fi: [0, 40] };
  const fields = (source, ...forms) => fieldsFor(forms.map(form => ({ unit: kall, form })), [source], 'fa', 1).map(x => x.n);
  assert.deepEqual(fields(ice, fixed, spell, cannon, cold), [2]);
  assert.deepEqual(fields({ ...ice, fo: 'magic' }, fixed, spell, cannon, cold), [1]);
  assert.deepEqual(fields({ ...ice, fo: 'physical' }, fixed, spell, cannon, cold), [1]);
  assert.deepEqual(fieldsFor([{ unit: kall, form: fixed }], [ice], 'fi', 1).map(x => x.value), [40]);
  assert.deepEqual(mug.e, []);
  const stats = form => {
    const { row } = attack(form, DEFAULTS, 1);
    return [row.m[2], row.m[5]];
  };
  assert.deepEqual(stats(mug), [0, 0]);
  assert.deepEqual(stats(cold), [0, 0]);
  assert.deepEqual(stats(spell), [550, 100]);
  assert.deepEqual(stats(cannon), [550, 100]);
});
