"""Compare the values decoded from the game (docs/data.json) with those players collected in the spreadsheet.

usage: python3 tools/compare.py <sheet.xlsx> <folder with mst_decoded/ and text_decoded/>
"""
import json
import re
import sys

import burst
import sheet
from build import ELEMENTS, ROOT
from game import GROUP, SERIES, Game

GROUPS = {'Crystal': 'crystal', 'Rebel': 'rebel', 'Evocation': 'evoke', 'Gathering': 'gather', 'Royal': 'royal', 'Guardian': 'guard',
          'Elite': 'elite', 'Harbinger': 'chaos', 'Clash': 'clash', 'Saviors': 'savior', 'Flowers': 'flower', 'Swordsmen': 'sword',
          'Transcendent': 'transcendent', 'Anniv-JP': 'anniversary', 'Blessing of Crystal': 'crystal', 'Elite Soldier': 'elite',
          'Rebellion': 'rebel', 'Royal Arms': 'royal', 'Savior': 'savior', **{e: f'e{i}' for i, e in enumerate(ELEMENTS)}, 'Thund': 'e2'}


def main(xlsx, tables):
    game = Game(tables)

    def series(uid):
        form = game.units[uid]
        return game.units.get(form[GROUP], form)[SERIES]

    units = {series(u['id']): u for u in json.loads((ROOT / 'docs/data.json').read_text())['units']}
    named = {n: units.get(series(uid), {}) for uid, names in json.loads((ROOT / 'tools/sheet_names.json').read_text()).items() for n in names}
    tabs = sheet.tabs(xlsx)

    def report(title, rows):
        """rows: (what, sheet value, all values the game has for it)"""
        wrong = [r for r in rows if r[1] not in r[2]]
        print(f'\n{title}: {len(rows) - len(wrong)} of {len(rows)} agree')
        for what, theirs, ours in wrong:
            print(f'  {what}: sheet {theirs}, game {ours}')

    for tab in ('JP Units', 'GL Calcs'):
        rows = [(r, named[r['name']].get('d', [])) for r in sheet.ranking(tabs[tab])['rows']]
        report(f'{tab}, base stat', [(r['name'], r['m'][14], sorted({f['v'][3] for f in forms})) for r, forms in rows])
        report(f'{tab}, modifier', [(r['name'], r['m'][0], [f['v'][0] + f['v'][1] + sum(f['v'][17:18]) * burst.MP for f in forms]) for r, forms in rows])

    found, head = [], {}
    for r in range(3, 104):
        row = {c: tabs['Leaders'].get(f'{c}{r}') for c in 'ABCDEFGHIJ'}
        if row['A'] == '%':
            head = row
            continue
        percent = row['A'] or percent
        for c in 'BCDEFGHIJ':
            if row[c] and head[c] in GROUPS:
                own, also, name = re.fullmatch(r'(?:\((\d+)\) )?(?:\+(\w+): )?(?:\[\w+\] )?(.*)', row[c]).groups()
                key = '&'.join(sorted([GROUPS[head[c]]] + ([GROUPS[also]] if also else [])))
                found.append((f'{name}, {head[c]}', float(own or percent), [v for k, v in named[name].get('l', []) if k == key]))
    report('Leaders', found)

    util, found = tabs['Utility'], []
    for r in range(3, 335):
        kind, element = util.get(f'A{r}'), GROUPS.get(util.get(f'C{r}'))
        if kind in ('Amplify', 'Imperil') and element:
            name = re.sub(r'^\[.*?\] ', '', util[f'B{r}'])
            ours = named[name].get('fa' if kind == 'Amplify' else 'fi', [0] * 8)[int(element[1])]
            found.append((f'{kind} {name}, {util[f"C{r}"]}', round(float(util[f'D{r}']) * 100), [ours]))
    report('Fields', found)

    found = []
    for r in range(3, 23):
        kind, value = re.fullmatch(r'(.*) \((\d+)%\)', util[f'G{r}']).groups()
        name, group = re.sub(r'^\[\w+\] ', '', util[f'E{r}']), GROUPS[util[f'F{r}']]
        found.append((f'{name}, {group}, {kind}', int(value),
                      [v for g, k, v, _ in named[name].get('o', []) if g == group and k[0] == kind[0]]))
    report('Overdrives', found)


if __name__ == '__main__':
    main(*sys.argv[1:])
