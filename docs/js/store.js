// The data, the state that lives in the URL, and lookups over both.
import { DEFAULTS } from './calc.js';

export const ELEMENTS = ['Fire', 'Ice', 'Lightning', 'Water', 'Wind', 'Earth', 'Light', 'Dark'];

/** key: [short name, full name in the game] */
export const CATEGORIES = {
  crystal: ['Crystal', 'Blessing of the Crystals'],
  rebel: ['Rebellion', 'The Rebellion'],
  evoke: ['Evocation', 'Evocation'],
  gather: ['Gathering', 'The Gathering'],
  royal: ['Royal Arms', 'Royal Arms'],
  guard: ['Guardians', 'The Guardians'],
  elite: ['Elite Soldiers', 'Elite Soldiers'],
  chaos: ['Chaos', 'Harbingers of Chaos'],
  savior: ['Saviors', 'The Saviors'],
  flower: ['Flowers', 'Flowers of the Battlefield'],
  sword: ['Swords', "Those Who Walk the Sword's Path"],
  transcendent: ['Transcendent', 'The Transcendent'],
  anniversary: ['Anniversary', 'Anniversary'],
  clash: ['Clash', 'Clash of Wills'],
};

/** Which units the site ranks and recommends: all of them, or those of one version of the old game. */
export const VERSIONS = {
  '': { text: 'All', title: 'All: GL and JP units', has: () => true },
  gl: { text: 'GL', title: 'GL: units the Global version had', has: unit => !unit.jp },
  jp: { text: 'JP', title: 'JP: units that Global never got', has: unit => unit.jp },
};

/** units, dealers (those with a damage number) and groups ({ id: name } of the smaller categories) */
export let data;

export async function load() {
  const response = await fetch('data.json');
  if (!response.ok) throw new Error(`data.json: ${response.status}`);
  const { units, groups } = await response.json();
  for (const unit of units) {
    unit.slug = plain(unit.n).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    unit.search = plain([unit.n, ...unit.s ?? []].join(' '));
  }
  data = {
    units, groups,
    dealers: units.filter(u => u.d),
  };
}

const rosters = {};

/** Units of the chosen version and their support as flat lists. */
export function roster() {
  return rosters[state.from] ??= lists(data.units.filter(VERSIONS[state.from].has));
}

function lists(units) {
  return {
    units,
    dealers: units.filter(u => u.d),
    leaders: units.flatMap(unit => (unit.l ?? []).map(([keys, value]) => ({ unit, keys: keys ? keys.split('&') : [], value }))),
    overdrives: units.flatMap(unit => (unit.o ?? []).filter(o => !o[3]).map(([key, kind, value]) => ({ unit, keys: [key], kind, value }))),
    amplify: units.filter(u => u.fa), imperil: units.filter(u => u.fi),
  };
}

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f']/g, '').toLowerCase();

/** Units whose names or sheet names contain every typed word. */
export function search(units, query) {
  const words = plain(query).trim().split(/\s+/);
  return units.filter(unit => words.every(word => unit.search.includes(word)));
}

/** The unit a typed name means: the exact name in any spelling, else the only one that fits. */
export function find(units, name) {
  const found = search(units, name);
  return units.find(u => plain(u.n) === plain(name.trim())) ?? (found.length === 1 ? found[0] : undefined);
}

// ---------- state <-> URL ----------

const shared = { e: '', c: '', from: '', set: '' };
export let state = { path: 'team', ...shared };
let listener = () => {};

/** Text of a "#/path?..." link. Keeps filters and settings unless `extra` says otherwise. */
export function link(path, extra = {}) {
  const params = { e: state.e, c: state.c, from: state.from, set: state.set, ...extra };
  const query = Object.entries(params).filter(([, v]) => v !== '' && v != null)
    .map(([k, v]) => `${k}=${encodeURIComponent(v).replaceAll('%2C', ',').replaceAll('%3A', ':')}`);
  return `#/${path}${query.length ? `?${query.join('&')}` : ''}`;
}

