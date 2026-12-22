"""Read the game's decoded master tables (*.ndjson) and work out what each unit does.

The tables use fixed 8-character keys. The ones needed here are named in the constants below. An effect is a type number
plus parameters; "@" separates the effects of one skill, "," the parameters of one effect.
"""
import json
import re
from collections import defaultdict
from itertools import product
from pathlib import Path

UNIT_ID, SERIES, GROUP = '3HriTp6B', 'woghJa61', 'JPW8Vs40'  # GROUP joins the two Brave Shift forms
IS_SHIFT, RARITY, VISION, MAX_LEVEL = 'I3SKJ4q0', '9fW0TePj', '5Mgpv8hJ', 'aU3o2D4t'  # VISION: 1 = NV, 2 = NV+
CATEGORY, BURST, LEADER = 'GPUkhv72', 'PR2HIc71', 'Uv6Rj1b0'
STATS = ('o7Ynu1XP', '6tyb58Kc', 'Y9H6TWnv', 'sa8Ewx3H')  # ATK DEF MAG SPR: "lowest,highest,pots,limit break pots"
REWARDS = ('9mu4boy7', 'C74EmZ1I')  # Trust Master and Super Trust Master reward, "kind:id:..."
ABILITY, MAGIC, FIELD = 'Ga5V42LZ', 'QV1HE7Wq', 'Kj4V1iGe'
TYPES, PARAMS, SCOPE, CLASS, PASSIVE, NEEDS = '2kq0BpnD', 'Ha9G5sCS', 'a4hXTIm0', 'Isb1GDe2', 'KosY4a18', 't5Q4wZ7v'
LEVEL, BURST_ELEMENTS = '7wV3QZ80', 'Jn6BbR2P'

ELEMENT_IDS = [str(10000001 + i) for i in range(8)]
CATEGORY_IDS = {
    '40000018': 'crystal', '40000019': 'rebel', '40000014': 'evoke', '40000023': 'gather', '40000024': 'royal',
    '40000026': 'guard', '40000028': 'elite', '40000027': 'chaos', '40000031': 'savior', '40000032': 'flower',
    '40000033': 'sword', '40000901': 'transcendent', '40000012': 'anniversary', '90000001': 'clash',
}

# Passive and active effects that only start another skill: type -> index of that skill's id (1-based).
PASSIVE_LINKS = {'56': (1,), '35': (1,), '103': (1,), '66': (1,)}
ACTIVE_LINKS = {'130': (1,), '157': (1,), '132': (1,), '99': (4, 6), '100': (2,), '1006': (2,), '98': (2,), '168': (5,), '97': (3,)}


def num(s):
    try:
        return float(s)
    except ValueError:
        return 0.0


def tidy(x):
    return int(x) if x == int(x) else round(x, 3)


class Effect:
    def __init__(self, kind, params, scope, passive, needs):
        self.kind, self.params, self.scope, self.passive, self.needs = kind, params, scope, passive, needs

    def text(self, i):
        return self.params[i - 1] if len(self.params) >= i else '0'

    def __getitem__(self, i):
        """Parameter i, counted from 1 as in the game's own explanations."""
        return num(self.text(i))

    @property
    def on_self(self):
        return self.scope in ('2', '3', '4', '6')  # allies, self, everyone

    @property
    def on_enemy(self):
        return self.scope == '1'


