// The two formulas of the community spreadsheet, ported cell by cell, and the step from a unit's own values to their
// inputs. No DOM in here, so the tests can import it.

// Inputs of the Max Burst formula, in the order of the spreadsheet's columns C to S.
const FIELDS = ['base', 'lb', 'killer', 'evoDamage', 'amplify', 'field', 'imperil', 'variance', 'chain',
  'buff', 'overdrive', 'statOverdrive', 'focus', 'leader', 'unitStat', 'cardStat', 'geared'];

const up = percent => 1 + percent / 100;

/** An attack that uses two stats, half each, does as much damage as one with this stat. */
const mean = (a, b) => Math.sqrt((a ** 2 + b ** 2) / 2);

/** What a row { m, level } uses once the party values are applied: each only counts when it beats the unit's own. */
export function effective(row, party) {
  const u = Object.fromEntries(FIELDS.map((k, i) => [k, row.m[i]]));
  const [buff, amplify, imperil, leader, defence] = party;
  const raised = {
    buff: buff > u.buff, amplify: amplify > u.amplify, imperil: imperil > u.imperil, leader: leader > u.leader,
  };
  u.buff = Math.max(buff, u.buff);
  u.amplify = Math.max(amplify, u.amplify);
  u.imperil = Math.max(imperil, u.imperil);
  u.leader = Math.max(leader, u.leader);
  const percent = u.buff + u.statOverdrive + u.focus + u.leader, { second } = row;
  // The buffed stats, one or two, with `more` percent on top.
  const stats = more => [u.geared + (u.unitStat + u.cardStat) * (percent + more) / 100,
    ...second ? [second.geared + (second.unitStat + u.cardStat) * (Math.max(buff, second.buff) + u.statOverdrive + second.focus + second.leader + more) / 100] : []];
  const stat = (more = 0) => second ? mean(...stats(more)) : stats(more)[0];
  return { ...u, raised, percent, stats: stats(0), stat: stat(), buffed: stat(100), jump: row.jump ?? 0, defence: Math.max(1, defence), level: row.level ?? 120 };
}

/** The Max Burst number as a list of factors; their product is the result. */
export const factors = (row, party) => split(effective(row, party));

function split(u) {
  return {
    stat: u.stat ** 2 / u.defence,
    level: up(u.level),
    roll: 0.925,
    base: u.base,
    variance: u.variance,
    chain: u.chain,
    lb: up(u.lb),
    imperil: up(u.imperil),
    amplify: up(u.amplify + u.field),
    killer: up(u.killer),
    evoDamage: up(u.evoDamage),
    jump: up(u.jump),
    overdrive: up(u.overdrive),
  };
}

const product = parts => Object.values(parts).reduce((a, b) => a * b);

export const burst = (row, party) => product(factors(row, party));

// ---------- from a unit to the formula ----------

// The same for every unit; the visitor can change them. [key, label, unit, default]
export const SETUP = {
  'Party support': [
    ['leader', 'Leader, ATK and MAG', '%', 1500],
    ['leaderDefence', 'Leader, DEF and SPR', '%', 200],
    ['buff', 'Stat buff', '%', 600],
    ['statOverdrive', 'Stat overdrive', '%', 300],
    ['amplify', 'Elemental amplify', '%', 200],
    ['field', 'Element field', '%', 100],
    ['lb', 'Limit burst buff', '%', 300],
    ['lbField', 'Limit burst field', '%', 200],
    ['killer', 'Killer buff', '%', 250],
    ['imperil', 'Weapon imperil', '%', 50],
    ['general', 'General amplify', '%', 30],
  ],
  'Gear and enemy': [
    ['gear', 'Stat from gear and esper', '', 7285],
    ['card', 'Vision card stat', '', 170],
    ['roll', 'Weapon variance, average', '×', 1.5],
    ['chain', 'Chain modifier', '×', 6],
    ['mp', 'MP, for skills that turn it into damage', '', 7000],
    ['defence', 'Enemy DEF or SPR', '', 1],
  ],
};
export const DEFAULTS = Object.fromEntries(Object.values(SETUP).flat().map(([key, , , value]) => [key, value]));

