// What the app knows about the game, always taken from public sources at run time:
// GGG's passive tree export, and RePoE for item names, sizes and art.
import { cached } from './store.js'

const TREE = 'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/'
// Builds of older patches keep the tree they were made on. GGG has no export older than 0.4.
const REFS = { '0_4': '0.4.0', '0_5': '0.5.5' }
const REPOE = 'https://repoe-fork.github.io/poe2/'
const DAY = 86400

// GGG marks its keywords as [Id|Text] or [Text].
export const plain = text => String(text).replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1')

export const treeRef = version => REFS[version] ?? 'main'
export const tree = version => cached(`${TREE}${treeRef(version)}/data.json`, {
  ttl: DAY,
  keep(raw) {
    const nodes = {}
    for (const [id, n] of Object.entries(raw.nodes)) {
      if (n.x === undefined) continue
      nodes[id] = {
        id: n.id, name: plain(n.name), icon: n.icon, stats: (n.stats ?? []).flatMap(s => plain(s).split('\n')), x: n.x, y: n.y, g: n.group, o: n.orbit,
        out: (n.out ?? []).map(Number), arcs: n.connections?.filter(c => c.orbit).map(c => [+c.to, c.orbit, c.orbitX, c.orbitY]),
        type: n.classStartIndex ? 'class' : n.isAscendancyStart ? 'start' : n.isKeystone ? 'keystone' : n.isMastery ? 'mastery'
          : n.isJewelSocket ? 'jewel' : n.isNotable ? 'notable' : n.isGenericAttribute ? 'attribute' : 'normal',
        asc: n.ascendancyId, effect: n.activeEffectImage, flavour: n.flavourText?.map(plain), free: n.isFree, hidden: n.hideConnection,
        only: n.unlockConstraint?.ascendancy, choice: n.isMultipleChoiceOption || n.isMultipleChoice, blighted: n.isBlighted, starts: n.classStartIndex,
        recipe: n.recipe, gem: n.grantedSkill && plain(n.grantedSkill.typeLine ?? ''),
      }
    }
    const groups = Object.fromEntries(Object.entries(raw.groups).map(([id, g]) => [id, [g.x, g.y]]))
    const choices = Object.fromEntries(Object.values(raw.skillOverrides ?? {}).map(o => [o.name, { icon: o.icon, stats: (o.stats ?? []).map(plain) }]))
    const classes = raw.classes.map(c => ({
      name: c.name, swaps: c.overridePairs ?? {},
      ascendancies: c.ascendancies.map(a => a && ({ id: a.id, name: a.name, x: a.offsetX, y: a.offsetY, swaps: Array.isArray(a.overridePairs) ? {} : a.overridePairs ?? {} })),
    }))
    return { nodes, groups, choices, classes }
  },
})
// path: <ref>/<file>
export const treeAsset = path => cached(`${TREE}${path.replace('/', '/assets/')}`, { ttl: DAY * 7, raw: true })

const webp = dds => dds?.replace(/\.dds$/, '.webp')

// name -> [art, width, height]
export const itemArt = () => cached(`${REPOE}base_items.min.json`, {
  ttl: DAY,
  keep: raw => Object.fromEntries(Object.entries(raw).filter(([, i]) => i.name && i.visual_identity?.dds_file && i.release_state !== 'unreleased')
    .map(([id, i]) => [id, [i.name, webp(i.visual_identity.dds_file), i.inventory_width, i.inventory_height, i.item_class]])),
})
export const uniqueArt = () => cached(`${REPOE}uniques.min.json`, {
  ttl: DAY,
  keep: raw => Object.fromEntries(Object.values(raw).filter(u => u.visual_identity && !u.is_alternate_art)
    .map(u => [u.name, [webp(u.visual_identity.dds_file), u.inventory_width, u.inventory_height]])),
})
export const gemArt = () => cached(`${REPOE}skill_gems.min.json`, {
  ttl: DAY,
  keep: raw => Object.fromEntries(Object.entries(raw).filter(([, g]) => g.icon_dds_file || g.base_item?.id).map(([id, g]) => [id, webp(g.icon_dds_file)])),
})
export const art = path => cached(REPOE + path.split('/').map(encodeURIComponent).join('/'), { ttl: Infinity, raw: true })

// Everything the interface needs to draw an item by its name.
export async function artIndex() {
  const [items, uniques, gems] = await Promise.all([itemArt(), uniqueArt(), gemArt()])
  const bases = {}
  for (const [, [name, path, w, h]] of Object.entries(items)) bases[name] ??= [path, w, h]
  // Some lineage supports have no icon of their own, only the gem as it lies in the inventory.
  for (const [id, path] of Object.entries(gems)) if (/\/$|\/Blank\w+Support/.test(path) && items[id]) gems[id] = items[id][1]
  return { bases, uniques, gems }
}

export const keywords = () => cached(`${REPOE}keywords.min.json`, { ttl: DAY })
export const augments = () => cached(`${REPOE}augments.min.json`, { ttl: DAY })
export const areas = () => cached(`${REPOE}world_areas.min.json`, {
  ttl: DAY, keep: raw => Object.fromEntries(Object.entries(raw).map(([id, a]) => [id, a.name])),
})
