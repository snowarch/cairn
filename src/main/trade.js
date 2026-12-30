// The official trade site: links to it, what to search for, and what its answers mean. `site.js` asks it.
import { cached } from './store.js'
import { plain } from './data.js'

export const SITE = 'https://www.pathofexile.com'
const DAY = 86400

export const link = (league, query) => `${SITE}/trade2/search/poe2/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(query))}`
export const savedLink = (league, id) => `${SITE}/trade2/search/poe2/${encodeURIComponent(league)}/${id}`

// Looks for pieces that can take the place of the one worn now, `needs` being what that one holds up. By price alone
// would not do: under a budget the site has tens of thousands of pieces, and the dearest are whatever people dump at a
// round number. So it asks for the best rolls of the modifier that counts most here, then for several of those that count
// at once, then for the next ones, for as long as few turn up or more is asked for (`depth`). What it finds
// stays in `site`, also when it asks to wait: then the answer says until when.
const HOLDS = { Fire: 'pseudo.pseudo_total_fire_resistance', Cold: 'pseudo.pseudo_total_cold_resistance', Lightning: 'pseudo.pseudo_total_lightning_resistance', Chaos: 'pseudo.pseudo_total_chaos_resistance', Str: 'pseudo.pseudo_total_strength', Dex: 'pseudo.pseudo_total_dexterity', Int: 'pseudo.pseudo_total_intelligence', Spirit: 'explicit.stat_3981240776', Move: 'explicit.stat_2250533757' }
const RARE = /^(Legacy of |#% increased bonuses gained from )/
const ELEMENT = /to (all Elemental|Fire|Cold|Lightning|(Fire|Cold|Lightning) and \w+) Resistances?$/
const CHAOS = /Chaos Resistances?$/
const ATTRIBUTE = /to (all Attributes|(Strength|Dexterity|Intelligence)( and \w+)?)$/
// The site takes seven filters from someone who is not signed in. Should it take fewer one day, this follows.
let width = 7
// Modifiers that next to nothing on sale has, not worth a search of their own again.
const scarce = new Set()
export async function gather(site, league, { filters, status, mods, must = [], needs, light, depth = 1, kind }) {
  const held = Object.entries(needs ?? {}).map(([what, min]) => ({ id: HOLDS[what], value: { min: Math.ceil(min) } }))
  const holds = ids => held.some(h => ids.includes(h.id))
  const elements = holds([HOLDS.Fire, HOLDS.Cold, HOLDS.Lightning]), attributes = holds([HOLDS.Str, HOLDS.Dex, HOLDS.Int])
  const strong = mods.filter(m => m.id.startsWith('explicit.') && m.gain > 0 && !RARE.test(m.text) && !holds([m.id]) && !(elements && ELEMENT.test(m.text)) && !(holds([HOLDS.Chaos]) && CHAOS.test(m.text)) && !(attributes && ATTRIBUTE.test(m.text)))
  if (!strong.length && !held.length && !must.length) return {}
  const base = [...must.map(id => ({ id })), ...held]
  const least = (m, part) => ({ id: m.id, value: { min: Math.floor(m.gain / m.weight * part * 100) / 100 } })
  const some = (min, part) => () => ({
    stats: [...(base.length ? [{ type: 'and', filters: base }] : []), { type: 'count', value: { min }, filters: strong.slice(0, Math.max(1, width - base.length)).map(m => least(m, part)) }],
    sort: { price: 'desc' },
  })
  const best = m => () => ({ stats: [{ type: 'and', filters: [...base, least(m, 0.4)] }], sort: { [`stat.${m.id}`]: 'desc' } })
  // Pieces that hold resistances have room for less.
  const many = Math.min(strong.length, held.length > 2 ? 1 : held.length ? 2 : 3)
  const several = [some(many, 0.55), ...(many > 1 ? [some(1, 0.55)] : [])]
  const plain = () => ({ stats: [{ type: 'and', filters: base }], sort: { price: 'desc' } })
  const rolls = strong.filter(m => !scarce.has(`${kind} ${m.id}`)).slice(0, 6).map(m => Object.assign(best(m), { of: `${kind} ${m.id}` }))
  const ways = !strong.length ? [plain] : must.length ? [plain, ...rolls] : [...rolls.slice(0, 1), ...several, ...rolls.slice(1)]
  let first, seen = 0
  const look = async way => {
    let found
    for (;;) {
      try { const { stats, sort } = way(); found = await site.search(league, { query: { status: { option: status }, filters, stats }, sort }); break } catch (error) {
        if (!/too complex/i.test(error.message) || width < 4) throw error
        width--
      }
    }
    if (!first?.total) first = found
    if (found.total < 5 && way.of) scarce.add(way.of)
    const ids = found.ids.slice(0, light ? 10 : 20)
    await site.offers(found, ids, kind)
    seen += ids.length
    return ids.length > 0
  }
  try {
    let done = 0, tries = 0
    for (const way of ways) {
      if ((done >= depth && seen >= 10) || tries >= depth + 2) break
      // The second wording is for when the first asked too much.
      if (way === several[1] && seen) continue
      if (await look(way)) done++
      else if (way === plain) break
      tries++
    }
    return { link: first.link, more: !light && depth < ways.length }
  } catch (error) {
    if (!error.until) throw error
    return { link: first?.link, until: error.until }
  }
}

const property = (item, name) => item.properties?.find(p => plain(p.name) === name)?.values[0]?.[0]

const granted = item => (item.grantedSkills ?? []).map(s => `${plain(s.name)}: ${plain(s.values[0][0])}`)

// The text PoB reads, from a listing of the site.
export function itemText(item) {
  const lines = [`Rarity: ${item.rarity}`]
  if (item.name) lines.push(item.name)
  lines.push(item.typeLine)
  for (const [label, name] of [['Charm Slots', 'Charm Slots'], ['Spirit', 'Spirit'], ['Armour', 'Armour'], ['Evasion', 'Evasion Rating'], ['Energy Shield', 'Energy Shield'], ['Radius', 'Radius'], ['Limited to', 'Limited to']]) {
    const value = property(item, name)
    if (value) lines.push(`${label}: ${plain(value)}`)
  }
  if (item.ilvl) lines.push(`Item Level: ${item.ilvl}`)
  const quality = property(item, 'Quality')
  if (quality) lines.push(`Quality: ${quality.replace(/[+%]/g, '')}`)
  if (item.sockets?.length) lines.push(`Sockets: ${item.sockets.map(() => 'S').join(' ')}`)
  const level = item.requirements?.find(r => r.name === 'Level')
  if (level) lines.push(`LevelReq: ${level.values[0][0]}`)
  const text = mod => Object.entries(mod.flags ?? {}).filter(([, on]) => on).map(([flag]) => `{${flag}}`).join('') + plain(mod.description ?? mod)
  const { enchantMods = [], runeMods = [], implicitMods = [], explicitMods = [] } = item
  const skills = granted(item)
  lines.push(`Implicits: ${enchantMods.length + runeMods.length + skills.length + implicitMods.length}`)
  lines.push(...enchantMods.map(m => `{enchant}${text(m)}`), ...runeMods.map(m => `{enchant}{rune}${text(m)}`), ...skills, ...implicitMods.map(text), ...explicitMods.map(text))
  for (const [flag, line] of [['mirrored', 'Mirrored'], ['doubleCorrupted', 'Twice Corrupted'], ['corrupted', 'Corrupted'], ['sanctified', 'Sanctified']]) {
    if (item[flag] && !(flag === 'corrupted' && item.doubleCorrupted)) lines.push(line)
  }
  return lines.join('\n')
}

export function offer({ id, listing, item }) {
  const { price, account } = listing
  return {
    id, raw: itemText(item), name: item.name || item.typeLine, base: item.baseType, rarity: item.rarity.toUpperCase(), icon: item.icon, w: item.w, h: item.h,
    ilvl: item.ilvl, corrupted: item.corrupted, amount: price?.amount, currency: price?.currency, firm: price?.type === '~price',
    seller: account.name, online: !!account.online, instant: listing.method === 'psapi' || !!listing.fee, listed: listing.indexed, whisper: listing.whisper,
    mods: [...granted(item).map(text => ({ text, kind: 'implicit' })), ...['enchantMods', 'runeMods', 'implicitMods', 'explicitMods'].flatMap(list => (item[list] ?? []).map(m => ({
      text: plain(m.description ?? m), kind: list.replace('Mods', ''), tier: m.mods?.[0]?.tier, desecrated: m.flags?.desecrated, fractured: m.flags?.fractured,
    })))],
  }
}

// What the cheapest piece with these modifiers costs, when there is none within the price.
export async function cheapest(site, league, filters, status, must) {
  const { trade_filters, ...rest } = filters
  const found = await site.search(league, { query: { status: { option: status }, filters: rest, stats: [{ type: 'and', filters: must.map(id => ({ id })) }] }, sort: { price: 'asc' } })
  return found.total ? (await site.offers(found, found.ids.slice(0, 1)))[0] : null
}

// A search that finds just this listing, to open it on the site.
export const exact = o => ({
  query: {
    status: { option: 'any' }, stats: [{ type: 'and', filters: [] }],
    ...(o.rarity === 'UNIQUE' || o.rarity === 'RARE' ? { name: o.rarity === 'UNIQUE' ? o.name : undefined, term: o.rarity === 'RARE' ? o.name : undefined } : {}),
    type: o.base,
    filters: { trade_filters: { filters: { account: { input: o.seller } } } },
  },
  sort: { price: 'asc' },
})

/* ---- statistics of the site, by their text ---- */

export const shape = text => text.replace(/[+-]?\d+(?:\.\d+)?/g, '#').replace(/\s+/g, ' ').trim()
const stats = () => cached(`${SITE}/api/trade2/data/stats`, {
  ttl: DAY,
  keep(raw) {
    // The site keeps old modifiers with the words of the new ones: the one in use is also in the other groups.
    const uses = {}
    for (const { entries } of raw.result) for (const e of entries) uses[e.id.split('.')[1]] = (uses[e.id.split('.')[1]] ?? 0) + 1
    const out = { words: {} }
    for (const { id, entries } of raw.result) for (const e of entries) {
      const text = shape(plain(e.text)), had = (out[id] ??= {})[text]
      out.words[e.id] = text
      if (!had || uses[e.id.split('.')[1]] > uses[had.split('.')[1]]) out[id][text] = e.id
    }
    return out
  },
})
const names = () => cached(`${SITE}/api/trade2/data/static`, {
  ttl: DAY, keep: raw => Object.fromEntries(raw.result.flatMap(g => g.entries).filter(e => e.text).map(e => [e.id, e.text])),
})
export const currencyNames = names

// The words of the site for the modifiers of a search, and a typical roll.
export async function describeStats(mods) {
  const { words = {} } = await stats().catch(() => ({}))
  return mods.map(m => ({ ...m, text: words[m.id] ?? m.id, typical: m.weight ? Math.round(m.gain / m.weight * 10) / 10 : null }))
}

const OPPOSITE = [['reduced', 'increased'], ['less', 'more']]
export function findStat(all, mod, local) {
  const value = [...mod.text.matchAll(/[+-]?\d+(?:\.\d+)?/g)].map(m => Number(m[0]))
  const mean = value.length === 2 && /# to #/.test(shape(mod.text)) ? (value[0] + value[1]) / 2 : value[0]
  const kinds = mod.text.startsWith('Grants Skill') ? ['skill'] : mod.kind === 'explicit' ? [mod.fractured && 'fractured', mod.desecrated && 'desecrated', 'explicit'] : [mod.kind]
  for (const kind of kinds.filter(Boolean)) {
    const list = all[kind]
    if (!list) continue
    const text = shape(mod.text)
    for (const t of local ? [`${text} (Local)`, text] : [text, `${text} (Local)`]) if (list[t]) return { id: list[t], value: mean }
    for (const [a, b] of OPPOSITE) {
      const id = text.includes(a) && list[text.replace(a, b)]
      if (id) return { id, value: -mean }
    }
  }
  return null
}

export async function statsOf(mods) {
  const all = await stats()
  return mods.map(m => findStat(all, m)?.id).filter(Boolean).sort((a, b) => b.startsWith('skill') - a.startsWith('skill'))
}

const RESIST = /^\+?(\d+)% to (?:(Fire|Cold|Lightning) and (Fire|Cold|Lightning) Resistances|(Fire|Cold|Lightning|all Elemental) Resistances?)$/
const LIFE = /^\+?(\d+) to maximum Life$/

// The filters a price check starts with. Resistances and life count as totals, the way people pay for them.
export async function filtersFor(item) {
  const all = await stats()
  const list = []
  let resist = 0, life = 0
  for (const mod of item.mods) {
    const r = mod.text.match(RESIST)
    if (r && mod.kind !== 'rune') { resist += r[1] * (r[2] ? 2 : r[4] === 'all Elemental' ? 3 : 1); continue }
    const l = mod.text.match(LIFE)
    if (l && mod.kind !== 'rune') { life += +l[1]; continue }
    if (mod.kind === 'rune' || mod.kind === 'enchant') continue
    const stat = findStat(all, mod, !!(item.weapon || item.armour))
    if (stat) list.push({ id: stat.id, text: mod.text, value: stat.value, min: stat.value === undefined ? null : relax(stat.value), on: mod.kind !== 'implicit', kind: mod.kind })
  }
  if (life) list.unshift({ id: 'pseudo.pseudo_total_life', text: `+${life} total maximum Life`, value: life, min: relax(life), on: true, kind: 'total' })
  if (resist) list.unshift({ id: 'pseudo.pseudo_total_elemental_resistance', text: `+${resist}% total Elemental Resistance`, value: resist, min: relax(resist), on: true, kind: 'total' })
  return list
}
const relax = v => Math.abs(v) < 5 ? v : Math.floor(v * 0.85)

export const CATEGORY = {
  Amulet: 'accessory.amulet', Ring: 'accessory.ring', Belt: 'accessory.belt', Helmet: 'armour.helmet', 'Body Armour': 'armour.chest', Gloves: 'armour.gloves', Boots: 'armour.boots',
  Shield: 'armour.shield', Buckler: 'armour.buckler', Targe: 'armour.targe', Focus: 'armour.focus', Quiver: 'armour.quiver', Wand: 'weapon.wand', Sceptre: 'weapon.sceptre', Staff: 'weapon.staff', Quarterstaff: 'weapon.warstaff',
  Bow: 'weapon.bow', Crossbow: 'weapon.crossbow', Spear: 'weapon.spear', Flail: 'weapon.flail', 'One Hand Mace': 'weapon.onemace', 'Two Hand Mace': 'weapon.twomace', 'One Hand Sword': 'weapon.onesword', 'Two Hand Sword': 'weapon.twosword',
  'One Hand Axe': 'weapon.oneaxe', 'Two Hand Axe': 'weapon.twoaxe', Claw: 'weapon.claw', Dagger: 'weapon.dagger', Talisman: 'weapon.talisman', Jewel: 'jewel', Charm: 'flask.charm', Flask: 'flask',
}

// The search for an item: uniques by name, the rest by category and what its filters ask for.
export function itemQuery(item, filters = [], { count, status = 'securable', price } = {}) {
  const on = filters.filter(f => f.on)
  const query = { status: { option: status }, stats: [], filters: {} }
  if (item.rarity === 'UNIQUE') Object.assign(query, { name: item.title, type: item.base })
  else {
    const category = CATEGORY[item.type]
    query.filters.type_filters = { filters: { rarity: { option: 'nonunique' }, ...(category && { category: { option: category } }) } }
    if (!category) query.type = item.base
  }
  const list = on.map(f => ({ id: f.id, ...(f.min != null && { value: f.min < 0 ? { max: f.min } : { min: f.min } }) }))
  query.stats.push(list.length > 2 && count && count < list.length ? { type: 'count', filters: list, value: { min: count } } : { type: 'and', filters: list })
  if (price) query.filters.trade_filters = { filters: { price: { max: price.amount, ...(price.currency && { option: price.currency }) } } }
  return { query, sort: { price: 'asc' } }
}
