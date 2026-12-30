<p align="center"><img src="assets/icon.svg" width="120" alt=""></p>

# Cairn

A companion for **Path of Exile 2** on Linux, Windows and macOS. It reads your character, measures it with the real
[Path of Building](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) engine, and answers the questions that come up while playing: what is worth buying next, which passive to take, what an item is worth.

- **Character**: gear, stats and what every piece gives you.
- **Passives**: the whole tree. Point at a node to see what it changes, with and without the way there; light up the ones that add most damage or defence.
- **Skills**: every support that fits, measured on your build.
- **Upgrades**: set a budget, and it finds pieces on sale, tries each one on your character and sorts them by what they really add. One click opens that offer on the trade site.
- **Compare**: paste somebody's build and see what is missing, what it costs, and what its gear, gems or passives would do on yours.
- **Market**: Currency Exchange and unique prices with their last week.
- **Compendium**: gems, supports, uniques, passives and keywords.
- **Session**: areas, times and deaths, from the game's log.

Every change can be undone, builds can be duplicated and compared, and any of them goes back to the game as a plan for its own Build Planner.

## Install

Packages are in Releases: AppImage, Windows installer and macOS image. The first start downloads Path of Building (about 50 MB).

From source you need Node 24 and a LuaJIT from 2025 or later:

```
npm install
npm start
```

## Bring your character

- Paste a Path of Building code, a link from maxroll, pobb.in, pob.codes or poe2db, or open a `.build` file. poe.ninja [keeps its builds to its own site](https://poe.ninja/docs/api), so there copy the code of the character and paste it.
- Open a build saved by Path of Building. When it is saved again, Cairn offers to update.
- While you play, passives you take or refund are followed through the game's log. It can be turned off in Settings.

`Ctrl+V` with an item copied in the game shows its price and what it would do for you. `Ctrl+K` searches everything. `Ctrl+Z` undoes.

## From a terminal

`bin/cairn.js` gives the same answers as JSON, for scripts and assistants: `stats`, `best`, `supports`, `item`, `upgrades`, `price`, `session`. Bind `cairn check` to a key to see the item you just copied.

## What it reads, and what it never does

| Source | For |
| --- | --- |
| [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) | every calculation |
| [GGG's passive tree export](https://github.com/grindinggear/poe2-skilltree-export) and [Currency Exchange API](https://www.pathofexile.com/developer/docs/reference) | the tree, currency prices |
| [RePoE](https://repoe-fork.github.io/poe2/) | names, sizes and art of items |
| [poe2scout](https://poe2scout.com) | unique prices |
| pathofexile.com/trade2 | listings, only when you ask for them |

Cairn does not click, type, or read the memory or files of the game. It reads `Client.txt`, the clipboard when you ask, and writes a plan to the Build Planner folder when you press the button. Nothing about you is sent anywhere.

The trade site has no public API for tools. The first time, Cairn asks whether to show results in the window, within the limits the site announces, or to open the site instead.

Game text is read in English, so the game client has to be in English for the price of an item and the log.

## Development

No build step: `src/main` is Node, `src/ui` is plain modules with Preact, `engine` is the Lua that talks to Path of Building. `npm test` runs everything against the real engine. `CAIRN_HOME` points the app at another data folder, `CAIRN_LUAJIT` at another LuaJIT.

Tagging `v*` builds the packages and leaves them in a draft release.

## License

MIT. Third-party work is listed in [THIRD_PARTY.md](THIRD_PARTY.md).

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
