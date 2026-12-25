// Who gives what: decoded entries of known units, the ranking, the wording and the state in the address.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const file = name => readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8');
globalThis.fetch = async name => ({ ok: true, json: async () => JSON.parse(file(name)) });
globalThis.addEventListener = () => {};
globalThis.location = { hash: '' };

const store = await import('../docs/js/store.js');
const support = await import('../docs/js/support.js');
await Promise.all([store.load(), support.loadSupport()]);

const unit = name => store.data.units.find(u => u.n === name) ?? assert.fail(name);
/** Entries of one kind, each as [target, values, turns, source name]. */
const gives = (name, kind) => support.supportOf(unit(name)).filter(x => x.kind === kind);
const row = x => [x.who, Math.max(...x.values), x.turns, x.name];
const element = name => store.ELEMENTS.indexOf(name);
const LIGHT = element('Light');

test('Legend of Origin Snovlinka: fields, breaks, amplify and the boost for one other ally', () => {
  const name = 'Legend of Origin Snovlinka';
  const [field] = gives(name, 'field');
  assert.deepEqual([field.who, field.values[LIGHT], field.turns, field.cd, field.needs], ['a', 200, 5, 6, ['upgraded']]);
  assert.equal(support.uptimeText(field), 'up 5 of 6 turns');
  const severance = kind => gives(name, kind).find(x => x.name === "Priestess's Arts of Severance");
  assert.deepEqual([severance('break').values, severance('break').turns, severance('break').who], [[0, 90, 0, 90], 3, 'o']);
  assert.deepEqual(severance('imperil').values, [0, 0, 0, 0, 180, 180, 180, 180]); // wind earth light dark
  assert.deepEqual([severance('weapon').values.indexOf(50), severance('weapon').turns], [1, 3]); // sword
  const omega = gives(name, 'amp').find(x => x.name === 'Enlightga Omega');
  assert.deepEqual([omega.who, omega.values[LIGHT], omega.turns, omega.up], ['a', 100, 4, 2]);
  assert.ok(gives(name, 'imbue').some(x => x.name === 'Enlightga Omega' && x.values[LIGHT] === 1 && x.who === 'a' && x.turns === 4));
  const prayer = kind => gives(name, kind).find(x => x.name.startsWith('Prayer of the Argent Oracle'));
  assert.deepEqual([prayer('stat').who, prayer('stat').values, prayer('stat').turns, prayer('stat').uses], ['x', [500, 0, 500, 0], 1, 3]);
  assert.deepEqual([prayer('amp').values[LIGHT], prayer('lbdmg').values], [200, [500]]);
});

test('healer, tanks and mirage: both forms, limit bursts at their highest level', () => {
  assert.ok(gives('White Mage of Benediction Rosa', 'stat').some(x => x.src === 'burst' && String(x.values) === '300,0,300,0' && x.turns === 4 && x.who === 'a'));
  assert.ok(gives('White Mage of Benediction Rosa', 'lbdmg').some(x => x.src === 'burst' && x.values[0] === 250 && x.turns === 4));
  for (const kind of ['general', 'magical']) { // 80% every turn, 85% from the super limit burst
    const bursts = gives('Master Machinist Abigail', kind).filter(x => ['burst', 'super'].includes(x.src));
    assert.deepEqual(bursts.map(x => [x.src, x.values[0], x.turns, x.up]), [['super', 85, 3, 1], ['burst', 80, 3, 2]]);
  }
  const [salvation] = gives('Eternal Radiance Elena', 'general');
  assert.deepEqual([...row(salvation), salvation.forms], ['a', 75, 4, 'Azure Salvation', 1]); // the shifted form is an attacker
  assert.deepEqual(gives('Eternal Radiance Elena', 'weapon')[0].forms, 2);
  assert.deepEqual(row(gives('Blade of Vengeance Ibara', 'mirage')[0]), ['a', 2, 3, 'Malicious Flash']);
  assert.deepEqual(gives('Chains of Fate Mirei', 'mirage').slice(0, 3).map(row),
    [['a', 3, 3, 'Arcane Supplementation'], ['a', 2, 2, 'Shadow Meld'], ['x', 5, 3, 'Chain Connection - Elusion']]);
});

