"""What a unit does for its team and to its enemies: every buff, protection and debuff with its value, target, turns, how often it
can be used, where it comes from and what it needs. `support(game, forms)` gives the entries for docs/support.json."""
import re

from game import ACTIVE_LINKS, BURST, IS_SHIFT, LEVEL, NEEDS, PARAMS, PASSIVE, RARITY, REWARDS, SCOPE, SERIES, TYPES, VISION, Effect, num, tidy

COUNT, SHIFT = 'oPD4yL58', 'rZhG3M4b'
KINDS = ('stat', 'amp', 'field', 'lbmod', 'lbdmg', 'imbue', 'killer', 'statfield', 'lbfield',
         'mirage', 'general', 'physical', 'magical', 'barrier', 'break', 'imperil', 'ifield', 'weapon')
FOREVER = 99
KILLERS = {'92': 'physical damage', '93': 'magic damage'}
RACES = 12
# Notes of two effects that are one when their numbers are the same.
TWINS = {'amp': ('attacks', 'magic'), 'amp +': ('attacks', 'magic'), 'killer': tuple(KILLERS.values())}
MITIGATION = {'101': 'general', '18': 'physical', '19': 'magical'}
# Effects that make other abilities usable: index of how many times and for how many turns (1-based, 0: not limited).
UNLOCK_LIMITS = {'100': (3, 4), '98': (10, 5), '168': (9, 7), '97': (8, 4), '1006': (0, 1)}
WEAPONS = ('dagger', 'sword', 'great sword', 'katana', 'staff', 'rod', 'bow', 'axe', 'hammer', 'spear', 'instrument', 'whip', 'throwing weapon',
           'gun', 'mace', 'fist')
# Damage types a limit burst boost can be limited to, as the attack stat they use.
BURST_TYPES = {'1': 'ATK', '21': 'ATK', '22': 'ATK', '126': 'ATK', '15': 'MAG', '23': 'MAG', '70': 'MAG', '72': 'MAG', '40': 'hybrid', '102': 'DEF',
               '103': 'SPR', '124': 'evocation', '1016': 'morale', '1024': 'evocation'}


class Use:
    """How a skill comes into play. cd: every n turns; uses: per battle (0: no limit); first: turns before the first use (-1: just
    not on turn 1); delay: turns until the effect starts."""

    def __init__(self, src, name, needs=(), cd=1, uses=0, first=0, delay=0):
        self.src, self.name, self.needs, self.cd, self.uses, self.first, self.delay = src, name, needs, cd, uses, first, delay

    def but(self, need='', **changes):
        new = Use(**{**self.__dict__, **changes})
        if need and need not in new.needs:
            new.needs = (*new.needs, need)
        return new


def turns(x):
    return FOREVER if x < 0 or x >= FOREVER else int(x)


def target(scope, count):
    """a: all allies or all enemies, t: all other allies, o: one, x: one other ally, r: a random one, s: only itself."""
    if scope == '3':
        return 's'
    if count == '3':
        return 'r'
    if count == '1':
        return 'x' if scope == '5' else 'o'
    return 't' if scope == '5' else 'a'


def roots(game, unit):
    """[(skill, needs)] of a fully raised unit; an upgraded ability takes the place of the basic one. The lists of multicasts are no
    source: they also name abilities of gear, of other versions of the unit and of lower levels."""
    known = {}
    for r in sorted(game.learned[unit[SERIES]], key=lambda r: (int(r['f8vk4JrD'] or 0), r['59kRbpKz'] not in ('', '0'), int(r[LEVEL] or 0))):  # easiest first
        if int(r['2EusAP6T'] or 0) <= int(unit[RARITY]) and int(r.get(VISION) or 0) <= int(unit[VISION] or 0):
            level, ex = int(r[LEVEL] or 0), r['f8vk4JrD']
            need = f'EX{ex}' if ex not in ('', '0') else 'EX bonus' if r['59kRbpKz'] not in ('', '0') else f'level {level}' if level > 100 else ''
            for s in f"{r['1Zsh27mS']},{r['i6kc1jN0']}".split(','):
                known.setdefault(s, need)
    for r in game.bonuses(unit):
        if r['xm7c08IS'] == '7':
            known.setdefault(r['xHZj7Va5'], 'EX bonus')
    basic = {}
    for s, need in known.items():
        path = [s]
        while path[-1] in game.upgrades[unit[SERIES]] and game.upgrades[unit[SERIES]][path[-1]] not in path:
            path.append(game.upgrades[unit[SERIES]][path[-1]])
        basic.setdefault(path[-1], tuple(filter(None, (need, 'upgraded' if len(path) > 1 else ''))))
    return [(s, basic.get(s, ())) for s in game.skills(unit)]


