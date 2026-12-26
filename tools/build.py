"""Build docs/data.json and docs/img from the game's decoded tables and art packs, and test/expected.json from the sheet.

usage: python3 tools/build.py <folder with mst_decoded/ and text_decoded/> <folder with .cpk packs> <sheet.xlsx>
"""
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import art
import burst
import sheet
import support
from game import CATEGORY, GROUP, IS_SHIFT, RARITY, SERIES, UNIT_ID, VISION, Game

ROOT = Path(__file__).parent.parent
ELEMENTS = ['Fire', 'Ice', 'Lightning', 'Water', 'Wind', 'Earth', 'Light', 'Dark']
DAMAGE = ['mod', 'boost', 'stat', 'base', 'flat', 'level', 'plus', 'lb', 'killer', 'buff', 'focus', 'imperil', 'evocation', 'evoke', 'shift',
          'skill', 'twice', 'mp', 'jump', 'second', 'base2', 'flat2', 'buff2', 'focus2']


NOT_OBTAINABLE = {'347000107'}  # Aya Brea (Fire): in the tables, but no summon, event, mission or story gives this unit


def dump(value, path):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')


def best_forms(game):
    """[(base form, all forms)] per unit: the Neo Vision+ version where there is one, else Neo Vision, else 7 stars."""
    groups = defaultdict(list)
    for u in game.units.values():
        if u[RARITY] == '7' and u[UNIT_ID][:4] not in ('7000', '8000') and u[GROUP] not in NOT_OBTAINABLE:  # guests of the story
            groups[u[GROUP] if u[GROUP] != '0' else u[UNIT_ID]].append(u)
    best = {}
    for forms in groups.values():
        base = next((u for u in forms if u[IS_SHIFT] != '1'), forms[0])
        old = best.get(base[SERIES])
        if not old or int(base[VISION] or 0) > int(old[0][VISION] or 0):
            best[base[SERIES]] = base, forms
    return best.values()


def highest(lists):
    return [max(x) for x in zip(*lists)]


def describe(game, base, forms):
    """Site data of one unit."""
    keys = game.categories(base[CATEGORY].split(','))
    vision = int(base[VISION] or 0)
    out = {'id': base[UNIT_ID], 'n': game.names[base[UNIT_ID]], 'v': vision,
           'e': sorted(int(k[1]) for k in keys if re.fullmatch(r'e\d', k)), 'c': [k for k in keys if not re.fullmatch(r'e\d', k)]}
    hits = []
    for form in forms if vision else []:
        for d in burst.attacks(game, form, next((f for f in forms if f is not form), None)):
            values = [d.get(k, 0) for k in DAMAGE]
            while not values[-1]:
                values.pop()
            hits.append({'v': values, 'a': d['amplify'], 'b': d['name']})
            if d['attack_class'] != '1':
                hits[-1]['t'] = int(d['attack_class'])  # absent for physical, 2 magic, 3 hybrid, 4 fixed (including evocation)
            if d['elements'] is not None:
                hits[-1]['e'] = d['elements']  # missing: the weapon decides
    if hits:
        out['d'] = hits  # the site takes the strongest one
    leader = {}
    for form in forms:
        for keys, value in game.leader(form):
            key = '&'.join(sorted(keys))
            leader[key] = max(leader.get(key, 0), value)
    fields = [game.field_effects(f) for f in forms]
    physical, magic = (highest([f[kind] for f in fields]) for kind in ('10', '11'))
    overdrive = {}
    for form in forms:
        for g, kind, value, alone in game.overdrive(form):
            overdrive[g, kind, alone] = max(overdrive.get((g, kind, alone), 0), value)
    gives = {
        'l': [[k, v] for k, v in leader.items()],
        'fa': highest([physical, magic]),
        'fi': highest([f['imperil'] for f in fields]),
        'o': [[g, kind, v, int(alone)] for (g, kind, alone), v in overdrive.items()],
    }
    for k, v in gives.items():
        if any(v):
            out[k] = [int(x) if isinstance(x, float) else x for x in v]
    if any(physical) != any(magic):
        out['fo'] = 'physical' if any(physical) else 'magic'  # the amplify field helps only this kind of damage
    return out