test('breakers: every stat, positive numbers in the game, morale unlocked abilities', () => {
  const all = gives('Blood Dancer Ellesperis', 'break').find(x => x.name === 'Deep Incision');
  assert.deepEqual([all.values, all.turns, all.cd, all.needs], [[90, 90, 90, 90], 3, 10, []]);
  assert.ok(gives('Red-Eyed Sage Sol', 'break').some(x => x.values.includes(89)));
});

test('fields, Mania Mode and abilities that another one makes usable', () => {
  const [field] = gives('Edward & Alphonse Elric', 'statfield'); // it raises only DEF
  assert.deepEqual([field.values, field.turns, field.name], [[0, 150, 0, 0], 3, 'Focus on surviving!']);
  const mania = kind => gives('Winged Officer Celeste', kind).find(x => x.name === 'High-Tech Booster III');
  assert.deepEqual([mania('stat').values, mania('stat').turns, mania('stat').needs], [[100, 100, 0, 100], 4, ['3 Focus Gems']]);
  assert.deepEqual([mania('amp').values[LIGHT], mania('amp').who], [30, 'a']);
  assert.equal(support.uptimeText(mania('amp')), '4 turns, only in Mania Mode');
  assert.ok(support.chips(mania('amp')).some(([text]) => text === 'adds to other buffs'));
  assert.ok(gives('Phantom Thief Xon', 'imperil').some(x => x.src === 'mania' && x.values[element('Dark')] === 20));
  const test = gives('Ygni', 'stat').find(x => x.name === 'Incendiary Test'); // the start of battle only unlocks the first of the chain
  assert.deepEqual([test.src, test.who, test.values, test.up], ['ability', 'a', [0, 0, 300, 0], 2]);
  const combo = gives('Rufus Shinra (FFVII REMAKE)', 'break').find(x => x.name === 'Absolute Combo' && x.needs.includes('after Darkstar'));
  assert.equal(support.uptimeText(combo), '3 turns, 10 times per battle');
  assert.ok(combo.needs.includes('in the first 10 turns'));
});

test('trust gear for a better limit burst, the esper of a field, and sources that cost less', () => {
  const reels = gives('Tifa', 'break').find(x => x.src === 'burst' && x.values[1] === 74);
  assert.ok(reels.needs.includes('own trust gear'));
  const baran = gives('Dragon Knight Baran', 'lbmod').find(x => x.name === 'Say your last words!');
  assert.equal(support.chips(baran).map(([text]) => text).at(-1), 'only limit bursts that are not physical, magic or hybrid');
  assert.ok(gives('Physalis', 'stat').concat(support.supportOf(unit('Physalis'))).filter(x => x.name === 'Lots of Training').every(x => !x.needs.includes('level 110')));
  const espers = gives('Summoner Rydia', 'statfield').map(x => [x.values.indexOf(100), x.needs[0]]);
  assert.deepEqual(espers.sort(), [[0, 'evoke Asura'], [2, 'evoke Bahamut'], [3, 'evoke Leviathan']]);
  assert.ok(gives('Loren', 'break').some(x => x.src === 'ability' && x.name === "General's Manifesto")); // needs no gauge, unlike the higher limit burst
  const own = gives('Louise (JP)', 'lbdmg').find(x => x.src === 'burst'); // an ability has the same id as this limit burst
  assert.deepEqual([own.values, own.who, own.turns], [[200], 's', 1]);
  const shield = gives('Kimono Ayaka', 'barrier').find(x => x.name === 'Parasol Mastery');
  assert.deepEqual([shield.values, shield.who, shield.up], [[2000], 's', 1]);
  assert.deepEqual([support.uptimeText(shield), support.sourceText(shield)], ['5 turns, by chance', 'Start of every turn (70% chance): Parasol Mastery']);
  assert.ok(gives('Jiraiya', 'mirage').some(x => x.src.startsWith('start') && x.name === 'Conceal Technique'));
});

test('a break of 0 turns ends with the turn it is used in', () => {
  const [remover] = gives('Aileen', 'break');
  assert.deepEqual([remover.name, remover.values, remover.up, support.uptimeText(remover)], ['Barrier Remover', [0, 80, 0, 0], 1, 'this turn only']);
});

