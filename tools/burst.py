"""Work out the strongest turn of a unit: its limit burst, or one command that casts abilities or spells, several at once.

The rules are those of the game itself (libgame.so, class and function in brackets):
- Every boost of a modifier adds up, for each damage part of the skill, and applies when the skill, its attack type or its
  effect type is listed. An active boost replaces one with the same key. (BattleUnit::getCoefficientUp)
- With two weapons a physical or hybrid ability is used twice, unless it is one of several casts, or its cooldown or limited
  use forbids that. Magic and limit bursts never are. (BattleUnit::checkIncreaseActionCountInDualWield)
- "Use abilities n times" takes only abilities the unit learned, not those a skill unlocks or an EX bonus gives, unless it
  lists them, and no jumps or songs. (BattleAbilityMenuScene::checkFilterListWhenEnable, isSpecificProcessType)
- A skill with a cooldown can be used once per turn. An ability that is unlocked for one use can still fill every cast of a
  command that lists it. The players' spreadsheet counts Popoi and Akstar that way, too.
- All casts of a turn share the limit burst gauge and the evocation gauge, which holds 10.
- Stored MAG is used up by the next cast, whatever it is. (text of effect type 90)
"""
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from itertools import combinations

from game import BURST, BURST_ELEMENTS, CLASS, IS_SHIFT, MAX_LEVEL, NEEDS, PARAMS, PASSIVE, TYPES, VISION, Effect, num, tidy

COLOR, EQUIPMENT = '6X0fxsdw', 'yY7U9TsP'  # color of magic: 1 white, 2 black, 3 green, 4 blue
COST, GAUGE = 'Q9uV5zqc', 'N85uJT1d'  # "1:evocation gauge" or "2:limit burst gauge" a skill uses up; how much the latter holds
START_LINKS = ('56', '35', '103', '66')  # passives that cast a skill at the start of the battle, after a shift or every turn
# Jumps, songs, items; and 169, which uses up all MP, so no other cast can go with it.
NO_MULTI = {'28', '31', '48', '50', '51', '52', '134', '53', '56', '57', '58', '131', '169'}
JUMPS = {'52', '134'}
ATK, DEF, MAG, SPR = range(4)
ANY = 99  # number of uses
UNLOCKS = {'100': 2, '1006': 2, '98': 2, '168': 5, '97': 3}  # active effects that unlock skills: index of their ids


@dataclass(frozen=True)
class Part:
    """One damage effect. `stats`: one attack stat, or two that count for half each."""
    kind: str
    mod: float
    stats: tuple
    ignore: float = 0  # share of DEF or SPR
    evoke: bool = False
    per_mp: float = 0  # modifier per MP the unit has


@dataclass
class Cast:
    """Something the unit can choose in battle."""
    ids: tuple  # the skill itself first, then the menu entries that lead to it
    name: str
    row: dict
    parts: list
    learned: bool  # by level, not unlocked
    color: str  # of magic, '' for an ability
    uses: int  # per turn
    twice: bool  # with two weapons, when it is the only cast
    boosts: list = field(default_factory=list)  # that it gives for this turn only
    special: bool = False  # can not be one of several casts, unless a command lists it
    stores: float = 0  # MAG in percent, for the next cast
    cost: tuple = ('', 0)  # gauge, amount

    @property
    def attack_class(self):
        return self.row[CLASS]

    @property
    def elements(self):
        found = tuple(i for i, x in enumerate(self.row[BURST_ELEMENTS].split(',')) if x == '1')
        # Only physical and hybrid attacks inherit a weapon element.
        return found if found or self.attack_class not in ('1', '3') else None


@dataclass(frozen=True)
class Boost:
    ids: frozenset
    classes: frozenset
    kinds: frozenset
    value: float
    key: str  # '' for a passive: those all add up

    def fits(self, ids, attack_class, kind):
        return not (self.ids or self.classes or self.kinds) or bool(self.ids & set(ids)) or attack_class in self.classes or kind in self.kinds


@dataclass
class Multi:
    """A command that casts several skills."""
    name: str
    count: int
    types: tuple = ()
    ids: frozenset = frozenset()
    without: frozenset = frozenset()  # ids and names, because some lists lack the ids of upgraded versions
    distinct: bool = False
    colors: tuple = ()

    def takes(self, cast):
        ids = set(cast.ids)
        if cast.name in self.without or ids & self.without:
            return False
        if ids & self.ids:
            return True
        if cast.color:
            return not cast.special and (cast.color in self.colors or cast.color in self.types and cast.learned)
        return '5' in self.types and cast.learned and not cast.special