class Game:
    def __init__(self, folder):
        self.folder = Path(folder)
        self.units = self.table('UNIT', UNIT_ID)
        self.abilities = self.table('ABILITY', ABILITY)
        self.magic = self.table('MAGIC', MAGIC)
        self.bursts = self.table('LIMITBURST', BURST)
        self.burst_params = {}
        top = {}
        for r in self.rows('LIMITBURST_LV'):
            if int(r[LEVEL]) >= top.get(r[BURST], 0):
                top[r[BURST]], self.burst_params[r[BURST]] = int(r[LEVEL]), r[PARAMS]
        self.fields = self.table('FIELD_EFFECT', FIELD)
        self.leader_skills = self.table('LEADER_SKILL', LEADER)
        self.learned = self.group('UNIT_SERIES_LV_ACQUIRE', SERIES)
        self.ex_steps = self.group('NV_EX_CLASS_UP', GROUP)
        self.overdrives = self.group('OVER_DRIVE', SERIES)
        self.ex_bonus = self.group('UNIT_EX_BONUS', SERIES)
        self.hidden = self.table('HIDDEN_SKILL', 'uNQgv5QM')
        self.hidden_of = self.group('UNIT_SERIES_HIDDEN_SKILL', SERIES)
        self.upgrades = defaultdict(dict)
        for r in self.rows('SUBLIMATION_RECIPE'):
            for series in r['25oxcKwN'].split(','):
                self.upgrades[series][r['hxu12ZFS']] = r['Q1n9iYgz']
        self.names = self.texts('UNITS_NAME')
        self.group_names = self.texts('UNIT_SUB_CATEGORY_NAME')
        self.group_names['30011014'] = 'Fullmetal Alchemist'  # in use, but the game has no name for it
        self.burst_names = self.texts('LIMIT_BURST_NAME')

    def rows(self, table):
        with open(self.folder / f'mst_decoded/F_{table}_MST.ndjson') as f:
            for line in f:
                yield json.loads(line)

    def table(self, name, key):
        return {r[key]: r for r in self.rows(name)}

    def group(self, name, key):
        out = defaultdict(list)
        for r in self.rows(name):
            out[r[key]].append(r)
        return out

    def texts(self, table):
        with open(self.folder / f'text_decoded/F_TEXT_{table}.ndjson') as f:
            return {r['key'].rsplit('_', 1)[1]: r['v'][0].strip() for r in map(json.loads, filter(str.strip, f))}

    def bonuses(self, unit):
        """EX bonus rows; both Brave Shift forms share those of the base form."""
        return self.ex_bonus[self.units.get(unit[GROUP], unit)[SERIES]]

    def skills(self, unit):
        """Ids of everything a fully raised unit knows, each in its highest enhancement."""
        out = []
        for r in self.learned[unit[SERIES]]:
            if int(r['2EusAP6T'] or 0) <= int(unit[RARITY]) and int(r.get(VISION) or 0) <= int(unit[VISION] or 0):
                out += f"{r['1Zsh27mS']},{r['i6kc1jN0']}".split(',')
        out += [r['xHZj7Va5'] for r in self.bonuses(unit) if r['xm7c08IS'] == '7']
        # Hidden skills come in steps that replace each other; "0" marks the last one.
        steps = [self.hidden.get(r['uNQgv5QM'], {}) for r in self.hidden_of[unit[SERIES]]]
        out += [r['ULAYukCb'] for r in steps if r.get('kjK5eW55') == '0']
        upgrades = self.upgrades[unit[SERIES]]
        for i, s in enumerate(out):
            seen = set()
            while s in upgrades and s not in seen:
                seen.add(s)
                s = upgrades[s]
            out[i] = s
        return [s for s in dict.fromkeys(out) if s and s != '0']

    def effects(self, skill, seen, needs=''):
        """All effects of a skill and of the skills it starts or unlocks."""
        if skill in seen:
            return
        seen.add(skill)
        row = self.abilities.get(skill) or self.bursts.get(skill) or self.magic.get(skill)
        if not row:
            return
        needs = needs or row.get(NEEDS, '')
        burst = skill not in self.abilities and skill in self.bursts
        params = (self.burst_params[skill] if burst else row[PARAMS]).split('@')
        scopes = (row.get(SCOPE) or '').split('@')
        passive = row.get(PASSIVE) == '1'
        for i, kind in enumerate(row[TYPES].split('@')):
            e = Effect(kind, (params[i] if i < len(params) else '').split(','), scopes[min(i, len(scopes) - 1)], passive, needs)
            yield e
            for index in (PASSIVE_LINKS if passive else ACTIVE_LINKS).get(kind, ()):
                for linked in e.text(index).split('&'):
                    if linked not in ('0', '-1', ''):
                        yield from self.effects(linked, seen, needs)

    def kit(self, unit):
        """Effects of the whole unit. Those that need other gear than its own Trust Master rewards are left out."""
        own = [':'.join(unit.get(k, '').split(':')[:2]) for k in REWARDS]
        seen, out = set(), []

        def usable(e):
            return not e.needs or any(r and re.search(rf'6@{r}\b', e.needs) for r in own)

        for skill in self.skills(unit):
            out += filter(usable, self.effects(skill, seen))
        return out + list(filter(usable, self.effects(self.burst_of(unit, out), seen)))

    @staticmethod
    def burst_of(unit, kit):
        """The limit burst the unit really has: a passive (72) can replace the one in its row."""
        return next((e.text(1) for e in reversed(kit) if e.passive and e.kind == '72'), unit[BURST])

    def categories(self, ids):
        """Category ids -> keys: "e0".."e7" for elements, a name for the main categories, "g<id>" for all others."""
        return [f'e{ELEMENT_IDS.index(i)}' if i in ELEMENT_IDS else CATEGORY_IDS.get(i, f'g{i}')
                for i in ids if i in self.group_names]

    # ---------- damage ----------

    def base_stat(self, unit, stat):
        """Highest level, all pots, EX3 and, where the unit has one, the full EX bonus."""
        order = 2 + stat  # HP MP ATK DEF MAG SPR
        return sum(int(x) for x in unit[STATS[stat]].split(',')[1:]) + \
            sum(int(r['3X2V5mxS'].split(',')[order]) for r in self.ex_steps[unit[GROUP]]) + \
            sum(int(r['xHZj7Va5']) * int(r['es0Yun3Z']) for r in self.bonuses(unit) if r['xm7c08IS'] == str(order + 1))

    def burst_damage(self, burst):
        """(modifier, stat index, evoke?, effect types) of the limit burst at its highest level; None when it deals
        no damage that the formula covers (hybrid, HP or MP based, mixed MAG/SPR evocation)."""
        row = self.bursts[burst]
        magical = row[CLASS] == '2'
        total, stats, kinds = 0, set(), set()
        for kind, text in zip(row[TYPES].split('@'), self.burst_params[burst].split('@')):
            p = Effect(kind, text.split(','), '1', False, '')
            stat = 0
            if kind == '1':
                mod = p[7] * (p[6] / 100 if p[6] else 1)
            elif kind == '15':
                mod, stat = p[6], 2
            elif kind in ('21', '70'):  # ignores part of DEF or SPR
                mod, stat = p[3] / (1 - min(abs(p[4]), 99) / 100), 0 if kind == '21' else 2
            elif kind in ('102', '103'):
                mod, stat = p[3], 1 if kind == '102' else 3
            elif kind in ('72', '126'):
                # The first use already has one step, and each use adds one more, up to (times - 1). One use per turn: turn 5 counts.
                base, step, times = (p[3], p[4], p[6]) if kind == '72' else (p[4], p[5], p[7])
                mod = base + step * min(times, 5)
                stat = 2 if kind == '72' else max(int(p[1]) - 1, 0)
            elif kind in ('52', '134'):
                mod = p[5]
            elif kind == '1016':
                if not p[3]:
                    return None  # ATK and MAG at once
                mod, stat = p[1], int(p[3]) - 1
            elif kind in ('124', '1024'):
                share = p.text(10 if kind == '124' else 3)  # "100:0" all from MAG, "0:100" all from SPR
                if share not in ('100:0', '0:100'):
                    return None
                stat = 2 if share == '100:0' else 3
                mod = p[stat + 6] if kind == '124' else p[1]
            elif kind in ('40', '41', '9', '10', '22', '23', '25', '42', '43', '81', '105', '112', '113'):
                return None
            else:
                continue
            total += mod / 100
            stats.add(stat)
            kinds.add(kind)
        if not total or len(stats) != 1:
            return None
        return total, stats.pop(), bool(kinds & {'124', '1024'}), kinds

    def damage(self, unit, other=None):
        """Everything of the unit's own that the Max Burst formula uses, or None. `other` is its other Brave Shift form:
        buffs stay when a unit shifts, so those of both forms count. Passives and stored MAG do not carry over."""
        kit = self.kit(unit)
        burst = self.burst_of(unit, kit)
        hit = self.burst_damage(burst)
        if not hit:
            return None
        mod, stat, evoke, kinds = hit
        attack_class = self.bursts[burst][CLASS]
        kit = [(e, True) for e in kit] + [(e, False) for e in (self.kit(other) if other else [])]
        # The game adds up every active limit burst boost. Assumed: one with the same key (parameter 6) replaces the old.
        boosts = defaultdict(float)
        flat = lb = killer = buff = focus = imperil = evoke_buff = 0
        amplify = [0] * 8
        for e, mine in kit:
            if e.passive:
                if mine and e.kind == '89':
                    flat += e[stat + 1]
                continue
            if e.on_self:
                if e.kind in ('171', '1023'):  # 1023 grows with morale; its fixed part counts
                    listed, only_class, only_kinds = e.text(1), e.text(2), e.text(3)
                    if (listed == '0' or {unit[BURST], burst} & set(listed.split('&'))) and only_class in ('0', attack_class) and \
                            (only_kinds == '0' or kinds & set(only_kinds.split('&'))):
                        key = e.text(6) if e.kind == '171' else 'morale'
                        boosts[key] = max(boosts[key], e[4] / 100)
                elif e.kind == '120':
                    lb = max(lb, e[1])
                elif e.kind == '149' and e.text(1) == '0':
                    amplify = [max(a, num(x)) for a, x in zip(amplify, e.text(2).split('&') + ['0'] * 8)]
                elif e.kind == ('93' if attack_class == '2' else '92'):
                    killer = max([killer] + [num(x[2:]) for x in e.params[:8] if x.startswith('0&')])
                elif e.kind == '3':
                    buff = max(buff, e[stat + 1])
                elif mine and e.kind == '90' and stat == 2:  # stored MAG; stored ATK only helps normal attacks
                    focus = max(focus, e[2])
                elif e.kind == '172':
                    evoke_buff = max(evoke_buff, e[1])
            elif e.on_enemy and e.kind == '163':
                imperil = max(imperil, e[3])
        base = self.base_stat(unit, stat)
        elements = [i for i, x in enumerate(self.bursts[burst][BURST_ELEMENTS].split(',')) if x == '1']
        if not elements and attack_class != '2':
            elements = None  # a physical attack without an element takes that of the weapon; magic never does
        return {
            'mod': tidy(mod), 'boost': tidy(sum(boosts.values())), 'stat': stat, 'base': base, 'flat': tidy(flat),
            'level': int(unit[MAX_LEVEL]), 'plus': int(unit[VISION] == '2'), 'lb': tidy(lb), 'killer': tidy(killer),
            'buff': tidy(buff), 'focus': tidy(focus), 'imperil': tidy(imperil), 'amplify': [tidy(a) for a in amplify],
            'evocation': int(evoke), 'evoke': tidy(evoke_buff) if evoke else 0,
            'shift': int(unit[IS_SHIFT] == '1'), 'elements': elements, 'burst': self.burst_names.get(burst, ''),
        }

    # ---------- support ----------

    def leader(self, unit):
        """[(keys, attack stat %)]: a unit gets the bonus when it has all the keys. No keys: every unit does."""
        skill = self.leader_skills.get(unit.get(LEADER) or '')
        row = skill and self.abilities.get(skill[ABILITY])
        if not row:
            return []
        out = []
        lists = skill['SVT5aU9n'].split('@')
        for i, (kind, text) in enumerate(zip(row[TYPES].split('@'), row[PARAMS].split('@'))):
            if kind not in ('1001', '20001'):
                continue
            p = [x.split('&') for x in text.split(',')]
            value = tidy(max(num(p[0][0]), num(p[2][0])))
            # "a:b&c" means (a or b) and c. A choice of all eight elements is no condition.
            choices = [self.categories(part.split(':')) for part in lists[min(i, len(lists) - 1)].split('&')]
            if not all(choices):
                raise ValueError(f'leader skill {unit[LEADER]}: category without a name in {lists}')
            choices = [c for c in choices if len([k for k in c if re.fullmatch(r'e\d', k)]) < 8]
            if value:
                out += [(keys, value) for keys in product(*choices)]
        return out

    def field_effects(self, unit):
        """Best physical and magic amplify, imperil, stat and limit burst fields the unit can set up."""
        out = {'10': [0] * 8, '11': [0] * 8, 'imperil': [0] * 8, 'stats': 0, 'lb': 0}  # 10 physical, 11 magic amplify
        for e in self.kit(unit):
            # A skill sets the field, or evoking an esper does (passive 97).
            source = e.text(1) if e.kind == '160' and not e.passive else e.text(3) if e.kind == '97' and e.passive else ''
            field = self.fields.get(source)
            if not field:
                continue
            for kind, text in zip(field[TYPES].split('@'), field[PARAMS].split('@')):
                values = [num(next((v for v in x.split('&') if v != '0'), '0')) for x in text.split(',')]
                if kind in ('10', '11') and len(values) == 8:
                    out[kind] = [max(a, b) for a, b in zip(out[kind], values)]
                elif kind == '2' and len(values) == 8:
                    out['imperil'] = [max(a, -b) for a, b in zip(out['imperil'], values)]
                elif kind == '1' and len(values) >= 4:
                    out['stats'] = max(out['stats'], values[0], values[2])
                elif kind == '9':
                    out['lb'] = max(out['lb'], values[0])
        return out

    def debuffs(self, unit):
        """The most the unit can put on an enemy with skills and limit bursts: elemental imperil (8 elements),
        breaks (ATK DEF MAG SPR) and weapon imperil (16 weapon types)."""
        resist, breaks, weapons = [0] * 8, [0] * 4, [0] * 16
        for e in self.kit(unit):
            if e.passive or not e.on_enemy:
                continue
            if e.kind == '33':
                resist = [max(a, -e[i + 1]) for i, a in enumerate(resist)]
            elif e.kind == '24':
                breaks = [max(a, abs(e[i + 1])) for i, a in enumerate(breaks)]  # written with either sign
            elif e.kind == '163':
                for weapon in e.text(1).split('&'):
                    weapons[int(weapon) - 1] = max(weapons[int(weapon) - 1], e[3])
        return resist, breaks, weapons

    def overdrive(self, unit):
        """[(group key, effect, value, only for itself?)] at EX1, where overdrives reach their full strength."""
        best = {}
        for r in self.overdrives[unit[SERIES]]:
            for group in self.categories(re.split('[,:@&]', r['SVT5aU9n'])):
                for e in self.effects(r[ABILITY], set()):
                    alone = e.scope == '3'
                    if e.kind == '3':
                        found = 'Stats', max(e[1], e[3])
                    elif e.kind == '120':
                        found = 'Limit burst damage', e[1]
                    elif e.kind == '176':
                        found = 'General amplify', e[1]
                    elif e.kind == '160' and self.fields.get(e.text(1), {}).get(TYPES) == '14':
                        alone = False  # the unit sets the field, but it helps the whole category
                        found = 'Damage field', num(self.fields[e.text(1)][PARAMS].split(',')[0])
                    else:
                        continue
                    key = group, found[0], alone
                    best[key] = max(best.get(key, 0), found[1])
        return [(g, kind, tidy(v), alone) for (g, kind, alone), v in best.items() if v]
