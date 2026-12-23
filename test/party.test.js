// The party on its way through Team, Support and the history of the browser, with a small stand-in for that history.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const json = readFileSync(new URL('../docs/data.json', import.meta.url), 'utf8');
const handlers = {};
let steps, at, followed, shown;
globalThis.fetch = async () => ({ ok: true, json: async () => JSON.parse(json) });
globalThis.addEventListener = (type, handler) => { handlers[type] = handler; };
globalThis.location = { get hash() { return steps[at].hash; } };
globalThis.history = {
  get state() { return steps[at].state; },
  replaceState(state, _, hash) { steps[at] = { state, hash }; },
};
const store = await import('../docs/js/store.js');
await store.load();

/** What main.js does with every change. */
const show = navigated => {
  const link = followed;
  followed = false;
  if (!store.keepParty(navigated, link, shown)) shown = store.state.path;
};
const open = hash => {
  [steps, at, followed, shown] = [[{ hash, state: null }], 0, false, undefined];
  store.start(show);
};
const save = () => handlers.click({ target: { closest: () => ({}) } });
const follow = hash => {
  save();
  steps = [...steps.slice(0, ++at), { hash, state: null }];
  followed = true;
  handlers.hashchange();
};
const go = by => {
  save();
  at += by;
  handlers.hashchange();
  return store.state.t ?? '';
};
const change = t => store.set({ t });

test('units added on Support are still there after Back, and those removed on Team stay away after Forward', () => {
  open('#/team?e=light');
  follow('#/support?e=light&k=lbmod&t=1,2,3'); // a line of the suggested party takes that along
  change('1,2,3,4');
  assert.equal(go(-1), '1,2,3,4');
  save();
  assert.equal(location.hash, '#/team?e=light&t=1,2,3,4');
  change('2,3,4');
  assert.equal(go(1), '2,3,4');
});

test('a page in between changes nothing', () => {
  open('#/team?t=1,2');
  follow('#/support?k=amp&t=1,2');
  follow('#/unit/rain');
  go(-1);
  change('1,2,3');
  assert.equal(go(-1), '1,2,3');
});

test('another element asks for another party; the earlier step keeps its own', () => {
  open('#/team?e=light');
  follow('#/damage?e=light');
  store.set({ e: 'fire' });
  follow('#/team?e=fire');
  change('7,8');
  assert.deepEqual([go(-1), store.state.path, go(-1), store.state.e], ['', 'damage', '', 'light']);

  open('#/team?e=light&t=1,2');
  follow('#/support?e=light&k=amp&t=1,2');
  follow('#/team?e=light&t=1,2');
  store.set({ e: 'dark', t: '' });
  change('5');
  assert.equal(go(-1), '1,2');
});

test('two steps on Support share their party', () => {
  open('#/support?k=amp&t=1');
  follow('#/support?t=1');
  change('1,2');
  assert.deepEqual([go(-1), store.state.k], ['1,2', 'amp']);
});
