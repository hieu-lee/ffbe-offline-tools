"""Build docs/data.json and docs/img from the game's decoded tables and art packs, and test/expected.json from the sheet.

usage: python3 tools/build.py <folder with mst_decoded/ and text_decoded/> <folder with .cpk packs> <sheet.xlsx>
"""
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import art
import sheet
from game import CATEGORY, GROUP, IS_SHIFT, RARITY, SERIES, UNIT_ID, VISION, Game

ROOT = Path(__file__).parent.parent
ELEMENTS = ['Fire', 'Ice', 'Lightning', 'Water', 'Wind', 'Earth', 'Light', 'Dark']
DAMAGE = ['mod', 'boost', 'stat', 'base', 'flat', 'level', 'plus', 'lb', 'killer', 'buff', 'focus', 'imperil', 'evocation', 'evoke', 'shift']


NOT_OBTAINABLE = {'347000107'}  # Aya Brea (Fire): in the tables, but no summon, event, mission or story gives this unit


def dump(value, path):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')


def best_forms(game):
    """[(base form, all forms)] per unit: the Neo Vision+ version where there is one, else Neo Vision, else 7 stars."""
    groups = defaultdict(list)
    for u in game.units.values():
        if u[RARITY] == '7' and not u[UNIT_ID].startswith('7000') and u[GROUP] not in NOT_OBTAINABLE:  # 7000...: story guests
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
    """Site data of one unit, or None when it is not Neo Vision and supports nobody."""
    keys = game.categories(base[CATEGORY].split(','))
    vision = int(base[VISION] or 0)
    out = {'id': base[UNIT_ID], 'n': game.names[base[UNIT_ID]], 'v': vision,
           'e': sorted(int(k[1]) for k in keys if re.fullmatch(r'e\d', k)), 'c': [k for k in keys if not re.fullmatch(r'e\d', k)]}
    hits = []
    for form in forms if vision else []:
        d = game.damage(form, next((f for f in forms if f is not form), None))
        if d:
            hits.append({'v': [d[k] for k in DAMAGE], 'a': d['amplify'], 'b': d['burst']})
            if d['elements'] is not None:
                hits[-1]['e'] = d['elements']  # missing: the weapon decides
    if hits:
        out['d'] = hits  # one per Brave Shift form; the site takes the stronger one
    leader = {}
    for form in forms:
        for keys, value in game.leader(form):
            key = '&'.join(sorted(keys))
            leader[key] = max(leader.get(key, 0), value)
    fields = [game.field_effects(f) for f in forms]
    physical, magic = (highest([f[kind] for f in fields]) for kind in ('10', '11'))
    resist, breaks, weapons = zip(*map(game.debuffs, forms))
    overdrive = {}
    for form in forms:
        for g, kind, value, alone in game.overdrive(form):
            overdrive[g, kind, alone] = max(overdrive.get((g, kind, alone), 0), value)
    support = {
        'l': [[k, v] for k, v in leader.items()],
        'fa': highest([physical, magic]),
        'fi': highest([f['imperil'] for f in fields]),
        'fs': [max(f['stats'] for f in fields), max(f['lb'] for f in fields)],
        'r': highest(resist),
        'br': highest(breaks),
        'w': highest(weapons),
        'o': [[g, kind, v, int(alone)] for (g, kind, alone), v in overdrive.items()],
    }
    for k, v in support.items():
        if any(v):
            out[k] = [int(x) if isinstance(x, float) else x for x in v]
    if any(physical) != any(magic):
        out['fo'] = 'physical' if any(physical) else 'magic'  # the amplify field helps only this kind of damage
    return out if vision or support['l'] else None


def rename(units):
    """Tell namesakes apart by element."""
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
    units, forms_of = [], {}
    had_global = set(json.loads((ROOT / 'tools/global_units.json').read_text()))
    for base, forms in best_forms(game):
        u = describe(game, base, forms)
        if u:
            if base[UNIT_ID][:7] not in had_global:  # an id is a unit (7 digits), then its form and rarity
                u['jp'] = 1
            units.append(u)
            forms_of[base[SERIES]] = u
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
    dump(sheet.expected(xlsx), ROOT / 'test/expected.json')
    print(len(units), 'units,', sum('d' in u for u in units), 'with a damage number')


if __name__ == '__main__':
    main(*sys.argv[1:])