test('LB modifiers for the limit bursts of listed units', () => {
  const limit = x => support.chips(x).map(([text]) => text).find(text => text.startsWith('only'));
  const only = name => gives(name, 'lbmod').filter(x => x.who !== 's').map(x => [x.values[0], limit(x)]);
  assert.deepEqual(only('Blue Sky Belle Fran')[0], [300, 'only limit bursts of Balthier, Fleetfooted Sky Pirate Balthier']);
  assert.deepEqual(only('Determined Dagger')[1], [250, 'only limit bursts of certain units']);
  assert.ok(gives('Supreme Deva Akstar', 'lbmod').filter(x => x.who === 's').every(x => !limit(x)));
});

test('breaks that hit both sides, songs and fields that need an esper', () => {
  const prayer = gives('High Summoner Braska', 'break').find(x => x.name === 'Prayer for a Fleeting World');
  assert.deepEqual([prayer.values, prayer.turns, prayer.who], [[85, 0, 85, 0], 3, 'a']);
  assert.ok(support.chips(prayer).some(([text]) => text === 'hits your allies too'));
  const song = gives('Roy', 'stat').find(x => String(x.values) === '180,180,0,0');
  assert.deepEqual([song.who, song.turns, song.name], ['a', 2, 'Marching Virelay']);
  assert.ok(support.chips(song).some(([text]) => text === 'cannot act meanwhile'));
  const [field] = gives('High Summoner Braska', 'statfield');
  assert.deepEqual([field.values, field.up, support.uptimeText(field)], [[100, 100, 100, 100], 1, '10 turns, after evoking an esper']);
  const rain = gives('Infernal Fire Rain', 'field').flatMap(x => support.chips(x)).map(([text]) => text);
  assert.ok(rain.includes('only physical damage') || rain.includes('only magic damage'));
});

test('every unit counts, whatever its role: healers, attackers and 7-star units mitigate, too', () => {
  const TANKS = Object.entries(store.data.groups).filter(([, name]) => /Tank$/.test(name)).map(([key]) => key);
  const isTank = u => u.c.some(c => TANKS.includes(c));
  const rosa = unit('White Mage of Benediction Rosa'), best = kind => support.matching(rosa, { kind, to: 'a' })[0];
  assert.equal(TANKS.length, 2);
  assert.ok(!isTank(rosa));
  assert.deepEqual(row(best('general')), ['a', 50, 4, 'Shellga']);
  assert.deepEqual(row(best('physical')), ['a', 75, 4, 'Protectga']);
  assert.deepEqual(row(best('magical')), ['a', 75, 4, 'Shellga']);
  assert.ok(isTank(unit('Crimson Knight Rain')));
  assert.ok(gives('Crimson Knight Rain', 'break').length > 0);
  assert.deepEqual(row(gives("Avalanche's Biggs & Wedge", 'general')[0]), ['a', 75, 3, 'Gimme A Bit More Time']); // no Neo Vision form
  const found = support.ranking(store.data.units, { kind: 'general', to: 'at' }).map(x => x.unit);
  assert.ok(found.includes(rosa) && found.includes(unit("Avalanche's Biggs & Wedge")));
  assert.ok(found.filter(u => !isTank(u)).length > found.filter(isTank).length);
});

test('units that have several effects at once', () => {
  const others = support.readOthers('amp:light,break:def:all');
  assert.deepEqual(others, [{ kind: 'amp', part: 'light', to: '', damage: '' }, { kind: 'break', part: 'def', to: 'all', damage: '' }]);
  assert.equal(support.writeOthers(others), 'amp:light,break:def:all');
  assert.equal(support.writeOthers(support.readOthers('nonsense,overdrive,general:light:foe,weapon:great sword,,toString')), 'general,weapon:great sword');
  const units = store.data.units, mitigation = { kind: 'general', to: 'at' }, amplify = { kind: 'amp', i: LIGHT, to: 'at' };
  const names = list => list.map(x => x.unit.n).sort();
  const both = support.ranking(units, mitigation, false, [amplify]), amplifiers = names(support.ranking(units, amplify));
  assert.deepEqual(names(both), names(support.ranking(units, mitigation)).filter(n => amplifiers.includes(n)));
  assert.ok(both.length > 5 && both.length < amplifiers.length);
  const bartz = both.find(x => x.unit.n === 'Journey Seeker Bartz');
  assert.deepEqual([row(bartz.effects[0]), row(bartz.also[0])], [['a', 75, 3, 'Bard: Stamina Song III'], ['a', 200, 4, 'Spellblade Imbue - Light']]);
});