def effects(game, unit):
    """(effect, target, use) for everything the unit can do in battle in this form."""
    own = [':'.join(unit.get(k, '').split(':')[:2]) for k in REWARDS]
    names = game.skill_names

    def walk(skill, use, seen):
        if skill in seen or skill in ('', '0', '-1'):
            return
        own_burst = not seen and use.src in ('burst', 'super')  # an ability can have the same id
        seen = seen | {skill}
        row = own_burst and game.bursts.get(skill) or game.abilities.get(skill) or game.magic.get(skill) or game.bursts.get(skill)
        if not row:
            return
        if row.get(NEEDS):
            esper = re.fullmatch(r'8@(\d+)@\d+', row[NEEDS])
            if not esper and not any(r and re.search(rf'6@{r}\b', row[NEEDS]) for r in own):
                return
            use = use.but(f'{game.esper_names[esper[1]]} equipped' if esper else 'own trust gear')
        burst = row is game.bursts.get(skill)
        params = (game.burst_params[skill] if burst else row[PARAMS]).split('@')
        scopes, counts = (row.get(SCOPE) or '').split('@'), (row.get(COUNT) or '').split('@')
        passive = row.get(PASSIVE) == '1'
        for i, kind in enumerate(row[TYPES].split('@')):
            p = (params[i] if i < len(params) else '').split(',')
            if kind == '1014' and not passive and num(p[3]) and num(p[4]):  # charges for the battle, and how many one use takes
                use = use.but('refills in battle' if num(p[5]) else '', uses=min(use.uses or 99, int(num(p[3]) // num(p[4]))),
                              first=use.first if num(p[2]) else use.first or -1)  # p[2]: charges at the start
        for i, kind in enumerate(row[TYPES].split('@')):
            scope, count = scopes[min(i, len(scopes) - 1)], counts[min(i, len(counts) - 1)]
            e = Effect(kind, (params[i] if i < len(params) else '').split(','), scope, passive, '')
            linked = lambda i: [s for s in e.text(i).split('&') if s not in ('', '0', '-1')]
            if passive:
                yield from started(e, use, seen, linked)
            elif kind == '130':
                wait, ready = (int(x or 0) for x in e.text(3).split(':')[:2])
                first = 0 if wait == ready else ready + 1 if ready else -1
                yield from each(linked(1), use.but(cd=max(use.cd, wait + 1), first=first or use.first), seen)
            elif kind == '157':
                yield from each(linked(1), use.but(uses=min(use.uses or 99, int(e[4]))), seen)
            elif kind == '132':
                if e[4] >= 100:
                    yield from each(linked(1), use.but(delay=use.delay + int(e[3])), seen)
            elif kind == '99':  # the second skill takes the place of the first after certain skills
                yield from each(linked(6), use, seen)
                yield from unlocked(linked(4), use, seen, ' / '.join(dict.fromkeys(names.get(s, '') for s in linked(2)[:2])))
            elif kind in ACTIVE_LINKS:
                times, lasts = (e[i] if i and 0 < e[i] < FOREVER else 0 for i in UNLOCK_LIMITS[kind])
                yield from unlocked([s for i in ACTIVE_LINKS[kind] for s in linked(i)], use, seen, use.name, times, lasts)
            elif kind == '71':  # casts another ability
                yield from each(linked(1), use, seen)
            elif kind == '1026':
                for gems in (1, 2, 3):
                    for s in linked(gems):
                        yield from walk(s, use.but(f"{gems} Focus Gem{'s' * (gems > 1)}", src='mania', name=names.get(s, use.name)), seen)
            else:
                yield e, 'a' if kind == '160' else target(scope, count), use  # a field covers its whole side

    def each(skills, use, seen):
        for s in skills:
            yield from walk(s, use, seen)

    def unlocked(skills, use, seen, by, times=0, lasts=0):
        if use.src.startswith('start'):  # the start only makes them usable; the player still has to use them
            when = 'turn 1 only' if lasts == 1 else f'in the first {tidy(lasts)} turns' if lasts else ''
            use = use.but(when, uses=int(min(times or lasts, lasts or times)))
        if not use.src.startswith('hit'):
            use = use.but(src='ability')
        for s in skills:
            yield from walk(s, use.but(f'after {by}' if by else '', name=names.get(s, use.name)), seen)

    def started(e, use, seen, linked):
        if e.kind == '103':
            yield from each(linked(1), use.but(src='start', uses=1), seen)
        elif e.kind in ('56', '35'):
            yield from each(linked(1), use.but(src='start+', uses=1), seen)
        elif e.kind == '66':
            yield from each(linked(1), use.but(src='turn' if e[2] >= 100 else f'turn {tidy(e[2])}%'), seen)
        elif e.kind == '100':
            weapon = f'{WEAPONS[int(e[4]) - 1]} equipped' if 0 < e[4] <= 16 else ''
            yield from each(linked(1), use.but(weapon, src='attack'), seen)
        elif e.kind in ('49', '50'):
            hit = 'magic' if e.kind == '50' else 'physical'
            yield from each(linked(3), use.but(src=f'hit by {hit} {tidy(e[1])}%'), seen)
        elif e.kind == '10007':
            need = '' if e[3] and e[2] < 100 else f"morale {'above' if e[3] else 'below'} {tidy(e[2])}%"
            for s in linked(1):
                yield from walk(s, use.but(need, src='ability', name=names.get(s, use.name)), seen)
        elif e.kind == '10002':
            other = game.names.get(e.text(1))
            for s in linked(3) + linked(4):
                yield from walk(s, use.but(f'{other} in the party' if other else 'a certain unit in the party', src='ability',
                                        name=names.get(s, use.name)), seen)
        elif e.kind == '97':  # evoking an esper sets a field
            yield Effect('160', [e.text(3)], '1', False, ''), 'a', use.but(f'evoke {game.esper_names[e.text(1)]}', src='evoke')
        elif e.kind == '111':  # a shield at the start
            yield Effect('127', e.params, '3', False, ''), 's', use.but(src='start', uses=1)
        elif e.kind == '72':  # a better limit burst
            bursts.append((e.text(1), use.needs))

    super_burst = unit[IS_SHIFT] == '1' and game.shifts.get(unit.get(SHIFT), ('', ''))[0] == 'super'
    bursts, abilities = [(unit[BURST], ())], []
    for s, needs in roots(game, unit):
        row = game.abilities.get(s) or {}
        abilities += walk(s, Use('passive' if row.get(PASSIVE) == '1' else 'ability', names.get(s, ''), needs), frozenset())
    free = [b for b in bursts if 'own trust gear' not in b[1]]
    for burst, needs in dict.fromkeys((free[-1], bursts[-1])):
        use = Use('burst', game.burst_names.get(burst, ''), needs)
        if super_burst:
            ready, _, wait = game.shifts[unit[SHIFT]][1][:3]
            use = use.but(src='super', cd=wait + 1, first=ready)
        yield from walk(burst, use, frozenset())
    if not super_burst:  # that form only lasts for its limit burst
        yield from abilities


def values(game, e, who):
    """[(kind, values, turns, notes, highest value)] of one effect; nothing for effects the site does not list. A word after the kind keeps
    apart what adds up with others of its kind; `support` removes it."""
    first = lambda n: [tidy(e[i + 1]) for i in range(n)]
    fixed = lambda on: ('*',) if on else ()  # cannot be dispelled
    if e.kind == '160':
        field = game.fields.get(e.text(1))
        if not field:
            return
        lasts, best = turns(num(field['k6Y8ysMA'])), {}
        for kind, text in zip(field[TYPES].split('@'), field[PARAMS].split('@')):
            v = [num(next((x for x in part.split('&') if x != '0'), '0')) for part in text.split(',')]
            if kind in ('10', '11', '2') and len(v) == 8:
                best[kind] = [tidy(max(0, -x if kind == '2' else x)) for x in v]
            elif kind == '1' and len(v) >= 4 and max(v[:4]) > 0:
                yield 'statfield', [tidy(max(0, x)) for x in v[:4]], lasts, (), 0
            elif kind == '9' and v[0] > 0:
                yield 'lbfield', [tidy(v[0])], lasts, (), 0
        if any(best.get('2', ())):
            yield 'ifield', best['2'], lasts, (), 0
        both = best.get('10') == best.get('11')
        for kind, note in (('10', 'physical damage'), ('11', 'magic damage')):
            if any(best.get(kind, ())):
                yield 'field', best[kind], lasts, () if both else (note,), 0
                if both:
                    break
    elif e.scope == '1' or e.scope == '4' and e.kind in ('24', '33', '1029'):
        both_sides = ('allies too',) if e.scope == '4' else ()
        if e.kind == '24' and any(first(4)):
            yield 'break', [abs(x) for x in first(4)], turns(e[5]), both_sides, 0
        elif e.kind == '33' and min(first(8)) < 0:
            yield 'imperil', [max(0, -x) for x in first(8)], turns(e[10]), both_sides, 0
        elif e.kind == '1029' and min(first(8)) < 0:
            yield 'imperil +', [max(0, -x) for x in first(8)], turns(e[10]), (*both_sides, 'added'), 0
        elif e.kind == '163':
            weapons = {int(w) for w in e.text(1).split('&')}
            yield 'weapon', [tidy(e[3]) if i in weapons else 0 for i in range(1, 17)], turns(e[5]), (), 0
    elif e.scope:
        both_sides = ('enemies too',) if e.scope == '4' else ()
        if e.kind == '3' and max(first(4)) > 0:
            yield 'stat', [max(0, x) for x in first(4)], turns(e[5]), (*fixed(e[7] == 1), *both_sides), 0
        elif e.kind == '58' and max(first(4)) > 0:
            yield 'stat', [max(0, x) for x in first(4)], turns(e[5]), (*fixed(e[7] == 1), 'singing'), 0
        elif e.kind == '1028' and max(first(4)) > 0:
            yield 'stat +', [max(0, x) for x in first(4)], turns(e[5]), (*fixed(e[7] == 1), 'added'), 0
        elif e.kind in ('149', '1030'):
            v, added = [tidy(num(x)) for x in e.text(2).split('&')], e.kind == '1030'
            if any(v):
                yield 'amp +' if added else 'amp', (v + [0] * 8)[:8], turns(e[4]), \
                    (*fixed(e.text(5) == '0'), *['added'] * added, 'magic' if e[1] else 'attacks'), 0
        elif e.kind in ('171', '1023'):
            kinds = dict.fromkeys(BURST_TYPES.get(x, '') for x in e.text(3).split('&') if x != '0')
            only = {'1': 'physical', '2': 'magic', '3': 'hybrid'}.get(e.text(2), '')
            notes = (f"{'/'.join(filter(None, kinds)) or only} limit bursts",) if kinds or only else \
                ('limit bursts that are not physical, magic or hybrid',) if e.text(2) == '4' else ()
            if e.text(1) != '0' and who != 's':  # a list of limit bursts; a boost for itself lists its own
                owners = sorted({game.burst_owners[x] for x in e.text(1).split('&') if x in game.burst_owners})
                notes = (f"limit bursts of {', '.join(owners) if 0 < len(owners) < 4 else 'certain units'}",)
            top = tidy((e[4] + e[5] * e[7] / e[6]) / 100) if e.kind == '1023' and e[6] else 0
            undispellable = e.text(7 if e.kind == '171' else 12) == '0'
            # Boosts add up, except those with the same key.
            yield f'lbmod {e.text(6) if e.kind == "171" else "morale"}', [tidy(e[4] / 100)], turns(e[5] if e.kind == '171' else e[9]), \
                (*fixed(undispellable), *notes), top
        elif e.kind == '120':
            yield 'lbdmg', [tidy(e[1])], turns(e[2]), fixed(e.text(4) == '0'), 0
        elif e.kind == '95' and any(first(8)):
            yield 'imbue', [int(x > 0) for x in first(8)], turns(e[9]), both_sides, 0
        elif e.kind in KILLERS:
            races = [0] * RACES
            for race, x in (map(num, text.split('&')) for text in e.params[:8] if '&' in text):
                for i in range(RACES) if race == 0 else [int(race) - 1]:  # 0: every race
                    races[i] = max(races[i], tidy(x))
            if any(races):
                yield 'killer', races, turns(e[9]), (KILLERS[e.kind],), 0
        elif e.kind == '54':
            yield 'mirage', [int(abs(e[1]))], turns(e[2]), fixed(e[3] == 1), 0
        elif e.kind in MITIGATION and e[1] > 0:
            yield MITIGATION[e.kind], [tidy(e[1])], turns(e[2]), fixed(len(e.params) > 3 and e.text(4) == '0'), 0
        elif e.kind == '127':
            yield 'barrier', [tidy(e[1])], turns(e[2]), (), 0
        elif e.kind == '1018':
            yield 'barrier', [tidy(e[1])], turns(e[6]), (), tidy(e[1] + e[2] * e[4] / e[3])


def always(turns_, use):
    """How well the effect can be kept up: 2 always, 1 with gaps, 0 only a few times per battle."""
    if turns_ >= FOREVER:
        return 2
    if use.uses:
        return 0
    if use.src.startswith(('hit', 'turn ')) or use.src in ('mania', 'evoke'):
        return 1
    return 2 if turns_ >= use.cd else 1


def support(game, forms):
    """Entries [kind, target, values, turns, up, [cd, uses, first, delay], source, name, forms, needs, notes, highest] of a unit."""
    found = {}
    away = 0  # turns a unit has to stay out of its Brave Shift form
    for form in forms:
        shifted = 2 if form[IS_SHIFT] == '1' else 1
        if shifted == 2:
            away = game.shifts.get(form.get(SHIFT), ('', [0, 0, 0]))[1][2:3] or [0]
            away = away[0]
        for e, who, use in effects(game, form):
            for kind, v, lasts, notes, top in values(game, e, who):
                key = (kind, who, tuple(v), lasts, always(lasts, use), (use.cd, use.uses, use.first, use.delay), use.src, use.name, use.needs,
                       notes, top)
                found[key] = found.get(key, 0) | shifted
    # A skill can need several effects for the killers of many races.
    races = {}
    for key in [k for k in found if k[0] == 'killer']:
        same = (*key[:2], *key[3:], found.pop(key))
        races[same] = tuple(map(max, key[2], races.get(same, key[2])))
    found.update(((*same[:2], v, *same[2:-1]), same[-1]) for same, v in races.items())
    # An amplify for "LB/abilities" and one for "LB/magic" with the same numbers are one buff for every kind of attack, as are killers for
    # physical and magic damage.
    for key in list(found):
        one, other = TWINS.get(key[0], (None, None))
        if one and key[9][-1] == one:
            twin = (*key[:9], (*key[9][:-1], other), key[10])
            if twin in found:
                found[(*key[:9], key[9][:-1], key[10])] = found[key] | found.pop(twin)
                del found[key]
    entries = [[k[0], k[1], list(k[2]), k[3], min(k[4], 1) if mask == 2 and k[3] <= away else k[4], list(k[5]), k[6], k[7], mask, list(k[8]),
                list(k[9]), k[10]] for k, mask in found.items()]
    keep = [a for i, a in enumerate(entries) if not any(beats(b, a) and (not beats(a, b) or j < i) for j, b in enumerate(entries) if j != i)]
    for x in keep:
        x[0] = x[0].split()[0]
    return sorted(keep, key=lambda x: (KINDS.index(x[0]), 'atoxrs'.index(x[1]), -max(x[2]), -x[4], -x[3]))


def beats(a, b):
    """a is at least as good as b in every way, so b says nothing new."""
    reach = {'a': 'atoxrs', 't': 'txr', 'o': 'oxrs', 'x': 'xr', 'r': 'r', 's': 's'}
    limits = lambda x: [n for n in x[10] if n != '*']
    free, gauge = (lambda x: x[6].startswith(('start', 'turn'))), ('burst', 'super')  # what costs no turn, what costs a full gauge
    source = a[6] == b[6] or a[4] == 2 and (free(a) or not free(b)) and (a[6] not in gauge or b[6] in gauge)
    return a[0] == b[0] and b[1] in reach[a[1]] and all(x >= y for x, y in zip(a[2], b[2])) and a[3] >= b[3] and a[4] >= b[4] \
        and (a[5][0] <= b[5][0]) and (not a[5][1] or 0 < b[5][1] <= a[5][1]) and a[5][3] <= b[5][3] and (a[5][2] == 0 or a[5][2] == b[5][2]) \
        and a[8] & b[8] == b[8] and set(a[9]) <= set(b[9]) | {'upgraded'} and limits(a) in ([], limits(b)) and ('*' in a[10] or '*' not in b[10]) \
        and a[11] >= b[11] and source
