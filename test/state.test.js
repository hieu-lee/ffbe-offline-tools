// The state that lives in the address, and the lookups pages do on the loaded data. The browser globals are stubs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DEFAULTS } from '../docs/js/calc.js';

const json = readFileSync(new URL('../docs/data.json', import.meta.url), 'utf8');
const handlers = {};
globalThis.fetch = async () => ({ ok: true, json: async () => JSON.parse(json) });
globalThis.addEventListener = (type, handler) => { handlers[type] = handler; };
globalThis.location = { hash: '' };
globalThis.history = { replaceState: (_, __, hash) => { location.hash = hash; } };

const store = await import('../docs/js/store.js');
const { parse, write } = await import('../docs/js/pages/calculator.js');
await store.load();
store.start(() => {});

const go = hash => {
  location.hash = hash;
  handlers.hashchange();
  return store.state;
};
const click = () => handlers.click({ target: { closest: () => ({}) } });

test('a shared address restores filters and settings; nonsense is ignored', () => {
  go('#/damage?e=dark&c=royal&set=leader:2000,defence:3300000&q=rain');
  assert.deepEqual([store.state.path, store.elementIndex(), store.state.c, store.state.q], ['damage', 7, 'royal', 'rain']);
  assert.deepEqual(store.setup(), { ...DEFAULTS, leader: 2000, defence: 3300000 });
  assert.ok(store.dealers().length > 5 && store.dealers().every(u => u.e.includes(7) && u.c.includes('royal')));
  assert.equal(store.link('leaders'), '#/leaders?e=dark&c=royal&set=leader:2000,defence:3300000');
  assert.equal(store.link('team', { e: '', c: '', set: '' }), '#/team');
  go('#/damage?e=bogus&c=toString&set=leader:-5,nope:3,buff');
  assert.deepEqual([store.state.e, store.state.c, store.setup()], ['', '', DEFAULTS]);
  assert.equal(go('').path, 'team');
});

test('the version filter reaches everything that is ranked or recommended', () => {
  const versions = () => new Set([...store.dealers(), ...['leaders', 'overdrives'].flatMap(k => store.roster()[k].map(x => x.unit)), ...store.roster().amplify].map(u => u.jp));
  go('#/team');
  assert.deepEqual(versions(), new Set([undefined, 1]));
  go('#/team?from=gl');
  assert.deepEqual(versions(), new Set([undefined]));
  assert.equal(store.link('damage'), '#/damage?from=gl');
  go('#/team?from=jp');
  assert.deepEqual(versions(), new Set([1]));
  assert.equal(go('#/team?from=toString').from, '');
});

test('a change reaches the address before a click leaves the page', () => {
  go('#/damage');
  store.set({ q: 'björn & co', e: 'fire' });
  assert.equal(location.hash, '#/damage');
  click();
  assert.equal(location.hash, `#/damage?e=fire&q=${encodeURIComponent('björn & co')}`);
  assert.equal(go(location.hash).q, 'björn & co');
});

test('units are found by game name and by the short names of the sheet', () => {
  const { units } = store.data;
  assert.equal(store.find(units, 'kukuri').n, 'Kukuri');
  assert.equal(store.find(units, 'V.C.Z. ace').n, 'Vermilion Class Zero Ace');
  assert.equal(store.find(units, 'rain'), units.find(u => u.n === 'Rain'));
  assert.equal(store.find(units, 'rotln'), undefined); // four units
  assert.equal(store.search(units, 'rotln lasswell').length, 1);
  assert.equal(store.search(units, '').length, units.length);
  assert.equal(new Set(units.map(u => u.slug)).size, units.length);
});

test('the leader for every unit is kept, with no condition', () => {
  assert.ok(store.roster().leaders.some(l => l.keys.length === 0 && l.value === 1200));
});

test('calculator units survive the address', () => {
  go('#/calculator');
  const kukuri = store.find(store.data.units, 'Kukuri').id;
  assert.equal(write(parse(kukuri)), kukuri);
  const changed = parse(`${kukuri}!lb=900!single=1!type=magical`);
  assert.deepEqual([changed.values.lb, changed.values.single, changed.values.type], [900, 1, 'magical']);
  assert.deepEqual(parse(write(changed)), changed);
  assert.equal(parse('custom!name=My Rain!lb=x').values.name, 'My Rain');
  assert.equal(parse('nobody'), null);
});

test('calculator links distinguish ordinary amplification from an elemental field', () => {
  go('#/calculator');
  const kall = parse('100038907');
  assert.equal(kall.values.type, 'fixedHybrid');
  assert.deepEqual(parse(write(kall)), kall);
  const id = '100040007';
  const old = parse(id + '!amplify=170');
  assert.deepEqual([old.values.amplify, old.values.field], [170, 0]);
  assert.deepEqual(parse(write(old)), old);
  const edited = parse(id + '!field=70!amplify=200');
  assert.deepEqual([edited.values.amplify, edited.values.field], [200, 70]);
  assert.deepEqual(parse(write(edited)), edited);
  const changed = parse(id);
  changed.values.amplify = 123;
  assert.deepEqual(parse(write(changed)), changed);
});
