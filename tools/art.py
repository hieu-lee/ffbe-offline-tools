"""Cut the game's own art into the small WebP files the site uses."""
import io
import plistlib
import re
from functools import cache
from pathlib import Path

from PIL import Image, ImageOps

import cpk


class Packs:
    """Every file in the .cpk packs, by name. The pack with the higher Ver number wins."""

    def __init__(self, paths):
        def version(p):
            m = re.match(r'Ver(\d+)_', p.name)
            return int(m[1]) if m else -1
        self.load = {}
        for p in sorted(paths, key=version):
            self.load.update(cpk.files(p))

    @cache
    def image(self, name):
        return Image.open(io.BytesIO(self.load[name]())).convert('RGBA')

    @cache
    def frames(self, atlas):
        return plistlib.loads(self.load[f'image/ui/{atlas}.plist']())['frames']

    def frame(self, atlas, name):
        """One frame of a texture atlas (.png + .plist)."""
        f = self.frames(atlas)[f'{name}.png']
        x, y, w, h = map(int, re.findall(r'-?\d+', f.get('frame') or f['textureRect'])[:4])
        rotated = f.get('rotated') or f.get('textureRotated')
        im = self.image(f'image/ui/{atlas}.png').crop((x, y, x + (h if rotated else w), y + (w if rotated else h)))
        return im.rotate(90, expand=True) if rotated else im


def strip(images, columns):
    w, h = images[0].size
    out = Image.new('RGBA', (w * columns, h * -(-len(images) // columns)))
    for i, im in enumerate(images):
        out.paste(im, (i % columns * w, i // columns * h))
    return out


def export(paths, unit_ids, out: Path):
    """Write all images; return {unit id: (width, height)} of the battle sprites."""
    packs = Packs(paths)
    ui, sprites, icons = out / 'ui', out / 'unit', out / 'icon'
    for d in (ui, sprites, icons):
        d.mkdir(parents=True, exist_ok=True)
        for old in d.glob('*.webp'):
            old.unlink()

    def save(im, path, **options):
        im.save(path, 'WEBP', method=4, exact=False, **({'lossless': True, 'quality': 60} | options))

    sizes = {}
    for uid in unit_ids:
        im = packs.image(f'unit_ills_{uid}.png')
        im = im.crop(im.getbbox())
        sizes[uid] = im.size
        save(im, sprites / f'{uid}.webp')
        save(packs.image(f'unit_icon_{uid}.png'), icons / f'{uid}.webp', lossless=False, quality=75)

    save(packs.image('image/ui/unit/attribute_icon_40.png'), ui / 'elements.webp', lossless=False, quality=90)
    keys = [packs.frame('sort/sort', f'sort_btn_att{i}_{on}') for on in (1, 2) for i in range(1, 9)]
    save(strip(keys, 8), ui / 'element-keys.webp', lossless=False, quality=80)
    # The buff icons of a battle, in the order of FX in docs/js/ui.js: (sheet, row, column).
    states = [('up', 0, 0), ('up', 7, 6), ('sg_up', 0, 6), ('up', 1, 6), ('up', 2, 3), ('up', 0, 5), ('up', 1, 8), ('sg_up', 3, 6), ('up', 2, 4), ('up', 2, 6),
              ('up', 2, 7), ('up', 2, 1), ('up', 2, 2), ('up', 5, 5), ('up', 2, 0), ('down', 0, 1), ('down', 0, 4), ('sg_down', 2, 0), ('sg_down', 1, 0),
              ('up', 0, 1), ('up', 0, 2), ('up', 0, 3),
              *(('up', 6, x) for x in (5, 6, 7, 4, 1, 0, 2, 8)), ('up', 5, 8), ('up', 5, 7), ('up', 5, 6), ('up', 6, 3)]  # the last row: killers by race
    sheets = {k: packs.image(f"image/battle/{'sg_' if 'sg' in k else ''}state_icon_{k.split('_')[-1]}.png") for k in ('up', 'sg_up', 'down', 'sg_down')}
    save(strip([sheets[k].crop((x * 32, y * 34, x * 32 + 32, y * 34 + 34)) for k, y, x in states], len(states)), ui / 'effects.webp')
    save(packs.image('font/battle_damage_physics.png').crop((0, 0, 420, 54)), ui / 'digits.webp')
    # The icons carry a label at the bottom; cut each one off just above it.
    nav = [('unit_on', 64), ('home_on', 64), ('ranking2', 50), ('gacha_on', 64), ('reward2', 50)]
    save(strip([ImageOps.contain(packs.frame('footer/footer', f'footer_btn_{n}'), (100, 100)).crop((8, end - 64, 92, end))
                for n, end in nav], len(nav)), ui / 'nav.webp', lossless=False, quality=88)

    for name, atlas, frame in (('frame-silver', 'common/common', 'common_frame_silver'),
                               ('frame-gold', 'common/common', 'common_frame_gold'),
                               ('key-off', 'sort/sort', 'sort_btn6_1'), ('key-on', 'sort/sort', 'sort_btn6_2'),
                               ('button', 'common/common', 'button_middle1'),
                               ('ornament', 'common/common3', 'header_DecoFrame')):
        save(packs.frame(atlas, frame), ui / f'{name}.webp')
    save(packs.image('image/ui/common/common_bg.png').convert('RGB'), ui / 'backdrop.webp', lossless=False, quality=45)
    packs.image('image/icon/icon_lapis.png').save(out / 'favicon.png', optimize=True)
    hero = packs.image('image/ui/title/title_bg_8th.png').convert('RGB').crop((0, 60, 640, 760))
    save(hero, ui / 'hero.webp', lossless=False, quality=55)
    return sizes
