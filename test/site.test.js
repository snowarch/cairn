// The trade site, played by a stand-in with the real limits, on a clock of its own. Nothing here goes out.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSite } from '../src/main/site.js'
import { gather } from '../src/main/trade.js'

const LIMITS = { search: [[5, 10, 60], [15, 60, 300], [30, 300, 1800], [300, 21600, 3600]], fetch: [[12, 4, 10], [16, 12, 60], [50, 300, 300], [1000, 21600, 3600]] }
function world({ results = 100 } = {}) {
  let clock = 1e12, serial = 0
  const hits = { search: [], fetch: [] }, refused = []
  const spend = (kind, at = clock) => { hits[kind].push(at); return LIMITS[kind].map(([, seconds]) => hits[kind].filter(t => clock - t < seconds * 1000).length) }
  const send = async url => {
    clock += 250
    const kind = url.includes('/fetch/') ? 'fetch' : 'search'
    const state = spend(kind)
    const over = LIMITS[kind].findIndex(([max], i) => state[i] > max)
    const headers = new Headers({
      'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': LIMITS[kind].map(r => r.join(':')).join(),
      'x-rate-limit-ip-state': LIMITS[kind].map(([, seconds], i) => `${state[i]}:${seconds}:${i === over ? LIMITS[kind][i][2] : 0}`).join(),
    })
    if (over >= 0) { refused.push(clock); headers.set('retry-after', LIMITS[kind][over][2]); throw Object.assign(new Error('HTTP 429'), { status: 429, headers, body: '' }) }
    if (kind === 'search') { serial++; return new Response(JSON.stringify({ id: `s${serial}`, total: results, result: Array.from({ length: Math.min(100, results) }, (_, i) => `s${serial}-${i}`) }), { headers }) }
    const ids = url.match(/fetch\/([^?]+)/)[1].split(',')
    return new Response(JSON.stringify({ result: ids.map(id => ({ id, listing: { price: { amount: 1, currency: 'divine' }, account: { name: 'x' } }, item: { rarity: 'Rare', name: id, typeLine: 'Ruby Ring', baseType: 'Ruby Ring', explicitMods: [{ description: '+50 to maximum Life' }] } })) }), { headers })
  }
  const memory = {}
  const site = createSite({ send, now: () => clock, sleep: async ms => { clock += ms }, memory })
  return { site, memory, refused, spend, hits, asked: () => hits.search.length + hits.fetch.length, pass: ms => { clock += ms }, now: () => clock }
}
const mods = n => Array.from({ length: 12 }, (_, i) => ({ id: `explicit.stat_${n}_${i}`, text: `+# to thing ${i}`, gain: 12 - i, weight: 1 }))
const look = (w, slot, more = {}) => gather(w.site, 'League', { filters: {}, status: 'securable', mods: mods(slot), kind: slot, ...more })

test('one slot is a handful of requests, and none the second time', async () => {
  const w = world()
  const start = w.now()
  assert.equal((await look(w, 'Ring')).until, undefined)
  assert.equal(w.site.seen('Ring').length, 20)
  assert.equal(w.asked(), 3)
  assert.ok(w.now() - start < 3000)
  await look(w, 'Ring')
  assert.equal(w.asked(), 3)
  await look(w, 'Ring', { depth: 2 })
  assert.equal(w.site.seen('Ring').length, 40)
  assert.equal(w.asked(), 6)
})

test('a piece is asked to hold what the one worn now holds', async () => {
  const asked = []
  const site = { search: async (_, { query, sort }) => { asked.push([query.stats, sort]); if (query.stats.flatMap(g => g.filters).length > 6) throw new Error('Query is too complex.'); return { ids: [], total: 0, link: 'l' } }, offers: async () => {} }
  const list = [{ id: 'explicit.a', text: '#% increased Spell Damage', gain: 30, weight: 1 }, { id: 'explicit.b', text: '#% to Cold Resistance', gain: 20, weight: 1 }, ...mods('x')]
  await gather(site, 'League', { filters: {}, status: 'any', mods: list, needs: { Fire: 11.2, Cold: 30 }, light: true })
  const [held, count] = asked.find(([stats]) => stats.length > 1 && stats.flatMap(g => g.filters).length === 6)[0]
  assert.deepEqual(held.filters, [{ id: 'pseudo.pseudo_total_fire_resistance', value: { min: 12 } }, { id: 'pseudo.pseudo_total_cold_resistance', value: { min: 30 } }])
  assert.equal(count.filters.length, 4)
  assert.ok(!count.filters.some(f => f.id === 'explicit.b'))
})

test('playing for six hours next to another trade tool, the site never has to refuse', async () => {
  const w = world()
  const took = { one: [], all: [] }
  let other = w.now()
  const others = () => { while (other < w.now()) { w.spend('search', other); w.spend('fetch', other); other += 300e3 } }
  const until = async work => {
    for (;;) { others(); const { until } = await work(); if (!until) break; w.pass(until - w.now() + 300) }
  }
  const end = w.now() + 6 * 3600e3
  for (let i = 0; w.now() < end; i++) {
    const start = w.now(), all = i % 15 === 0
    if (all) for (let slot = 0; slot < 10; slot++) await until(() => look(w, `all${i}-${slot}`, { light: true }))
    else await until(() => look(w, `slot${i}`))
    took[all ? 'all' : 'one'].push(w.now() - start)
    w.pass(240e3)
  }
  if (process.env.SHOW) console.log(took.one.length, Math.max(...took.one), took.all, w.hits.search.length, w.hits.fetch.length)
  assert.deepEqual(w.refused, [])
  assert.ok(Math.max(...took.one) < 5000, `one slot: ${Math.max(...took.one)} ms`)
  assert.ok(Math.max(...took.all) < 60e3, `every slot: ${Math.max(...took.all)} ms`)
})

test('when the site shuts the door, what was found stays and the answer says until when', async () => {
  const w = world()
  await look(w, 'Belt')
  const shut = createSite({ send: async () => { throw Object.assign(new Error('HTTP 429'), { status: 429, headers: new Headers({ 'retry-after': '600' }), body: '' }) }, now: w.now, memory: w.memory })
  const { until } = await gather(shut, 'League', { filters: {}, status: 'securable', mods: mods('Ring'), kind: 'Ring' })
  assert.equal(until, w.now() + 600e3)
  assert.equal(shut.seen('Belt').length, 20)
  // Nobody knocks again before that, not for a search nor for its results.
  assert.equal((await gather(shut, 'League', { filters: {}, status: 'securable', mods: mods('Boots'), kind: 'Boots' })).until, until)
})