def listed(text):
    return frozenset(x for x in text.split('&') if x not in ('0', '-1', ''))


def boost(e):
    """The boost of a passive (73) or an active effect: 136 for abilities and magic, 171 for limit bursts. 1022 and 1023 are the same
    with a part that grows with morale, which does not count here."""
    key = {'136': e.text(7), '171': e.text(6), '1022': 'morale', '1023': 'morale'}.get(e.kind, '')
    return Boost(listed(e.text(1)), listed(e.text(2)), listed(e.text(3)), e[4] / 100, key)


def total(boosts, ids, attack_class, kind):
    best = defaultdict(float)
    for i, b in enumerate(boosts):
        if b.fits(ids, attack_class, kind):
            best[b.key or i] = max(best[b.key or i], b.value)
    return sum(best.values())


def damage_parts(types, params, attack_class):
    """Damage effects of a skill that the formula covers. Not among them: a share of the HP of the target, fixed damage,
    damage over time, and all that a certain race takes on top."""
    main = {'2': (MAG,), '3': (ATK, MAG), '4': (MAG,)}.get(attack_class, (ATK,))
    for kind, text in zip(types.split('@'), params.split('@')):
        p = Effect(kind, text.split(','), '1', False, '')
        mod, stats, more = 0, main, {}
        if kind == '1':
            mod, stats = p[7] * (p[6] / 100 if p[6] else 1), (ATK,)
        elif kind == '15':
            mod, stats = p[6], (MAG,)
        elif kind in ('21', '70'):  # ignores part of DEF or SPR
            mod, stats, more = p[3], (ATK,) if kind == '21' else (MAG,), {'ignore': abs(p[4])}
        elif kind in ('22', '23'):  # the higher modifier is for one race
            mod, stats = 100, (ATK,) if kind == '22' else (MAG,)
        elif kind == '25':  # drains HP
            mod = p[2]
        elif kind == '40':  # half of it with ATK, half with MAG
            mod, stats = (p[9] + p[10]) / 2, (ATK, MAG)
        elif kind == '42':  # attacks several times
            mod = p[5] * (p[3] + p[4]) / 2
        elif kind == '43':  # always critical, or misses
            mod = p[3] * 1.5 * (100 - p[4]) / 100
        elif kind in ('52', '134') and len(p.params) > 4:  # jump
            mod = p[5]
        elif kind in ('72', '126'):
            # The first use already has one step, and each use adds one more, up to (times - 1). One use per turn: turn 5 counts.
            base, step, times = (p[3], p[4], p[6]) if kind == '72' else (p[4], p[5], p[7])
            mod, stats = base + step * min(times, 5), (MAG,) if kind == '72' else (max(int(p[1]) - 1, 0),)
        elif kind == '81':  # costs HP
            mod = p[7]
        elif kind == '102' and len(p.params) < 4 or kind == '103':
            mod, stats = p[3], (DEF,) if kind == '102' else (SPR,)
        elif kind in ('112', '113'):  # defeats at once, which bosses resist, or deals damage
            mod, more = p[1], {'ignore': abs(p[4])}
        elif kind == '159':  # fills the break gauge, too
            mod, stats = p[4], (max(int(p[3]) - 1, 0),)
        elif kind == '169' and p[3] == 2:  # turns MP into damage
            mod, stats, more = 0, (max(int(p[1]) - 1, 0),), {'per_mp': p[2] / 100}
        elif kind == '1016':  # grows with morale, which counts as 100%
            mod, stats = p[1], (int(p[3]) - 1,) if p[3] else (ATK, MAG)
        elif kind in ('124', '1024'):
            share = p.text(10 if kind == '124' else 3).split(':')  # of MAG and SPR in percent
            values = (p[8], p[9]) if kind == '124' else (p[1], p[2])
            by = [(num(s) / 100, v, stat) for s, v, stat in zip(share, values, (MAG, SPR)) if num(s)]
            # Two stats count for half each, so a modifier for one of them alone would be twice as high.
            mod, stats, more = sum(s * v for s, v, _ in by), tuple(stat for *_, stat in by), {'evoke': True}
        if mod or more.get('per_mp'):
            yield Part(kind, mod, stats, min(more.pop('ignore', 0), 99) / 100, **more)


