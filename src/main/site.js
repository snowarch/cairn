// The trade site, asked as little as possible. What was seen already answers first; what has to be asked stays under
// the limits the site announces in every answer, with room left for the player's browser and other tools.
import { inData, readJson, request, save } from './store.js'
import { offer, savedLink, SITE } from './trade.js'

const SEARCH_AGE = 10 * 60e3
const OFFER_AGE = 30 * 60e3
const KEPT = 1000
// The limits it announces are not all: with too many requests in a row, of any kind, it shuts the door for ten minutes.
// It does not say how many that is.
const PACE = [[9, 15], [24, 60]]
// A wait longer than this is told to the player instead of kept quiet.
const PATIENCE = 4e3

export function readLimits(headers) {
  const names = (headers.get('x-rate-limit-rules') ?? '').split(',').filter(Boolean)
  const parse = key => (headers.get(key) ?? '').split(',').filter(Boolean).map(rule => rule.split(':').map(Number))
  return {
    rules: names.flatMap(n => parse(`x-rate-limit-${n}`)).map(([hits, seconds]) => [Math.max(1, Math.floor(hits * 0.8)), seconds]),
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
export function waitFor(limit, now) {
  let wait = limit.until - now
  for (const [hits, seconds] of limit.rules) {
    const recent = limit.sent.filter(t => now - t < seconds * 1000 + 500)
    if (recent.length >= hits) wait = Math.max(wait, recent[recent.length - hits] + seconds * 1000 + 500 - now)
  }
  return wait
}

const later = until => Object.assign(new Error('limit'), { until })
export function createSite({ send = request, now = Date.now, sleep = ms => new Promise(done => setTimeout(done, ms)), memory = {}, keep = () => {} } = {}) {
  memory.limits ??= {}; memory.searches ??= {}; memory.offers ??= {}
  const limit = kind => memory.limits[kind] ??= { rules: [[2, 5]], sent: [], until: 0 }
  limit('all').rules = PACE

  let line = Promise.resolve()
  const ask = (kind, url, options) => (line = line.catch(() => {}).then(async () => {
    const mine = [limit(kind), limit('all')]
    const wait = Math.max(...mine.map(l => waitFor(l, now())))
    if (wait > PATIENCE) throw later(now() + wait)
    if (wait > 0) await sleep(wait)
    for (const l of mine) l.sent = [...l.sent, now()].slice(-300)
    let answer
    try { answer = await send(url, options) } catch (error) { if (!error.status) throw error; answer = error }
    const { rules, used } = readLimits(answer.headers)
    if (rules.length) mine[0].rules = rules
    mine[0].sent = absorb(mine[0].sent, used, now())
    if (answer.status === 429) {
      const until = now() + (Number(answer.headers.get('retry-after')) || 60) * 1000
      ;(rules.length ? mine[0] : mine[1]).until = until
      tidy()
      throw later(until)
    }
    if (answer instanceof Error) { let said; try { said = JSON.parse(answer.body).error.message } catch {} throw new Error(said ?? answer.message) }
    return answer.json()
  }))

  function tidy() {
    const old = (entry, age) => now() - entry.at > age
    for (const [key, entry] of Object.entries(memory.searches)) if (old(entry, SEARCH_AGE)) delete memory.searches[key]
    const list = Object.values(memory.offers).filter(o => !old(o, OFFER_AGE)).sort((a, b) => b.at - a.at).slice(0, KEPT)
    memory.offers = Object.fromEntries(list.map(o => [o.id, o]))
    keep(memory)
  }

  return {
    async search(league, query) {
      const key = `${league} ${JSON.stringify(query)}`
      const had = memory.searches[key]
      if (had && now() - had.at < SEARCH_AGE) return had
      const found = await ask('search', `${SITE}/api/trade2/search/poe2/${encodeURIComponent(league)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(query),
      })
      memory.searches[key] = { id: found.id, total: found.total, ids: found.result, link: savedLink(league, found.id), at: now() }
      tidy()
      return memory.searches[key]
    },
    // Ten at a time, and only the ones not seen in the last half hour. `kind` is what they can be found by later.
    async offers(search, ids, kind) {
      const fresh = id => memory.offers[id] && now() - memory.offers[id].at < OFFER_AGE
      const missing = ids.filter(id => !fresh(id))
      for (let i = 0; i < missing.length; i += 10) {
        const { result } = await ask('fetch', `${SITE}/api/trade2/fetch/${missing.slice(i, i + 10).join(',')}?query=${search.id}&realm=poe2`)
        for (const entry of result) if (entry?.item) memory.offers[entry.id] = { ...offer(entry), kind, at: now() }
        tidy()
      }
      return ids.map(id => memory.offers[id]).filter(Boolean)
    },
    seen: kind => Object.values(memory.offers).filter(o => o.kind === kind && now() - o.at < OFFER_AGE),
  }
}

const path = inData('cache', 'trade.json')
export const openSite = async () => createSite({ memory: await readJson(path, {}), keep: memory => save(path, JSON.stringify(memory)) })