// What passives and gear can add at most. Every build is assumed to reach it.
const CAP = { stat: 400, statPlus: 600, flat: 10000, lb: 300, killer: 300, evokeMagic: 300, evokeDamage: 300 };

export const STATS = ['ATK', 'DEF', 'MAG', 'SPR'];
export const OWN = ['mod', 'boost', 'stat', 'base', 'flat', 'level', 'plus', 'lb', 'killer', 'buff', 'focus', 'imperil',
  'evocation', 'evoke', 'shift', 'skill', 'twice', 'mp', 'jump', 'second', 'base2', 'flat2', 'buff2', 'focus2'];

/** Values of one attack by name, from the compact list in data.json. It leaves out zeros at the end. */
export const own = form => form.own ??= Object.fromEntries(OWN.map((k, i) => [k, form.v[i] ?? 0]));

/** Modifier of an attack with everything of the unit's own. */
export const modifier = (form, s) => own(form).mod + own(form).boost + own(form).mp * s.mp;

const ALL = [0, 1, 2, 3, 4, 5, 6, 7];

/** Elements the attack can deal. A physical one without an element (no `e`) takes that of the weapon. */
export const deals = (form, element) => element < 0 ? form.e?.length !== 0 : !form.e || form.e.includes(element);

// Attack class is independent of the stat used. Class 4 also includes evocations, which have their own multipliers.
export const fieldType = form => form.t === 4 || own(form).evocation ? null : form.t === 2 ? 'magic' : 'physical';

/** Inputs of the Max Burst formula for one attack (`form`: an entry of unit.d) in a team for `element` (-1: its best one). Amplify from the party only
 *  helps an attack of that element; without it the unit is left with its own amplify. */
export function attack(form, s, element = -1) {
  const u = own(form);
  const helped = deals(form, element);
  const fixed = form.t === 4 && !u.evocation;
  const geared = (base, flat, gear) => (base + s.card) * up(u.plus ? CAP.statPlus : CAP.stat) + Math.min(CAP.flat, flat) + gear;
  const leader = stat => stat % 2 ? s.leaderDefence : s.leader;
  return {
    row: {
      level: u.level, evocation: u.evocation, fixed, plain: form.e?.length === 0, skill: u.skill, jump: u.jump,
      // Gear is chosen for the first stat. Pieces that have both give the second one half as much.
      second: u.second && { unitStat: u.base2, buff: u.buff2, focus: u.focus2, leader: leader(u.second), geared: geared(u.base2, u.flat2, s.gear / 2) },
      m: [
        modifier(form, s),
        u.skill ? 0 : CAP.lb + Math.max(u.lb, s.lb) + s.lbField,
        u.evocation ? CAP.evokeMagic : fixed ? 0 : CAP.killer + Math.max(u.killer, s.killer),
        u.evocation ? CAP.evokeDamage + u.evoke : 0,
        helped && element >= 0 ? form.a[element] : Math.max(0, ...(form.e ?? ALL).map(e => form.a[e])),
        helped && fieldType(form) ? s.field : 0,
        u.imperil, s.roll, s.chain, u.buff, s.general, s.statOverdrive, u.focus,
        leader(u.stat), u.base, s.card, geared(u.base, u.flat, s.gear),
      ],
    },
    party: [s.buff, helped ? s.amplify : 0, s.imperil, 0, s.defence],
  };
}

/** The unit's attacks under these settings, as they are in unit.d: { form, row, party, value }. */
export const attacks = (unit, setup, element = -1) => unit.d.map(form => {
  const { row, party } = attack(form, setup, element);
  return { form, row, party, value: burst(row, party) };
});

/** The strongest of them. */
export const strongest = (...of) => attacks(...of).reduce((a, b) => (b.value > a.value ? b : a));

