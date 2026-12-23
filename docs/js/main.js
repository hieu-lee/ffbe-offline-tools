// Router: "#/team", "#/unit/<name>", ... Each page returns { node, update }; update runs whenever the state changes.
import { data, find, keepParty, link, load, search, start, state, unitLink } from './store.js';
import { fillNames, reveal } from './ui.js';

const PAGES = ['team', 'damage', 'leaders', 'support', 'calculator', 'about', 'unit'];
const SITE = 'FFBE Offline Tools';
const main = document.querySelector('main');
const nav = [...document.querySelectorAll('[data-page]')];
const lookup = document.querySelector('#lookup');
let wanted, shown, page; // the path asked for; the path and page on screen
let party = {}; // the last one built, for the way back to the team page
let left = []; // the last pages, each with its place, so that Back finds them as they were
let forward = false; // a link was followed; otherwise the visitor went back or forward
history.scrollRestoration = 'manual';

async function show(navigated) {
  const name = state.path.split('/')[0], followed = forward;
  forward = false;
  if (keepParty(navigated, followed, shown)) return; // that changed the state, and so came here again
  if (state.path !== wanted) {
    if (page) left = [...left.filter(x => x.path !== shown), { path: shown, page, y: scrollY, focus: document.activeElement }].slice(-5);
    const first = !page, back = !followed && left.find(x => x.path === state.path);
    const path = wanted = state.path;
    const { default: create } = await import(`./pages/${PAGES.includes(name) ? name : 'team'}.js`);
    const created = back ? back.page : await create();
    if (path !== wanted) return; // a faster click won
    shown = path;
    page = created;
    page.update?.();
    main.replaceChildren(page.node);
    reveal(main);
    const heading = main.querySelector('h1');
    document.title = name === 'team' ? SITE : `${heading.textContent} | ${SITE}`;
    if (!first) {
      scrollTo(0, back ? back.y : 0);
      (back && back.focus.isConnected ? back.focus : heading).focus({ preventScroll: true });
    }
  } else {
    page?.update?.();
  }
  if (name === 'team' || name === 'support' && state.t) party = { e: state.e, c: state.c, from: state.from, t: state.t };
  for (const a of nav) {
    const same = party.e === state.e && party.c === state.c && party.from === state.from;
    a.href = link(a.dataset.page, ['team', 'support'].includes(a.dataset.page) ? { t: same && party.t || '' } : {});
    if (a.dataset.page === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

/** Unit search in the header. The suggestions are built the first time someone uses it. */
lookup.addEventListener('focus', () => {
  if (!data) return;
  fillNames(lookup.list, data.units);
});
addEventListener('click', event => {
  const a = event.target.closest?.('a[href^="#/"]');
  if (a && !event.ctrlKey && !event.metaKey && !event.shiftKey) forward = a.hash !== location.hash;
}, true);
const go = hash => {
  forward = hash !== location.hash; // the same address again changes nothing
  location.hash = hash;
};
const open = unit => {
  lookup.value = '';
  go(unitLink(unit));
};
lookup.addEventListener('change', () => {
  const unit = data?.units.find(u => u.n === lookup.value); // picked from the suggestions
  if (unit) open(unit);
});
lookup.form.addEventListener('submit', event => {
  event.preventDefault();
  const name = lookup.value.trim();
  if (!name || !data) return;
  const unit = find(data.units, name) ?? (search(data.dealers, name).length ? null : search(data.units, name)[0]);
  if (unit) open(unit);
  else go(link('damage', { q: name, e: '', c: '', from: '' }));
});

// The address belongs to the router, so the skip link moves the focus itself.
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
});

const failed = error => {
  main.textContent = 'This page did not load. Check your connection and reload.';
  throw error;
};
load().then(() => start(navigated => show(navigated).catch(failed))).catch(failed);