test('ranking: target, element, uptime and version', () => {
  const units = store.data.units.filter(u => u.v), all = support.targets('amp')[''][1];
  const choice = { kind: 'amp', i: LIGHT, to: all, always: false };
  const found = support.ranking(units, choice);
  assert.equal(support.valueOf(found[0].effects[0], LIGHT), 200);
  assert.ok(found.every(x => x.effects.every(e => 'at'.includes(e.who) && e.values[LIGHT] > 0)));
  const always = support.ranking(units, { ...choice, always: true });
  assert.ok(always.length > 10 && always.length < found.length && always.every(x => x.effects.every(e => e.up === 2)));
  assert.equal(always[0].unit.n, 'Journey Seeker Bartz');
  assert.ok(support.ranking(units, { ...choice, to: support.targets('amp').self[1] }).every(x => x.effects.every(e => e.who === 's')));
  const values = found.map(x => support.valueOf(x.effects[0], LIGHT));
  assert.deepEqual(values, values.toSorted((a, b) => b - a));
});

test('killer buffs: race, target, physical and magic damage', () => {
  const killers = name => gives(name, 'killer'), race = name => support.RACES.indexOf(name);
  const texts = x => support.chips(x).map(([text]) => text);
  const told = x => [support.valueOf(x), support.spread('killer', x.values, true), support.targetText(x), support.uptimeText(x)];
  // Esther's charges are named after the race
  for (const [name, of] of [['Human', 'Human'], ['Undead', 'Reaper'], ['Fairy', 'Fairy'], ['Demon', 'Demon']]) {
    const [team, own] = killers('Blade Breaker Esther').filter(x => x.name === `Electron Charge - ${name}`);
    assert.deepEqual([told(team), told(own)], [[200, of, 'all allies', '5 turns, can always be up'], [250, of, 'itself', '5 turns, can always be up']]);
    assert.ok(texts(team).includes('physical and magic'));
  }
  // one ally, only magic
  const [bullet] = killers('Physalis -Neo Vision-');
  assert.deepEqual(told(bullet), [150, 'Demon, Fairy', 'one other ally', '4 turns, 2 times per battle']);
  assert.deepEqual(texts(bullet), ['Base form', 'only magic damage', 'level 110']);
  // only physical; every race: once as race 0 in the tables, once as two effects of six races
  const legends = killers('Wild Rose Firion').find(x => x.name === 'Defeating Legends');
  assert.deepEqual([told(legends), texts(legends)], [[100, 'Beast, Demon, Dragon', 'all allies', '5 turns, can always be up'], ['only physical damage']]);
  assert.equal(support.spread('killer', killers('Noble Dragoon Kain').find(x => x.name === 'Dragoon Soul').values), 'All races 200%');
  assert.equal(support.spread('killer', killers('Ruin Explorer Nora').find(x => x.src === 'attack').values), 'All races 100%');

  const units = ['Wild Rose Firion', 'Blade Breaker Esther', 'Physalis -Neo Vision-'].map(unit);
  const found = (damage, to = 'at') => support.ranking(units, { kind: 'killer', i: race('Demon'), to, damage }).map(x => x.unit.n);
  assert.deepEqual([found(''), found('physical'), found('magic')],
    [['Blade Breaker Esther', 'Wild Rose Firion'], ['Blade Breaker Esther', 'Wild Rose Firion'], ['Blade Breaker Esther']]);
  assert.deepEqual([found('magic', 'oxr'), found('physical', 'oxr')], [['Physalis -Neo Vision-'], []]);
  // passive killers of a unit are no buffs
  assert.ok(unit('Dark Fina') && !killers('Dark Fina').some(x => /Killer\+/.test(x.name)));
  const others = support.readOthers('killer:demon:one:magic,killer:sword:one:fire,amp:light::magic');
  assert.deepEqual(others.map(x => [x.part, x.to, x.damage]), [['demon', 'one', 'magic'], ['', 'one', ''], ['light', '', '']]);
  assert.equal(support.writeOthers(others), 'killer:demon:one:magic,killer::one,amp:light');
});

