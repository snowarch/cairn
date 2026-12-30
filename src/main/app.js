// Everything the interface and the command line can ask for.
import { randomUUID } from 'node:crypto'
import { watchFile, unwatchFile } from 'node:fs'
import { join } from 'node:path'
import { getSettings, setSettings, inData, readJson, save, version } from './store.js'
import { Engine, update, installedVersion } from './engine.js'
import * as data from './data.js'
import * as market from './market.js'
import * as trade from './trade.js'
import * as builds from './builds.js'
import * as game from './game.js'

export function createApp(emit = () => {}) {
  // `live` follows what the player does; `jobs` holds a copy of the build for the long measurements.
  const live = new Engine('live')
  const jobs = new Engine('jobs')
  let build = null // { id, name, source, xml, base, snapshot, baseStats, past, future, revision }
  let jobsRevision = null
  let revision = 0

  /* ---------------------------------------------------------------- build */

  const view = () => build && {
    id: build.id, name: build.name, source: build.source, snapshot: build.snapshot, base: build.baseSnapshot,
    changed: build.xml !== build.base, undo: build.past.length, redo: build.future.length, revision,
  }

  async function settle(snapshot, { history = true } = {}) {
    const { xml } = await live.call('xml')
    if (history && xml !== build.xml) { build.past.push(build.xml); build.past = build.past.slice(-60); build.future = [] }
    build.xml = xml
    build.snapshot = snapshot
    revision++
    await builds.store(card(), xml)
    return view()
  }
  const card = () => {
    const s = build.snapshot
    return { id: build.id, name: build.name, source: build.source, class: s.ascendancy ?? s.class, level: s.level, skill: s.skill, damage: s.stats.dps || s.stats.hit, perHit: !s.stats.dps, ehp: s.stats.TotalEHP }
  }

  async function show(id, name, source, { xml, file }, base) {
    const snapshot = await live.call('open', { name, xml: xml ?? EMPTY, file })
    const current = (await live.call('xml')).xml
    name ||= snapshot.ascendancy ?? snapshot.class
    build = { id, name, source, xml: current, base: base ?? current, snapshot, baseSnapshot: snapshot, past: [], future: [] }
    if (base && base !== xml) {
      build.baseSnapshot = await jobs.call('open', { name, xml: base })
      jobsRevision = null
    }
    revision++
    await builds.store(card(), current)
    if (!base) await save(inData('builds', `${id}.base.xml`), current)
    follow()
    setSettings({ last: id })
    return view()
  }

  // A build that came from a file is read again when Path of Building saves it.
  let followed = null
  function follow() {
    const path = build?.source?.type === 'file' ? build.source.path : null
    if (path === followed) return
    if (followed) unwatchFile(followed)
    followed = path
    if (path) watchFile(path, { interval: 2000 }, (now, before) => { if (now.mtimeMs && now.mtimeMs !== before.mtimeMs) emit('source-changed', build.id) })
  }

  async function sync() {
    if (!build) throw new Error('no build')
    if (jobsRevision === revision) return
    const target = revision
    await jobs.call('open', { name: build.name, xml: build.xml })
    jobsRevision = target
  }
  let queue = Promise.resolve()
  // Long measurements run one after the other, each on the build as it is when its turn comes.
  const measure = (method, params, onPartial) => (queue = queue.catch(() => {}).then(async () => { await sync(); return jobs.call(method, params, onPartial) }))
  const alone = work => (queue = queue.catch(() => {}).then(async () => { jobsRevision = null; return work() }))

  const league = async () => {
    if (getSettings().league) return getSettings().league
    const list = await market.leagues()
    return (list.find(l => l.current && !/^HC |Hardcore|Standard/.test(l.name)) ?? list.find(l => l.current) ?? list[0]).name
  }

  /* ------------------------------------------------------------------ log */

  const session = new game.Session()
  let reading = false
  let passives = []
  const log = new game.Log(async (events, first) => {
    for (const e of events) session.add(e)
    if (first) return emit('session', await api.session())
    passives.push(...events.filter(e => e.type === 'passive'))
    const level = events.findLast(e => e.type === 'level')
    if (level && build && getSettings().liveTree && level.name === (build.name || '') && level.level !== build.snapshot.level) emit('build', await settle(await live.call('set', { level: level.level })))
    if (passives.length && build && getSettings().liveTree) {
      const ids = await passiveIds()
      const add = new Set(), remove = new Set()
      for (const p of passives.splice(0)) {
        const id = ids[p.id]
        if (!id) continue
        if (p.on) { add.add(id); remove.delete(id) } else { remove.add(id); add.delete(id) }
      }
      if (add.size + remove.size) emit('build', await settle(await live.call('retree', { add: [...add], remove: [...remove] })))
    }
    emit('session', await api.session())
  }, last => { if (last) session.add(last) })
  let idIndex
  const passiveIds = async () => idIndex ??= Object.fromEntries(Object.entries((await data.tree()).nodes).map(([id, n]) => [n.id, +id]))

  /* ------------------------------------------------------------------ api */

  const EDITS = new Set(['set', 'equip', 'allocate', 'retree', 'modernize', 'class', 'gem'])
  const MEASURES = new Set(['skills', 'weights', 'power', 'supports', 'rate'])
  const READS = new Set(['item', 'compare', 'node', 'gemdetail'])

  const api = {
    async boot() {
      const engine = await installedVersion()
      const found = game.find()
      if (found.log && !reading) { reading = true; log.start(found.log).catch(() => {}) }
      return { version, engine, settings: getSettings(), builds: await builds.list(), game: found }
    },
    async update() { return update((done, total) => emit('update', { done, total })) },
    settings: patch => setSettings(patch),
    async setLog({ path }) { await setSettings({ logPath: path }); session.reset(); await log.start(path); return game.find() },
    leagues: () => market.leagues(),
    league,

    builds: () => builds.list(),
    pobBuilds: () => builds.pobBuilds(),
    async open({ id }) {
      const entry = (await builds.list()).find(b => b.id === id)
      const xml = await builds.load(id)
      const base = await builds.load(`${id}.base`).catch(() => xml)
      return show(id, entry.name, entry.source, { xml }, base)
    },
    async import({ text, path, name, into }) {
      const found = path ? await builds.readFrom(path) : await builds.read(text)
      // The same link or file again is the same character, newer.
      const same = b => found.source && b.source && (b.source.url ?? b.source.path) === (found.source.url ?? found.source.path)
      const old = (await builds.list()).find(b => into ? b.id === into : same(b))
      const title = old?.name ?? name ?? found.name ?? nameOf(found) ?? ''
      return show(old?.id ?? randomUUID().slice(0, 8), title, found.source ?? old?.source ?? null, found)
    },
    // The same character again, from where it came: a link or a file that changed.
    async refresh() {
      const { source, id } = build
      if (!source) throw new Error('source')
      return api.import({ into: id, ...(source.type === 'file' ? { path: source.path } : { text: source.url }) })
    },
    async create({ class: name, ascendancy }) {
      const id = randomUUID().slice(0, 8)
      await show(id, ascendancy ?? name, null, { xml: EMPTY })
      const { classes } = await data.tree()
      const index = classes.findIndex(c => c.name === name)
      const snapshot = await live.call('class', { class: index, ascendancy: classes[index].ascendancies.filter(Boolean).findIndex(a => a.name === ascendancy) + 1 })
      await settle(snapshot, { history: false })
      build.base = build.xml; build.baseSnapshot = build.snapshot
      await save(inData('builds', `${id}.base.xml`), build.xml)
      return view()
    },
    async rename({ id, name }) { if (build?.id === id) build.name = name; return builds.rename(id, name) },
    async remove({ id }) {
      const entry = (await builds.list()).find(b => b.id === id)
      const [xml, base] = [await builds.load(id), await builds.load(`${id}.base`).catch(() => null)]
      await builds.remove(`${id}.base`)
      return { list: await builds.remove(id), removed: { entry, xml, base } }
    },
    async restore({ entry, xml, base }) { if (base) await save(inData('builds', `${entry.id}.base.xml`), base); return builds.store(entry, xml) },
    async duplicate() {
      const names = (await builds.list()).map(b => b.name)
      const stem = build.name.replace(/ \d+$/, '')
      let n = 2; while (names.includes(`${stem} ${n}`)) n++
      return show(randomUUID().slice(0, 8), `${stem} ${n}`, null, { xml: build.xml })
    },
    current: view,
    async travel({ to }) {
      const [from, back] = to === 'undo' ? [build.past, build.future] : [build.future, build.past]
      if (!from.length) return view()
      back.push(build.xml)
      return settle(await live.call('open', { name: build.name, xml: from.pop() }), { history: false })
    },
    async reset() { return settle(await live.call('open', { name: build.name, xml: build.base })) },
    async pin() {
      build.base = build.xml; build.baseSnapshot = build.snapshot
      await save(inData('builds', `${build.id}.base.xml`), build.xml)
      return view()
    },
    code: () => builds.encode(build.xml),
    async plan() { return game.savePlan(build.name, (await live.call('plan', { name: build.name })).file) },

    async engine({ method, params }, progress) {
      if (EDITS.has(method)) return settle(await live.call(method, params))
      if (MEASURES.has(method)) return measure(method, params, progress)
      if (READS.has(method)) return live.call(method, params)
      throw new Error(`method ${method}`)
    },
    async config(params) {
      const result = await live.call('config', params)
      if (result.snapshot) { await settle(result.snapshot); emit('build', view()) }
      return result.sections
    },

    tree: ({ version } = {}) => data.tree(version),
    art: () => data.artIndex(),
    keywords: () => data.keywords(),
    async gem(params) {
      if (build) return live.call('gemdetail', params)
      return alone(async () => { await jobs.call('open', { name: '', xml: EMPTY }); return jobs.call('gemdetail', params) })
    },
    async library() {
      const path = inData('cache', `library-${await installedVersion()}.json`)
      const known = await readJson(path)
      if (known) return known
      const list = await alone(async () => { await jobs.call('open', { name: '', xml: EMPTY }); return jobs.call('library') })
      await save(path, JSON.stringify(list))
      return list
    },

    async currency() { return market.currency(await league()) },
    async history() { return market.history(await league()) },
    async uniques() { return market.uniques(await league()) },
    async rates() { return market.rates(await league()) },

    // What to buy for a slot, up to a price in Exalted Orbs. PoB weighs every modifier for this build; the site
    // finds pieces that have the ones that count, and each of them is then tried on.
    async upgrades({ slot, price, status = 'securable', here, light }, progress) {
      const { damageWeight, defenceWeight } = getSettings()
      const { query, mods } = await measure('search', { slot, damage: damageWeight, defence: defenceWeight }, () => progress?.('weighing'))
      const where = await league()
      query.status = { option: status }
      delete query.filters.misc_filters
      if (price) query.filters.trade_filters = { filters: { price: { max: price } } }
      // With an account signed in the site takes the whole weighted search; without one, only a few filters.
      const whole = trade.link(where, { query, sort: { 'statgroup.0': 'desc' } })
      const worth = await trade.describeStats(mods)
      if (!here) return { link: whole, mods: worth }
      progress?.('searching')
      const must = await granting(slot)
      const found = await trade.candidates(where, query.filters, status, worth, { light, must })
      if (!found.length && must.length && price) {
        const [from] = await priced(where, [await trade.cheapest(where, query.filters, status, must)].filter(Boolean))
        return { link: whole, mods: worth, offers: [], from: from?.price }
      }
      progress?.('rating')
      const verdicts = found.length ? await measure('rate', { items: found.map(o => o.raw), slot }) : []
      return { link: whole, mods: worth, offers: await priced(where, found.map((o, i) => ({ ...o, verdict: verdicts[i] || null })).filter(o => o.verdict)), until: found.until }
    },
    async similar({ raw, item, share = 0.8 }) {
      item ??= await live.call('item', { raw })
      const filters = await trade.filtersFor(item)
      for (const f of filters) if (f.value !== undefined) f.min = Math.abs(f.value) < 5 ? f.value : Math.floor(f.value * share)
      return trade.link(await league(), trade.itemQuery(item, filters, { count: Math.max(2, Math.ceil(filters.filter(f => f.on).length * 0.7)) }))
    },

    // An item copied in the game: what it is, what it is worth and what it would do for the build.
    async check({ text }) {
      const seen = readCopied(text)
      if (!seen) throw new Error('item')
      const where = await league()
      if (!seen.gear) {
        const { list } = await market.currency(where)
        const found = list.find(c => c.name === seen.name)
        return { kind: 'currency', name: seen.name, stack: seen.stack, price: found?.price ?? null, day: found?.day ?? null, art: found?.art, id: found?.id }
      }
      const item = await live.call('item', { raw: text })
      const [filters, known, compare] = await Promise.all([
        trade.filtersFor(item).catch(() => []),
        item.rarity === 'UNIQUE' ? market.uniques(where).catch(() => []) : [],
        build ? live.call('compare', { raw: text }).catch(() => null) : null,
      ])
      return { kind: 'gear', item, filters, unique: known.find(u => u.name === item.title)?.price ?? null, compare }
    },
    async listings({ item, filters, count, status, here }) {
      const where = await league()
      const query = trade.itemQuery(item, filters, { count, status })
      if (!here) return { link: trade.link(where, query) }
      const found = await trade.search(where, query)
      return { link: found.link, total: found.total, offers: await priced(where, await trade.offers(found.id, found.ids.slice(0, 10))) }
    },
    async uniqueLink({ name, base }) { return trade.link(await league(), trade.itemQuery({ rarity: 'UNIQUE', title: name, base })) },
    // Where others play this class: the page is opened for the player, never read by the app.
    async othersLink({ who }) {
      const slug = (await league()).toLowerCase().replace(/^(hc|ssf) (.*)$/, '$2$1').replace(/[^a-z]/g, '')
      return `https://poe.ninja/poe2/builds/${slug}?class=${encodeURIComponent(who)}`
    },
    async offerLink({ offer }) { return trade.link(await league(), trade.exact(offer)) },

    // Another build, to see what separates it from this one and what each part of it would do here.
    async target({ text, id, path }) {
      const found = id ? { xml: await builds.load(id) } : path ? await builds.readFrom(path) : await builds.read(text)
      return alone(async () => {
        const snapshot = await jobs.call('open', { name: '', xml: found.xml ?? EMPTY, file: found.file })
        const { xml } = await jobs.call('xml')
        const parts = {}
        for (const part of ['tree', 'skills', 'items']) {
          try { parts[part] = (await jobs.call('open', { name: '', xml: mix(build.xml, xml, [part]) })).stats } catch {}
        }
        return { xml, snapshot, parts }
      })
    },
    async adopt({ xml, parts }) { return settle(await live.call('open', { name: build.name, xml: mix(build.xml, xml, parts) })) },

    async session() {
      const names = await data.areas().catch(() => ({}))
      const s = session.view()
      return { ...s, areas: s.areas.map(a => ({ ...a, name: names[a.id] ?? a.id })) }
    },
  }

  // When the piece worn gives the skill the build is measured by, whatever takes its place has to give it too.
  async function granting(slot) {
    const { items, groups, skill } = build.snapshot
    const main = groups.find(g => g.main)
    const worn = items.find(i => i.slot === slot)?.item
    if (!worn || main?.itemId !== worn.id) return []
    return (await trade.statsOf(worn.mods.filter(m => m.text.includes(skill)))).slice(0, 1)
  }

  async function priced(where, list) {
    const [names, rates, all] = await Promise.all([trade.currencyNames().catch(() => ({})), market.rates(where).catch(() => ({ exalted: 1 })), market.currency(where).catch(() => ({ list: [] }))])
    const byName = Object.fromEntries(all.list.map(c => [c.name, c.price]))
    return list.map(o => ({ ...o, price: o.amount == null ? null : o.amount * (rates[o.currency] ?? byName[names[o.currency]] ?? NaN) || null }))
  }

  return { api, stop() { live.stop(); jobs.stop(); log.stop(); if (followed) unwatchFile(followed) } }
}

