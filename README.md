<p align="center"><img src="docs/banner.webp" alt="Cairn"></p>
<p align="center"><b>English</b> · <a href="README.es.md">Español</a></p>

Cairn measures your Path of Exile 2 character with the Path of Building engine and shows what to change next, what it costs and what it does for you.

![Upgrades: a plan that fits a budget](docs/en/upgrades.webp)

**Upgrades.** Set a budget. Cairn tries gear on sale, gems, passives, anoints and runes on your character and puts together what gives most for that money. Each piece opens its own offer on the trade site.

![Compare: what others with the same class and skill use](docs/en/compare.webp)

**Compare.** What people with your class and skill use, how many of them, and what each thing would do on your character. Then an order to follow, with its cost.

| ![Character](docs/en/character.webp) | ![Passives](docs/en/tree.webp) |
| --- | --- |
| **Character.** Your gear and what every piece gives you. | **Passives.** What each node changes, and the ones that add most. |

There are also supports measured one by one, item prices with `Ctrl+V`, currency and unique prices, a compendium, and the areas, times and deaths of your session. Every change can be undone.

## Install

Download `Cairn.AppImage` from [Releases](../../releases/latest), allow it to run and open it. Settings adds it to the programs menu, and new versions take its place with a click. The first start downloads Path of Building, about 50 MB.

Windows and macOS have no package yet. From source it needs Node 24 and LuaJIT 2.1 from 2025 or later:

```
npm install
npm start
```

## Bring your character

Paste a Path of Building code or a link from maxroll, pobb.in, pob.codes or poe2db, or open a build saved by Path of Building. From poe.ninja, copy the code of the character. While you play, the passives you take are followed through the game's log.

Bind `Cairn.AppImage --check` to a key to see the price of the item you just copied in the game. The game has to be in English.

## Where it all comes from

| Source | For |
| --- | --- |
| [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) | every calculation |
| [Grinding Gear Games](https://www.pathofexile.com/developer/docs) | passive tree, Currency Exchange prices |
| pathofexile.com/trade2 | items on sale, when you ask for them |
| [poe.ninja](https://poe.ninja) | what others use, read from the page you open in its window |
| [RePoE](https://repoe-fork.github.io/poe2/) and [poe2scout](https://poe2scout.com) | names and art, unique prices |

The trade site has no public API for tools. Cairn asks first whether to show results in its window, within the limits the site announces, or to open the site instead.

Cairn does not click, type or read the memory of the game, and nothing about you is sent anywhere.

## License

MIT. Third-party work is in [THIRD_PARTY.md](THIRD_PARTY.md). This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