class Kit:
    """What one form of a unit can choose in battle, and the boosts that are up before its burst turn."""

    def __init__(self, game, unit):
        self.game = game
        self.usable = game.usable(unit)
        self.gauges = {'1': 10, '2': int(unit[GAUGE])}
        self.armed = any(x.isdigit() and int(x) <= 16 for x in unit[EQUIPMENT].split(','))  # 1 to 16 are weapons
        self.casts, self.multis, self.boosts, self.seen = [], {}, [], set()
        learned = set(game.skills(unit, bonus=False))
        for skill in game.skills(unit):
            self.enter(skill, skill in learned)

    def enter(self, skill, learned):
        """A passive, or an entry of the unit's menu."""
        row = self.game.abilities.get(skill) or self.game.magic.get(skill)
        if not row or skill in self.seen or not self.usable(row.get(NEEDS, '')):
            return
        self.seen.add(skill)
        if row.get(PASSIVE) != '1':
            self.choose(skill, (skill,), learned, ANY, True)
            return
        for e in self.game.split(row, row[PARAMS]):
            if e.kind == '73':
                self.boosts.append(boost(e))
            elif e.kind in ('52', '53', '102'):
                self.multi(skill, e)
            elif e.kind in START_LINKS:
                self.free(e.text(1), once=e.kind == '103')
            elif e.kind == '100' and not e[4]:  # the normal attack is a skill, with any weapon
                self.choose(e.text(1), (e.text(1),), False, 1, bool(e[2]))
            elif e.kind == '10007' and e[3] and e[2] < 100:  # unlocked by a morale the unit starts with
                for x in sorted(listed(e.text(1))):
                    self.enter(x, False)

    def multi(self, skill, e):
        name = self.game.skill_names.get(skill, '')
        if e.kind in ('52', '97'):  # magic
            colors = {'0': ('1', '2', '3'), '1': ('2',), '2': ('1',), '3': ('3',), '4': ('4',)}[e.text(1)]
            self.multis[skill] = Multi(name, int(e[2]), distinct=e.kind == '52' and bool(e[4]), colors=colors)
        elif e.kind in ('53', '98'):  # a list
            self.multis[skill] = Multi(name, int(e[1]), ids=listed(e.text(4)), distinct=bool(e[6 if e.kind == '53' else 8]))
        else:  # whole categories
            without = listed(e.text(3))
            self.multis[skill] = Multi(name, int(e[4]), tuple(e.text(1).split('&')), listed(e.text(2)),
                                       without | {self.game.skill_names.get(x) for x in without}, bool(e[6]))

    def free(self, skill, once=False):
        """A skill that costs no action, because the game casts it. `once`: only at the start of the battle, too early for the
        burst turn, which other boosts need time for."""
        row = self.game.abilities.get(skill)
        if row and skill not in self.seen and self.usable(row.get(NEEDS, '')):
            self.seen.add(skill)
            for e in self.game.split(row, row[PARAMS]):
                self.gain(skill, e, not once)

    def cast_burst(self, burst):
        """A limit burst, used in an earlier turn."""
        for e in self.game.split(self.game.bursts[burst], self.game.burst_params[burst]):
            self.gain(burst, e, False)

    def gain(self, skill, e, free, cast=None):
        """What an active effect leaves behind for the burst turn: boosts, other skills. One that only lasts for its own turn
        counts when it is `free`; else the unit has to use `cast` in the burst turn itself."""
        if e.kind in ('136', '1022') and e.on_self:
            if free or e[5 if e.kind == '136' else 9] != 1:
                self.boosts.append(boost(e))
            elif cast:
                cast.boosts.append(boost(e))
        elif e.kind == '132':  # later, on its own
            self.free(e.text(1))
        elif e.kind == '29':  # one of several skills at random: what it unlocks stays, and a few tries are enough for a likely one
            for option in e.params:
                skill, _, chance = option.partition('&')
                row = self.game.abilities.get(skill)
                if row and num(chance) >= 20:
                    for x in self.game.split(row, row[PARAMS]):
                        self.gain(skill, x, False)
        elif e.kind in UNLOCKS and e.scope != '5':  # 5: only for other allies
            for x in sorted(listed(e.text(UNLOCKS[e.kind])) - {skill}):
                self.enter(x, False)

    def choose(self, skill, ids, learned, uses, twice, cost=''):
        row = self.game.abilities.get(skill) or self.game.magic.get(skill)
        if not row:
            return
        effects = list(self.game.split(row, row[PARAMS]))
        kinds = {e.kind for e in effects}
        cost = row.get(COST) or cost
        twice = twice and self.armed and row[CLASS] in ('1', '3') and not kinds & {'132', '169', '170'}
        cast = Cast(ids, self.game.skill_names.get(skill, ''), row, list(damage_parts(row[TYPES], row[PARAMS], row[CLASS])), learned,
                    row.get(COLOR, ''), uses, twice, special=bool(kinds & NO_MULTI),
                    stores=max((e[2] for e in effects if e.kind == '90'), default=0))
        if cost:
            cast.cost = cost.split(':')[0], int(cost.split(':')[1])
        for e in effects:
            if e.kind in ('130', '157'):  # every n turns, or n times per battle
                times = 1 if e.kind == '130' or not e[8] else max(int(e[4] / (e[5] or 1)), 1)
                self.choose(e.text(1), (e.text(1), *ids), learned, times, twice and bool(e[4 if e.kind == '130' else 7]), cost)
            elif e.kind == '99':  # turns into another skill after certain ones
                for i in (6, 4):
                    self.choose(e.text(i), (e.text(i), *ids), learned, uses, twice, cost)
            elif e.kind in ('44', '45'):  # black magic, or all kinds, twice
                self.multis[skill] = Multi(cast.name, 2, colors=('2',) if e.kind == '44' else ('1', '2', '3'))
            elif e.kind in ('97', '98', '168') and skill in listed(e.text(UNLOCKS[e.kind])):
                self.multi(skill, e)
            else:
                self.gain(skill, e, False, cast)
        if cast.parts or cast.boosts:
            self.casts.append(cast)


