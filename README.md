# FFBE Offline Tools

A static site for everyone who plays Final Fantasy Brave Exvius as FFBE Offline: https://hieu-lee.github.io/ffbe-offline-tools/

- **Team**: pick an element or category and get the strongest damage dealers, plus the leaders, fields and overdrives that cover your party.
- **Damage**: ranking of all Neo Vision units by Max Burst, their strongest turn with a limit burst or other skills, recalculated live when you change party support, gear or enemy.
- **Unit pages**: where a number comes from, what would raise it, what the unit brings.
- **Leaders**: lookup by element and category.
- **Support**: who gives which buff (killers by monster race included), protection or break, how high, for whom, how long and how often. It finds units that have several of them at once, too. The team page uses it to show what a party covers and what it still misses.
- **Calculator**: up to six attacks side by side.

Every list can be narrowed down to units of the old Global version (GL) or those only the Japanese version had (JP). The address of every page can be shared.

## How it works

Plain HTML, CSS and JavaScript in `docs/`, no dependencies and no build step for the code.

`docs/data.json` and `docs/img` are generated from the game: `tools/game.py` reads the decoded master tables, `tools/burst.py` finds the strongest turn of each unit, `tools/support.py` collects what each unit gives a team (`docs/support.json`, loaded only where it is needed), `tools/art.py` cuts the art. `tools/global_units.json` holds the ids of the units Global had, from the [Unit List](https://exvius.fandom.com/wiki/Unit_List) of the Exvius Wiki; all others are marked JP. Only `docs/img/social.jpg`, the preview for shared links, is a screenshot of the site. The damage formulas are those of the [community damage spreadsheet](https://docs.google.com/spreadsheets/d/14g8sRgeXqfHYbm7iCSFgqH9_ZmNSICV0o5iBB9KcUSQ/edit?gid=944290158#gid=944290158), ported to `docs/js/calc.js` and tested against every result stored in it.

```sh
npm start        # http://localhost:8080
npm test         # needs Node 20 or newer

# Regenerate the data. Needs Python 3 with Pillow, and three inputs that are not in this repository.
python3 tools/build.py <folder with mst_decoded/ and text_decoded/> <folder with .cpk packs> <sheet.xlsx>
python3 tools/compare.py <sheet.xlsx> <folder with mst_decoded/ and text_decoded/>   # game values against the sheet's
```

## Credit

Damage formulas: the author of the spreadsheet above and the players who tested units for it.

This is a non-commercial fan project, not made or endorsed by Square Enix or gumi. FINAL FANTASY BRAVE EXVIUS, its art, names and data belong to Square Enix, gumi and their partners.