const EMPTY = '<?xml version="1.0" encoding="UTF-8"?>\n<PathOfBuilding2><Build level="1" targetVersion="0_1" className="Witch" ascendClassName="None"/></PathOfBuilding2>'

const nameOf = ({ file }) => { try { return JSON.parse(file).name } catch { return null } }

// Takes whole parts of one build into another. Jewels stay with the gear they belong to.
export function mix(mine, theirs, parts) {
  const section = (xml, tag) => xml.match(new RegExp(`<${tag}\\b[^>]*?(?:/>|>[\\s\\S]*?</${tag}>)`))?.[0]
  let out = mine
  const put = (tag, value) => { const old = section(out, tag); if (old && value) out = out.replace(old, () => value) }
  if (parts.includes('items')) put('Items', section(theirs, 'Items'))
  if (parts.includes('skills')) put('Skills', section(theirs, 'Skills'))
  const sockets = xml => section(xml, 'Sockets')
  if (parts.includes('tree')) {
    let tree = section(theirs, 'Tree')
    if (tree && !parts.includes('items')) { const old = sockets(tree); if (old) tree = tree.replace(old, () => sockets(mine) ?? '<Sockets/>') }
    put('Tree', tree)
  } else if (parts.includes('items')) {
    const [old, next] = [sockets(out), sockets(theirs)]
    if (old && next) out = out.replace(old, () => next)
  }
  return out
}

// The text the game copies with Ctrl+C. Gear goes on to PoB, the rest is looked up by name.
export function readCopied(text) {
  const lines = text.trim().split(/\r?\n/).map(l => l.trim())
  const rarity = lines.findIndex(l => l.startsWith('Rarity: '))
  if (rarity < 0 || !lines[rarity + 1]) return null
  const kind = lines[rarity].slice(8)
  const type = lines.find(l => l.startsWith('Item Class: '))?.slice(12) ?? ''
  const stack = lines.find(l => l.startsWith('Stack Size: '))?.match(/([\d.,]+)\//)
  return {
    name: lines[rarity + 1], rarity: kind, type, stack: stack ? Number(stack[1].replace(/[.,]/g, '')) : 1,
    gear: ['Normal', 'Magic', 'Rare', 'Unique'].includes(kind) && !/Waystone|Tablet|Relic|Map|Currency|Omen|Gem|Rune|Soul Core|Idol|Key|Fragment|Logbook/i.test(type),
  }
}