def groups(cast):
    """Damage parts by what the formula sees as one kind of damage."""
    out = defaultdict(list)
    jumps = any(p.kind in JUMPS for p in cast.parts)  # apart, because their modifiers do not compare with others
    # Attack class determines killers and fields independently of the stats used for damage.
    for p in cast.parts:
        out[p.stats, p.evoke, cast.attack_class, cast.elements, jumps].append(p)
    return out


def parts_for(cast, group):
    """Damage parts of a cast that count in a turn with this kind of damage: a weapon can have the element that other casts have."""
    found = groups(cast)
    stats, evoke, attack_class, elements, jumps = group
    return found.get(group) or (found.get((stats, evoke, attack_class, None, jumps)) if elements and not jumps else None)


def value(cast, parts, boosts, alone=True):
    """[modifier, what boosts add to it, modifier per MP] of one cast. `alone`: not one of several."""
    times = 2 if cast.twice and alone else 1
    out = [0, 0, 0]
    for p in parts:
        k = times / (1 - p.ignore)
        out[0] += p.mod / 100 * k
        out[1] += total(boosts, cast.ids, cast.attack_class, p.kind) * k
        out[2] += p.per_mp * k
    return out


MP = 7000  # with gear for it; only to choose between skills, the site lets the visitor set it


def worth(v):
    return v[0] + v[1] + v[2] * MP