test('what a party covers', () => {
  const covers = (kind, element, ...names) => {
    const { value, notes } = support.coverage(kind, names.map(unit), element);
    return [value, ...notes.map(([, text]) => text)];
  };
  const [bartz, melissa, tifa] = ['Journey Seeker Bartz', 'Curse of Immunity Melissa', 'Tifa'];
  assert.deepEqual(covers('lbmod', -1, bartz, tifa), [undefined, 'Nobody yet']);
  // one member, one number
  assert.deepEqual(covers('general', -1, bartz, melissa), ['80%', `${melissa}, up 3 of 5 turns`, `Always up: 75%, ${bartz}`]);
  assert.deepEqual(covers('general', -1, 'Diverti')[1], 'Diverti, 1 turn, once per battle, not for itself');
  // stats and elements each from their best member, and what is always up may come from another one
  assert.deepEqual(covers('stat', -1, bartz, melissa), ['500%', 'All stats 500%, up 3 of 6 turns', bartz, `Always up: All stats 320%, ${melissa}`]);
  assert.deepEqual(covers('break', -1, tifa), ['80%', 'DEF 80%, 2 turns, can always be up', tifa, 'only one enemy', 'Nobody for ATK, MAG, SPR']);
  assert.deepEqual(covers('amp', LIGHT, bartz, melissa), ['200%', `${bartz}, 4 turns, can always be up`]);
  // a limit of some stats names them: ATK and MAG on all enemies, DEF and SPR on one
  assert.deepEqual(covers('break', -1, 'Rain'), ['87%', 'ATK, MAG 87%; DEF, SPR 30%, 3 turns, can always be up', 'Rain', 'DEF, SPR: only one enemy']);
  assert.equal(covers('break', -1, 'Nyx').at(-1), 'Always up: DEF 75%; ATK, MAG, SPR 50% (ATK, MAG, SPR: only one enemy)');
  // killers: physical and magic damage by themselves, unless they are the same
  const [firion, esther] = ['Wild Rose Firion', 'Blade Breaker Esther'], races = 'Demon, Human, Fairy, Reaper 200%';
  assert.deepEqual(covers('killer', -1, esther), ['200%', `${races}, 5 turns, can always be up`, esther]);
  assert.deepEqual(covers('killer', -1, firion, esther), ['200%',
    `Physical: ${races}; Beast, Avian, Machina, Dragon, Insect, Stone, Plant 100%, 5 turns, can always be up`, `${firion}, ${esther}`,
    `Magic: ${races}, 5 turns, can always be up`, esther]);
  assert.equal(covers('killer', -1, firion).at(-1), 'Nobody for magic damage');
  assert.deepEqual(covers('killer', -1, tifa), [undefined, 'Nobody yet']);
  // fields of different members do not add up, the parts of one field do
  const note = 'One field at a time: a new one replaces the old one', edward = 'Edward & Alphonse Elric';
  assert.ok(covers('field', LIGHT, bartz, edward).includes(note) && covers('statfield', LIGHT, bartz, edward).includes(note));
  assert.ok(!covers('field', LIGHT, bartz).includes(note) && !covers('ifield', LIGHT, bartz, edward).includes(note));
  assert.ok(support.chips(gives('Haveh', 'stat').find(x => x.name === "Tomte's Tune")).some(([text]) => text === 'on enemies too'));
});

test('what can always be up comes first when asked for, also within a unit', () => {
  const choice = { kind: 'magical', to: 'at' }, abigail = unit('Master Machinist Abigail'), units = store.data.units;
  assert.deepEqual(support.matching(abigail, choice)[0].values, [85]); // the super limit burst, with gaps
  const found = support.ranking(units, choice, true), own = found.find(x => x.unit === abigail);
  assert.deepEqual([own.effects[0].values, own.effects[0].up], [[80], 2]);
  const uptimes = found.map(x => x.effects[0].up);
  assert.deepEqual(uptimes, uptimes.toSorted((a, b) => b - a));
});

test('equal breaks: the one that hits all enemies comes first', () => {
  const [first, second] = support.matching(unit('Yshe'), { kind: 'break', i: 0, to: 'aor' });
  assert.deepEqual([first.values[0], first.who, first.name], [85, 'a', 'Lysande Istapp']);
  assert.deepEqual([second.values[0], second.who, second.name], [85, 'o', 'Full Breakdown']);
});