/** What more support would add, best first: [label, gain in percent]. */
export function gains(row, party) {
  const u = effective(row, party), now = product(split(u));
  return [
    ['+100% stat buff or leader skill', { stat: u.buffed }],
    ...row.plain ? [] : [['+100% elemental amplify', { amplify: u.amplify + 100 }]],
    ...row.skill ? [] : [['+100% limit burst damage', { lb: u.lb + 100 }]],
    ...row.fixed ? [] : [[row.evocation ? '+100% evoke magic' : '+100% killer', { killer: u.killer + 100 }]],
    ['+50% weapon imperil', { imperil: u.imperil + 50 }],
    ['+30% general amplify', { overdrive: u.overdrive + 30 }],
  ].map(([label, change]) => [label, (product(split({ ...u, ...change })) / now - 1) * 100])
    .sort((a, b) => b[1] - a[1]);
}

export const HIT_CAP = 9999999999;
export const TYPES = {
  physical: 'Physical', magical: 'Magical', hybrid: 'Hybrid', evoke: 'Evoke',
  fixedAtk: 'Fixed (ATK)', fixedMag: 'Fixed (MAG)', fixedHybrid: 'Fixed hybrid',
};

/** Calculator tab: damage of one attack as { min, average, max }, before the single-hit cap. */
export function damage(a) {
  const physical = a.atk ** 2 / a.def, magical = a.mag ** 2 / a.spr;
  const hybrid = (physical + magical) / 2;
  const stat = { physical, magical, hybrid, evoke: magical, fixedAtk: physical, fixedMag: magical, fixedHybrid: hybrid }[a.type];
  const fixed = a.type.startsWith('fixed');
  const killers = a.type === 'evoke' ? up(a.evoMag) * up(a.evoDamage) : fixed ? 1 : up(a.killer);
  const field = fixed || a.type === 'evoke' ? 0 : a.field ?? 0;
  const jump = a.type === 'physical' || a.type === 'hybrid' ? up(a.jump) : 1;
  const all = stat * a.mod * up(a.level) * up(a.amplify + field) * up(a.imperil) * up(a.lb) * killers * jump *
    (100 - a.resist) / 100 * Math.max(1, a.chain) * Math.max(1, up(a.bonus)) * up(a.overdrive);
  return { min: all * a.vmin * 0.85, average: all * (a.vmin + a.vmax) / 2 * 0.925, max: all * a.vmax };
}

export const capped = (n, singleHit) => singleHit ? Math.min(HIT_CAP, n) : n;

/** Calculator inputs for a unit, chosen so that the average equals its Max Burst number against the same enemy. */
export function calculatorInputs(unit, setup, element) {
  const { form, row, party } = strongest(unit, setup, element);
  const u = effective(row, party), { stat: scaling, second, evocation: evoke } = own(form);
  const magical = scaling > 1, hybrid = second > 0 && !evoke;
  const [atk, mag] = (hybrid ? u.stats : magical ? [0, u.stat] : [u.stat, 0]).map(Math.round);
  const type = row.fixed ? (hybrid ? 'fixedHybrid' : magical ? 'fixedMag' : 'fixedAtk')
    : evoke ? 'evoke' : hybrid ? 'hybrid' : magical ? 'magical' : 'physical';
  return {
    type, level: u.level, atk, mag, mod: u.base,
    vmin: u.variance, vmax: u.variance, amplify: u.amplify, field: u.field, imperil: u.imperil, lb: u.lb,
    killer: evoke ? 0 : u.killer, jump: u.jump, evoMag: evoke ? u.killer : 0, evoDamage: u.evoDamage,
    chain: u.chain, overdrive: u.overdrive, bonus: 0,
  };
}

const UNITS = [[1e18, 'Qi'], [1e15, 'Qa'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];

/** 127897000000000000 reads "127.9 Qa". */
export function short(n) {
  for (const [size, name] of UNITS) {
    if (n >= size * 0.99995) return `${(n / size).toFixed(n / size < 9.995 ? 2 : 1)} ${name}`;
  }
  return String(Math.round(n));
}