def best_turn(casts, boosts, group, multi, gauges):
    """([(cast, its share of the damage)] in order, [modifier, from boosts, per MP]) of the best turn with the command `multi`; None: a single skill."""
    allowed = [c for c in casts if (multi is None or multi.takes(c)) and c.cost[1] <= gauges.get(c.cost[0], 0)]
    hitting = [(c, parts) for c in allowed if (parts := parts_for(c, group))]
    if not hitting:
        return None
    count = multi.count if multi else 1
    # Only boosts for one of these attacks are worth a cast. Boosts with the same key do not add up.
    helpers = {}
    for c in allowed if count > 1 else ():
        gain = max(sum(b.value for b in c.boosts if b.fits(h.ids, h.attack_class, p.kind)) for h, parts in hitting for p in parts)
        key = tuple(b.key for b in c.boosts)
        if gain and (key not in helpers or gain > helpers[key][0]):
            helpers[key] = gain, c
    helpers = [c for _, c in sorted(helpers.values(), key=lambda x: (-x[0], -x[1].stores))[:8]]
    best = None

    def turn(first, without):
        order, sums, active, used, left = [], [0, 0, 0], list(boosts), Counter(), dict(gauges)

        def add(c, parts, times):
            nonlocal sums
            gauge, cost = c.cost
            free = min(count - len(order), (1 if multi and multi.distinct else c.uses) - used[c.ids[-1]], left[gauge] // cost if cost else ANY)
            times = min(times, max(free, 0))
            v = value(c, parts, active, count == 1) if parts else [0, 0, 0]
            sums = [a + b * times for a, b in zip(sums, v)]
            if times and cost:
                left[gauge] -= cost * times
            order.extend([(c, worth(v))] * times)
            used[c.ids[-1]] += times
            return times

        for c in sorted(first, key=lambda c: (bool(parts_for(c, group)), c.stores)):
            if add(c, parts_for(c, group), 1):
                active += c.boosts
        for c, parts in sorted(hitting, key=lambda x: -worth(value(*x, active, count == 1))):
            if c is not without:
                add(c, parts, count)
        return [(c, w / (worth(sums) or 1)) for c, w in order], sums

    # The strongest attack can use up a gauge that is worth more for others: try without each one that needs a gauge, too.
    costly = [None, *(c for c, _ in hitting if c.cost[1])] if count > 1 else [None]
    for n in range(min(count - 1, len(helpers)) + 1):
        for first in combinations(helpers, n):
            for without in costly:
                found = turn(first, without)
                if not best or worth(found[1]) > worth(best[1]) + 1e-9:
                    best = found
    return best


def skill_turns(kit, boosts):
    """The best turn without a limit burst for each kind of damage: {group: (command, casts, sums)}."""
    out = {}
    for group in dict.fromkeys(g for c in kit.casts for g in groups(c)):
        for multi in (None, *kit.multis.values()):
            found = best_turn(kit.casts, boosts, group, multi, {'': 0, **kit.gauges})
            if found and worth(found[1]) and (group not in out or worth(found[1]) > worth(out[group][2]) + 1e-9):
                out[group] = (multi and multi.name, *found)
    return out


TURNS = {'3': 5, '92': 9, '93': 9, '149': 4, '163': 5, '172': 3}  # index of how long a buff lasts


def buffs(effects, stat, attack_class, spell=False, skill=False):
    """The best buffs of [(effect, of this form?)] for one kind of damage."""
    out = dict(flat=0, lb=0, killer=0, buff=0, focus=0, imperil=0, evoke=0, jump=0)
    amplify = [0] * 8

    def highest(key, x):
        out[key] = max(out[key], x)

    for e, mine in effects:
        if e.passive:
            if mine and e.kind == '89':
                out['flat'] += e[stat + 1]
            elif mine and e.kind == '17':
                out['jump'] += e[1]
        elif skill and e.kind in TURNS and e[TURNS[e.kind]] == 1:
            continue  # over before the burst turn
        elif e.on_self:
            if e.kind == '120' and not skill:
                highest('lb', e[1])
            elif e.kind == '149' and e.text(1) == str(int(spell)):
                amplify = [max(a, num(x)) for a, x in zip(amplify, e.text(2).split('&') + ['0'] * 8)]
            elif attack_class != '4' and e.kind == ('93' if attack_class == '2' else '92'):
                highest('killer', max([0] + [num(x[2:]) for x in e.params[:8] if x.startswith('0&')]))
            elif e.kind == '3':
                highest('buff', e[stat + 1])
            elif mine and e.kind == '90':  # stored MAG; stored ATK only helps normal attacks
                highest('focus', e[2])
            elif e.kind == '172':
                highest('evoke', e[1])
        elif e.on_enemy and e.kind == '163':
            highest('imperil', e[3])
    return {**out, 'amplify': amplify}


def beats(a, b):
    """Whether attack `a` of a form does at least as much damage as `b` whatever the party, gear and element."""
    if (a['attack_class'] == '4') != (b['attack_class'] == '4'):
        return False
    if (a['stat'], a.get('second'), a['evocation']) != (b['stat'], b.get('second'), b['evocation']) or a['elements'] not in (None, b['elements']):
        return False
    lb = 1 if a.get('skill') == b.get('skill') else 4 if b.get('skill') else 0  # a limit burst has at least +300% damage
    return lb * (a['mod'] + a['boost']) >= b['mod'] + b['boost'] and lb * a['mp'] >= b['mp'] and a.get('jump', 0) >= b.get('jump', 0) and \
        all(a[k] >= b[k] for k in ('killer', 'buff', 'focus', 'imperil', 'evoke')) and \
        all(a.get(k, 0) >= b.get(k, 0) for k in ('buff2', 'focus2')) and all(x >= y for x, y in zip(a['amplify'], b['amplify']))


def attacks(game, unit, other=None):
    """Every attack that can be the unit's best one, with everything of its own that the damage formula uses: its limit burst and
    its strongest turn with other skills, one for each kind of damage. `other` is its other Brave Shift form: buffs stay when a
    unit shifts, so those of both forms count. Passives and stored MAG do not carry over."""
    effects = [(e, True) for e in game.kit(unit)] + [(e, False) for e in (game.kit(other) if other else [])]

    # The master tables also represent a super limit burst as a second form.
    form = 2 if game.lasts_for_burst(unit) else int(unit[IS_SHIFT] == '1')

    def describe(name, group, sums, own, **turn):
        (stat, *second), evoke, attack_class, elements, _ = group
        out = {
            'mod': sums[0], 'boost': sums[1], 'stat': stat, 'base': game.base_stat(unit, stat), 'flat': own['flat'],
            'level': int(unit[MAX_LEVEL]), 'plus': int(unit[VISION] == '2'), **{k: own[k] for k in ('lb', 'killer', 'buff', 'imperil')},
            'focus': own['focus'] if stat == MAG else 0,
            'evocation': int(evoke), 'evoke': own['evoke'] if evoke else 0, 'shift': form, 'mp': sums[2], **turn,
        }
        for s in second:  # the attack uses both stats, half each
            more = buffs(effects, s, attack_class)
            out |= {'second': s, 'base2': game.base_stat(unit, s), 'flat2': more['flat'], 'buff2': more['buff'], 'focus2': own['focus'] if s == MAG else 0}
        return {k: tidy(v) for k, v in out.items()} | {
            'name': name, 'attack_class': attack_class, 'amplify': [tidy(a) for a in own['amplify']], 'elements': None if elements is None else list(elements)}

    burst = game.burst_of(unit, game.kit(unit))
    row = game.bursts[burst]
    lb = Cast((burst, unit[BURST]), game.burst_names.get(burst, ''), row, list(damage_parts(row[TYPES], game.burst_params[burst], row[CLASS])), True, '', 1, False)
    boosts = [boost(e) for e, _ in effects if e.kind in ('171', '1023') and not e.passive and e.on_self]
    out, found = [], {g: value(lb, parts, boosts) for g, parts in groups(lb).items()}
    if found:
        group = max(found, key=lambda g: worth(found[g]))
        out.append(describe(lb.name, group, found[group], buffs(effects, group[0][0], group[2])))
    if form == 2:
        return out
    kit = Kit(game, unit)
    kit.cast_burst(burst)
    boosts = kit.boosts
    if other:
        kit.cast_burst(game.burst_of(other, game.kit(other)))
        boosts = boosts + [b for b in Kit(game, other).boosts if b.key]
    for group, (command, order, sums) in skill_turns(kit, boosts).items():
        spell = bool(max(order, key=lambda x: x[1])[0].color)
        own = buffs(effects, group[0][0], group[2], spell, True)
        # Each cast uses up the MAG that the one before it stored, the first one what the unit stored in an earlier turn.
        stored = [own['focus'], *(c.stores for c, _ in order)]
        own['focus'] = sum(share * x for (_, share), x in zip(order, stored))
        last = order[-1][0]
        jump = 0
        if group[-1]:  # only the jump itself gets the bonus, not other hits of the skill
            parts = groups(last)[group]
            jump = own['jump'] * worth(value(last, [p for p in parts if p.kind in JUMPS], boosts)) / worth(value(last, parts, boosts))
        count = Counter(c.name for c, _ in order)
        name = ', '.join(n + (f' ×{k}' if k > 1 else '') for n, k in count.items())
        out.append(describe(f'{command}: {name}' if command else name, group, sums, own, skill=1,
                            twice=int(len(order) == 1 and last.twice), jump=jump))
    return [a for i, a in enumerate(out) if not any(beats(b, a) and not (beats(a, b) and i < j) for j, b in enumerate(out) if i != j)]