const OLD_TABS = { imperil: 'ifield', resist: 'imperil', overdrives: 'overdrive', stats: 'statfield' };

function read() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const next = { path: path || 'team', ...shared, ...Object.fromEntries(new URLSearchParams(query)) };
  if (next.path === 'fields') { // the page that Support took the place of
    next.path = 'support';
    next.k = OLD_TABS[next.tab] ?? 'field';
    delete next.tab;
  }
  if (!ELEMENTS.some(e => e.toLowerCase() === next.e)) next.e = '';
  if (!Object.hasOwn(CATEGORIES, next.c) && !Object.hasOwn(data.groups, next.c)) next.c = '';
  if (!Object.hasOwn(VERSIONS, next.from)) next.from = '';
  return next;
}

/** `onChange` gets true when the visitor went to another address, by a link or through the history. */
export function start(onChange) {
  listener = onChange;
  addEventListener('hashchange', () => {
    state = read();
    listener(true);
  });
  // Write a pending change into the page's own history entry before a click leaves it, so that Back finds it.
  addEventListener('click', event => {
    if (saving && event.target.closest?.('a')) save();
  }, true);
  state = read();
  listener(true);
}

let saving = 0;

/** Change part of the state in place: the view updates now, the address bar a moment later. */
export function set(change) {
  state = { ...state, ...change };
  listener();
  clearTimeout(saving);
  saving = setTimeout(save, 250);
}

function save() {
  clearTimeout(saving);
  saving = 0;
  const { path, ...rest } = state;
  history.replaceState(history.state, '', link(path, rest)); // the state is that of keepParty
}

// ---------- the party ----------

const parties = new Map(); // id: { units, filters } of a party as it is now
let current; // the id of the party on screen

/** Every step of the history on Team or Support remembers the id of its party, so going back or forward shows that party as it is now, not
 *  as it was at that step. `shown`: the page the visitor comes from. True when the step was behind and the state has changed. */
export function keepParty(navigated, followed, shown) {
  const units = state.t ?? '', filters = [state.e, state.c, state.from].join();
  if (state.path !== 'team' && !(state.path === 'support' && units)) return false;
  let id = navigated && followed ? current : history.state?.party;
  const party = parties.get(id);
  if (navigated && !followed) { // through the history, or the first page
    if (party && party.units !== units) {
      set({ t: party.units });
      return true;
    }
  } else if (party) {
    // The team page suggests a party until the visitor chooses one ('' until then); a link from there can take the suggested one along.
    const same = units ? !followed || units === party.units || !party.units && shown === 'team' : !party.units && filters === party.filters;
    if (!same) id = undefined;
  }
  id ??= `${Date.now()}-${Math.random()}`;
  parties.set(current = id, { units, filters });
  if (history.state?.party !== id) history.replaceState({ party: id }, '', location.hash);
  return false;
}

// ---------- lookups ----------

export const elementIndex = () => ELEMENTS.findIndex(e => e.toLowerCase() === state.e);

/** Party, gear and enemy settings: the defaults plus what "set=leader:1500,defence:3300000" changes. */
export function setup() {
  const out = { ...DEFAULTS };
  for (const part of state.set.split(',')) {
    const [key, value] = part.split(':');
    if (Object.hasOwn(DEFAULTS, key) && value && Number(value) >= 0) out[key] = Number(value);
  }
  return out;
}

export const unitLink = (unit, extra) => link(`unit/${unit.slug}`, extra);

export const keyName = key => /^e\d$/.test(key) ? ELEMENTS[key[1]] : CATEGORIES[key]?.[0] ?? data.groups[key];

/** The chosen element, if the unit has it: then its number is the one for a team of that element. */
export const elementFor = unit => unit.e.includes(elementIndex()) ? elementIndex() : -1;

/** Damage dealers that pass the filters. */
export function dealers() {
  const e = elementIndex();
  return roster().dealers.filter(u => (e < 0 || u.e.includes(e)) && (!state.c || u.c.includes(state.c)));
}