def support_data(game, entries_of_unit):
    """docs/support.json, which only the pages that need it load. Texts that repeat are numbers into `texts`."""
    texts, units = {}, {}

    def text(s):
        return texts.setdefault(s, len(texts))

    for uid, (forms, found) in entries_of_unit.items():
        entries = []
        for kind, who, values, turns, up, use, source, name, form, needs, notes, top in found:
            same = {v for v in values if v}
            if len(values) > 4 and len(same) == 1:  # one value for some of the elements, weapons or races: [bits, value]
                values = [sum(1 << i for i, v in enumerate(values) if v), same.pop()]
            e = [support.KINDS.index(kind), who, values, turns, up, use, text(source), text(name), form, [*map(text, needs)], [*map(text, notes)], top]
            while e[-1] in (0, []):
                e.pop()
            entries.append(e)
        shift = next((game.shifts[f[support.SHIFT]] for f in forms if f[IS_SHIFT] == '1' and f[support.SHIFT] in game.shifts), None)
        units[uid] = [shift and [shift[0], *shift[1][:3]], entries]
    return {'kinds': support.KINDS, 'texts': list(texts), 'units': units}


def rename(units):
    """Tell namesakes apart: older units by their rarity, others by element."""
    count = Counter(u['n'] for u in units)
    for u in units:
        if count[u['n']] > 1 and not u['v']:
            u['n'] += ' (7★)'
    count = Counter(u['n'] for u in units)
    for u in units:
        if count[u['n']] > 1:
            u['n'] += f" ({', '.join(ELEMENTS[e] for e in u['e']) or 'no element'})"
    seen = Counter()
    for u in units:
        seen[u['n']] += 1
        if seen[u['n']] > 1:
            u['n'] += f" {seen[u['n']]}"


def main(tables, packs, xlsx):
    game = Game(tables)
    units, forms_of, entries_of_unit = [], {}, {}
    had_global = set(json.loads((ROOT / 'tools/global_units.json').read_text()))
    for base, forms in best_forms(game):
        u, found = describe(game, base, forms), support.support(game, forms)
        if u['v'] or u.get('l') or found:  # the others do nothing the site is about
            if base[UNIT_ID][:7] not in had_global:  # an id is a unit (7 digits), then its form and rarity
                u['jp'] = 1
            units.append(u)
            forms_of[base[SERIES]] = u
            entries_of_unit[u['id']] = forms, found
    rename(units)
    for uid, names in json.loads((ROOT / 'tools/sheet_names.json').read_text()).items():
        form = game.units[uid]
        u = forms_of.get(game.units.get(form[GROUP], form)[SERIES])
        if u:  # short names players know from the spreadsheet, for the search
            names = [re.sub(r'^NVA?\+? | \(.*?\).*$| NVA$', '', s) for s in names]
            u['s'] = [n for n in dict.fromkeys(names) if n != u['n']]
    units.sort(key=lambda u: u['id'])
    sizes = art.export(list(Path(packs).rglob('*.cpk')), [u['id'] for u in units], ROOT / 'docs/img')
    for u in units:
        u['z'] = sizes[u['id']]
    used = {k for u in units for k in u['c']}
    groups = {k: re.sub(r' \(JP\)$', '', game.group_names[k[1:]]) for k in sorted(used) if k[1:] in game.group_names}
    dump({'values': DAMAGE, 'units': units, 'groups': groups}, ROOT / 'docs/data.json')
    dump(support_data(game, entries_of_unit), ROOT / 'docs/support.json')
    dump(sheet.expected(xlsx), ROOT / 'test/expected.json')
    print(len(units), 'units,', sum('d' in u for u in units), 'with a damage number')


if __name__ == '__main__':
    main(*sys.argv[1:])