test('abilities that cast another one, and those that need an esper', () => {
  const level = gives('Hero', 'stat').map(x => [x.name, String(x.values), x.who, support.uptimeText(x)]);
  assert.ok(level.some(x => String(x) === String(['Lvl Up - Warrior', '80,0,0,0', 's', 'until KO, can always be up'])));
  const [shield] = gives('Moon-Guided Paladin Cecil', 'barrier').filter(x => x.who === 's'); // given by a passive itself
  assert.deepEqual([shield.values, shield.name, support.uptimeText(shield)], [[10000000], 'Boost Skill', 'first 4 turns']);
  const siren = gives('Ultimate Power Rain', 'amp').find(x => x.name === 'Bond with Siren');
  assert.deepEqual([siren.values[element('Water')], siren.who, siren.needs], [150, 's', ['Siren equipped']]);
});

test('effects that start later and abilities without charges at the start', () => {
  const buffs = gives('Godrea', 'stat').filter(x => x.name === "Muddle-Head's Premonition" && x.src.startsWith('start')).map(support.uptimeText);
  assert.ok(buffs.includes('turn 4 only') && buffs.includes('turns 6 to 10'));
  const power = gives('Jasper Unbound', 'stat').find(x => x.name === 'Pep Power');
  assert.equal(support.uptimeText(power), 'from turn 6 on');
  const vengeance = support.supportOf(unit('Wylk')).filter(x => x.name === 'Vengeance Against the Draconaught');
  assert.ok(vengeance.length > 0 && vengeance.every(x => support.chips(x).some(([text]) => text === 'not on turn 1')));
});

test('wording', () => {
  assert.equal(support.spread('break', [89, 90, 89, 89]), 'DEF 90%; ATK, MAG, SPR 89%');
  assert.equal(support.spread('weapon', Array(16).fill(25).with(3, 40)), 'Katana 40%; all others 25%');
  assert.equal(support.spread('imperil', Array(8).fill(130)), 'All elements 130%');
  assert.deepEqual(['stat', 'lbmod', 'mirage', 'barrier'].map(k => support.amount(k, 10000)), ['10,000%', '+10,000', '10000 hits', '10,000 HP']);
  const base = { src: 'ability', turns: 3, up: 1, cd: 5, uses: 0, forms: 1, shift: null };
  assert.equal(support.uptimeText({ ...base, uses: 1 }), '3 turns, once per battle');
  assert.equal(support.uptimeText({ ...base, up: 2, cd: 1 }), '3 turns, can always be up');
  assert.equal(support.uptimeText({ ...base, src: 'start' }), 'first 3 turns');
  assert.equal(support.uptimeText({ ...base, src: 'start', turns: 99 }), 'the whole battle');
  assert.equal(support.sourceText({ src: 'hit by magic 30%', name: 'Revenge' }), 'When hit by a magic attack (30% chance): Revenge');
});

test('every entry can be shown', () => {
  for (const u of store.data.units) {
    for (const x of support.supportOf(u)) {
      const size = support.namesOf(x.kind).length || 1;
      assert.ok(x.values.length === size && Math.max(...x.values) > 0 && x.turns >= 0, `${u.n}: ${x.name}`);
      const text = [support.amount(x.kind, support.valueOf(x)), support.uptimeText(x), support.targetText(x), support.sourceText(x), ...support.chips(x).flat()].join('|');
      assert.doesNotMatch(text, /undefined|NaN|\|\||null/, `${u.n}: ${text}`);
    }
  }
});

test('the address keeps kind, element and filters, and links to the old Fields page still work', () => {
  assert.equal(store.link('support', { k: 'amp', e: 'light', from: 'gl', to: 'one', up: '1' }), '#/support?e=light&from=gl&k=amp&to=one&up=1');
  for (const [old, kind] of [['fields', 'field'], ['fields?tab=overdrives', 'overdrive'], ['fields?tab=imperil', 'ifield'], ['fields?tab=resist&e=dark', 'imperil']]) {
    location.hash = `#/${old}`;
    store.start(() => {});
    assert.deepEqual([store.state.path, store.state.k, store.state.tab], ['support', kind, undefined]);
  }
  assert.equal(store.state.e, 'dark');
});
