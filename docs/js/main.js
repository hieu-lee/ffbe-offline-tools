// Router: "#/team", "#/unit/<name>", ... Each page returns { node, update }; update runs whenever the state changes.
import { data, find, link, load, search, start, state, unitLink } from './store.js';
import { reveal } from './ui.js';

const PAGES = ['team', 'damage', 'leaders', 'fields', 'calculator', 'about', 'unit'];
const SITE = 'FFBE Offline Tools';
const main = document.querySelector('main');
const nav = [...document.querySelectorAll('[data-page]')];
const lookup = document.querySelector('#lookup');
let wanted, shown, page; // the path asked for; the path and page on screen
let party = {}; // the last one built, for the way back to the team page
let left = []; // the last pages, each with its place, so that Back finds them as they were
let forward = false; // a link was followed; otherwise the visitor went back or forward
history.scrollRestoration = 'manual';

async function show() {
  const name = state.path.split('/')[0], followed = forward;
  forward = false;
  if (state.path !== wanted) {
    if (page) left = [...left.filter(x => x.path !== shown), { path: shown, page, y: scrollY, focus: document.activeElement }].slice(-5);
    const first = !page, back = !followed && left.find(x => x.path === state.path);
    const path = wanted = state.path;
    const { default: create } = await import(`./pages/${PAGES.includes(name) ? name : 'team'}.js`);
    if (path !== wanted) return; // a faster click won
    shown = path;
    page = back ? back.page : create();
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
  if (name === 'team') party = { e: state.e, c: state.c, from: state.from, t: state.t };
  for (const a of nav) {
    const same = a.dataset.page === 'team' && party.e === state.e && party.c === state.c && party.from === state.from;
    a.href = link(a.dataset.page, same ? { t: party.t } : {});
    if (a.dataset.page === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

/** Unit search in the header. The suggestions are built the first time someone uses it. */
lookup.addEventListener('focus', () => {
  if (lookup.list.children.length || !data) return;
  lookup.list.append(...data.units.map(u => {
    const option = document.createElement('option');
    option.value = u.n;
    option.label = u.s?.length ? [u.n, ...u.s].join(', ') : ''; // Firefox shows only the label
    return option;
  }));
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
load().then(() => start(() => show().catch(failed))).catch(failed);
