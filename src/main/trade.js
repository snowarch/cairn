// The official trade site: links to it, and its search when the player asks for results here.
import { cached, inData, readJson, request, save } from './store.js'
import { plain } from './data.js'

const SITE = 'https://www.pathofexile.com'
const DAY = 86400

export const link = (league, query) => `${SITE}/trade2/search/poe2/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(query))}`
export const savedLink = (league, id) => `${SITE}/trade2/search/poe2/${encodeURIComponent(league)}/${id}`

/* The site answers with its limits in the headers: "hits:seconds:penalty" per rule, and how many are used. */
// What was sent is kept on disk, because the window and the command line spend the same allowance.
const limitsPath = inData('cache', 'trade-limits.json')
const limits = await readJson(limitsPath, {})
// Besides the limits it declares, the site closes the door for ten minutes, browser included, to whoever asks too
// much in a minute. It does not say how much that is: this stays well under what was seen to be too much.
const PACE = [[8, 15], [15, 60]]
export function waitFor(limit, now) {
  let wait = limit.until - now
  for (const [hits, seconds] of limit.rules) {
    const recent = limit.sent.filter(t => now - t < seconds * 1000 + 500)
    if (recent.length >= hits) wait = Math.max(wait, recent[recent.length - hits] + seconds * 1000 + 500 - now)
  }
  return wait
}
async function turn(kind) {
  const limit = limits[kind] ??= { rules: [[3, 5]], sent: [], until: 0 }
  const pace = limits.all ??= { sent: [], until: 0 }
  pace.rules = PACE
  const until = Math.max(limit.until, pace.until)
  if (until - Date.now() > 20e3) throw Object.assign(new Error('limit'), { until })
  for (let wait; (wait = Math.max(waitFor(limit, Date.now()), waitFor(pace, Date.now()))) > 0;) await new Promise(done => setTimeout(done, wait))
  for (const l of [limit, pace]) { l.sent.push(Date.now()); l.sent = l.sent.slice(-200) }
  save(limitsPath, JSON.stringify(limits))
  return limit
}
export function readLimits(headers) {
  const names = (headers.get('x-rate-limit-rules') ?? '').split(',').filter(Boolean)
  const parse = key => (headers.get(key) ?? '').split(',').filter(Boolean).map(rule => rule.split(':').map(Number))
  return {
    // One less than allowed: the browser and other tools share the same allowance.
    rules: names.flatMap(n => parse(`x-rate-limit-${n}`)).map(([hits, seconds]) => [Math.max(1, hits - 1), seconds]),
    used: names.flatMap(n => parse(`x-rate-limit-${n}-state`)),
  }
}
// Counts what other tools spent of the same allowance, each hit as recent as its window allows.
export function absorb(sent, used, now) {
  const all = [...sent]
  let inner = 0
  for (const [hits, seconds] of [...used].sort((a, b) => a[1] - b[1])) {
    for (let i = all.filter(t => now - t < seconds * 1000).length; i < hits; i++) all.push(now - inner * 1000 - 1)
    inner = seconds
  }
  return all.sort((a, b) => a - b)
}
async function ask(kind, url, options) {
  const limit = await turn(kind)
  const note = headers => {
    const { rules, used } = readLimits(headers)
    if (rules.length) limit.rules = rules
    limit.sent = absorb(limit.sent, used, Date.now())
    for (const [, , penalty] of used) if (penalty) limit.until = Math.max(limit.until, Date.now() + penalty * 1000)
  }
  const response = await fetchRaw(url, options)
  note(response.headers)
  if (response.status === 429) {
    console.error('trade limit', kind, response.headers.get('x-rate-limit-ip'), response.headers.get('x-rate-limit-ip-state'), response.headers.get('retry-after'))
    limit.until = Date.now() + (Number(response.headers.get('retry-after')) || 60) * 1000
    if (!response.headers.get('x-rate-limit-rules')) limits.all.until = limit.until
    save(limitsPath, JSON.stringify(limits))
    throw Object.assign(new Error('limit'), { until: limit.until })
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error?.message ?? `HTTP ${response.status}`)
  return body
}
async function fetchRaw(url, options) {
  try { return await request(url, options) } catch (error) {
    if (!error.status) throw error
    return new Response(error.body, { status: error.status, headers: error.headers })
  }
}

export async function search(league, query) {
  const found = await ask('search', `${SITE}/api/trade2/search/poe2/${encodeURIComponent(league)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(query),
  })
  return { id: found.id, total: found.total, ids: found.result, link: savedLink(league, found.id) }
}

export async function offers(searchId, ids) {
  const out = []
  for (let i = 0; i < ids.length; i += 10) {
    const { result } = await ask('fetch', `${SITE}/api/trade2/fetch/${ids.slice(i, i + 10).join(',')}?query=${searchId}&realm=poe2`)
    for (const entry of result) if (entry?.item) out.push(offer(entry))
  }
  return out
}

// Pieces with the modifiers that count most: the cheapest, the dearest within the price, and the best rolls.
// The site takes eight filters from someone who is not signed in, so a second search covers the ones left out.
const WIDTH = 8
const RARE = /^(Legacy of |#% increased bonuses gained from )/
export async function candidates(league, filters, status, mods, { light, must = [] } = {}) {
  const useful = mods.filter(m => m.id.startsWith('explicit.') && m.gain > 0 && !RARE.test(m.text))
  const ask = (stats, sort) => search(league, { query: { status: { option: status }, filters, stats: [stats] }, sort })
  const found = []
  if (must.length) {
    const with_ = { type: 'and', filters: must.map(id => ({ id })) }
    found.push(await ask(with_, { price: 'desc' }))
    if (found[0].total > 10) for (const m of useful.slice(0, light ? 1 : 3)) found.push(await ask(with_, { [`stat.${m.id}`]: 'desc' }))
  } else if (useful.length) {
    const some = (list, min) => ({ type: 'count', value: { min: Math.min(min, list.length) }, filters: list.map(m => ({ id: m.id, value: { min: Math.floor(m.gain / m.weight * 0.6 * 100) / 100 } })) })
    const top = useful.slice(0, WIDTH)
    const others = [...useful.slice(0, 3), ...useful.slice(WIDTH, WIDTH * 2 - 3)]
    let min = 4, first
    do first = await ask(some(top, --min), { price: light ? 'desc' : 'asc' }); while (first.total < 5 && min > 1)
    found.push(first)
    if (!light && first.total > 20) found.push(await ask(some(top, min), { price: 'desc' }), await ask(some(top, min), { [`stat.${top[0].id}`]: 'desc' }))
    if (!light && others.length > 3) found.push(await ask(some(others, Math.max(2, min)), { price: 'desc' }))
  }
  const seen = new Set()
  const out = []
  for (const { id: search, ids: all } of found) {
    const ids = all.slice(0, 20).filter(id => !seen.has(id))
    for (const id of ids) seen.add(id)
    try { out.push(...await offers(search, ids)) } catch (error) { if (!out.length) throw error; out.until = error.until; break }
  }
  return out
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
export async function cheapest(league, filters, status, must) {
  const { trade_filters, ...rest } = filters
  const found = await search(league, { query: { status: { option: status }, filters: rest, stats: [{ type: 'and', filters: must.map(id => ({ id })) }] }, sort: { price: 'asc' } })
  return found.total ? (await offers(found.id, found.ids.slice(0, 1)))[0] : null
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
