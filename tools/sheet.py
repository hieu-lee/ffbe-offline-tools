"""Read the community spreadsheet (.xlsx). It is only the reference for the formulas: the tests compare against the
inputs and results stored in it. No number on the site comes from here."""
import zipfile
from xml.etree import ElementTree

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
CALCULATOR_ROWS = ['def', 'spr', 'resist', None, None, None, None, 'mode', 'name', 'level', 'atk', 'mag', 'mod', 'vmin', 'vmax',
                   'amplify', 'imperil', 'lb', 'killer', 'jump', 'evoMag', 'evoDamage', 'chain', 'overdrive', 'bonus']


def number(s):
    f = float(s)
    return int(f) if f == int(f) else f


def tabs(path):
    """{tab name: {cell reference: text}}"""
    with zipfile.ZipFile(path) as book:
        def tree(name):
            return ElementTree.fromstring(book.read(name))
        strings = [''.join(t.text or '' for t in s.iter(NS + 't')) for s in tree('xl/sharedStrings.xml')]
        out = {}
        for i, tab in enumerate(tree('xl/workbook.xml').iter(NS + 'sheet'), 1):
            cells = out[tab.get('name')] = {}
            for c in tree(f'xl/worksheets/sheet{i}.xml').iter(NS + 'c'):
                v = c.find(NS + 'v')
                if v is not None and v.text is not None:
                    cells[c.get('r')] = (strings[int(v.text)] if c.get('t') == 's' else v.text).strip()
        return out


def ranking(tab):
    """Every row with a Max Burst result: the 17 inputs (columns C to S) and the result Google Sheets computed."""
    rows = [{'name': tab[f'A{r}'], 'm': [number(tab.get(f'{chr(c)}{r}', '0')) for c in range(ord('C'), ord('S') + 1)],
             'burst': tab[f'B{r}']} for r in range(10, 300) if {f'A{r}', f'B{r}', f'S{r}'} <= tab.keys()]
    return {'party': [number(tab.get(f'B{r}', '0')) for r in range(2, 7)], 'rows': rows}


def calculator(tab):
    """The six columns of the Calculator tab: inputs, shown results (single hits capped) and raw results."""
    columns = []
    for label, col in zip('ADGJMP', 'BEHKNQ'):
        inputs = {'type': tab[f'{label}5'], 'name': tab[f'{label}10'], 'mode': tab[f'{col}9']}
        for r, key in enumerate(CALCULATOR_ROWS, 2):
            if key and key not in inputs:
                inputs[key] = number(tab.get(f'{col}{r}', '0'))
        columns.append({'inputs': inputs, 'shown': [tab[f'{col}{r}'] for r in (6, 7, 8)], 'raw': [tab[f'{col}{r}'] for r in (34, 35, 36)]})
    return {'columns': columns, 'total': [tab[f'B{r}'] for r in (28, 29, 30)]}


def expected(path):
    t = tabs(path)
    return {'tabs': {name: ranking(t[name]) for name in ('JP Units', 'GL Calcs')}, 'calculator': calculator(t['Calculator'])}
