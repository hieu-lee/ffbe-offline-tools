import { link } from '../store.js';
import { h, title } from '../ui.js';

const SHEET = 'https://docs.google.com/spreadsheets/d/14g8sRgeXqfHYbm7iCSFgqH9_ZmNSICV0o5iBB9KcUSQ/edit?gid=944290158#gid=944290158';

const list = items => h('ul', null, items.map(i => h('li', null, i)));

export default () => ({
  node: h('div', { class: 'prose' },
    h('h1', { tabindex: -1 }, 'About the numbers'),
    h('section', { class: 'panel' }, title('What comes from the game'), list([
      'Everything about a unit is read from the data tables of FFBE Offline: names, elements, categories, stats, limit burst, own buffs, leader skills, fields, imperils and overdrives.',
      'The site covers every Neo Vision unit you can get in FFBE Offline, and older 7-star units (7★) that give a buff, a protection, a break or a leader skill, with their values in FFBE Offline. Only Neo Vision units are in the damage ranking. “GL” are the units that were released in the Global version, “JP” all others. A GL unit can have a Neo Vision+ version here that Global never got, such as Richt.',
      'Units are fully raised: highest level and limit burst level, all pots, EX3, EX bonus and all ability enhancements. A Neo Vision unit that also has a Neo Vision+ version is listed as that version.',
      'The number is for the stronger Brave Shift form. Buffs from both forms count, because they stay when the unit shifts.',
    ])),
    h('section', { class: 'panel' }, title('Who gives what'), list([
      'The Support page lists every buff, protection and break of every unit, whatever its role, for both of its forms. Upgraded abilities replace the basic ones and limit bursts are at their highest level.',
      '“Can always be up” means that the effect lasts at least as long as the unit has to wait before it can use it again. A limit burst counts as ready every turn, so you have to fill its gauge every turn. The turns that other abilities in front of it take (“after …”) are not counted.',
      'Effects of gear, cards and espers are not listed, apart from abilities of the unit that need its own trust gear or a certain esper. Abilities that pick one of several effects at random and abilities lent to other units are left out. An effect that only comes up with some chance says so. Entries that another one of the same unit beats in every way are hidden.',
      'A super limit burst form only lasts for that limit burst, so only its limit burst is listed.',
    ])),
    h('section', { class: 'panel' }, title('What is assumed'), list([
      'Every unit gets the same party support, the same gear and the same enemy. You can change all of it under “Party support, gear and enemy”.',
      'Gear and passives reach the caps of the game: +400% on the main stat (+600% for Neo Vision+), +300% limit burst damage, +300% killers and, for evocation, +300% evoke magic and evoke damage. The weapon is two-handed.',
      'Every boost is up at once, as it can be within the first five turns. The game adds up all limit burst boosts; the site takes it that a boost replaces an older one of the same kind.',
      'Elemental amplify counts for the element the limit burst deals, which is not always the element of the unit. A physical limit burst without an element takes that of the weapon, so any amplify can work; a magic one without an element gets none.',
      'Only limit bursts are ranked, not abilities. Morale, Mania Mode, killers against single races and the elemental resistance of the enemy are left out.',
      'A limit burst has no number when part of it scales with ATK and MAG at once or with HP or MP, deals fixed damage, drains, defeats at once, or is made against one race.',
    ])),
    h('section', { class: 'panel' }, title('Sources and credit'),
      h('p', null, 'The damage formulas are those of the ', h('a', { href: SHEET, rel: 'noreferrer' }, 'community damage spreadsheet'),
        '. They are ported one to one and tested against every result in it. Thank you to its author and to everyone who tested units for it.'),
      h('p', null, 'Which units Global had comes from the ', h('a', { href: 'https://exvius.fandom.com/wiki/Unit_List', rel: 'noreferrer' }, 'unit list of the Exvius Wiki'), '.'),
      h('p', null, 'This is a non-commercial fan project. It is not made or endorsed by Square Enix or gumi. FINAL FANTASY BRAVE EXVIUS, its art and its names belong to Square Enix, gumi and their partners.'),
      h('p', null, 'The site sets no cookies, tracks nobody and loads nothing from other hosts. ',
        h('a', { href: 'https://github.com/hieu-lee/ffbe-offline-tools', rel: 'noreferrer' }, 'Source code and issue tracker on GitHub'), '.')),
    h('p', null, h('a', { class: 'button', href: link('team') }, 'Build your team'))),
});
