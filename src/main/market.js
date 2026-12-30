// Prices. Everything that trades in the Currency Exchange comes from GGG's own hourly
// digest; uniques come from poe2scout.com. All values are in Exalted Orbs.
import { cached, pool } from './store.js'
import { itemArt } from './data.js'

const EXCHANGE = 'https://web.poecdn.com/api/currency-exchange/poe2/'
const SCOUT = 'https://api.poe2scout.com/poe2/Leagues'
export const EXALTED = 'Metadata/Items/Currency/CurrencyAddModToRare'
export const DIVINE = 'Metadata/Items/Currency/CurrencyModValues'
export const CHAOS = 'Metadata/Items/Currency/CurrencyRerollRare'
const HOUR = 3600

// One hour of trades -> { league: { itemId: [price, volume] } }, by volume traded.
export function digest({ markets }) {
  const leagues = {}
  for (const m of markets) (leagues[m.league] ??= []).push(m)
  const out = {}
  for (const [league, list] of Object.entries(leagues)) {
    const rate = { [EXALTED]: 1 }
    for (const money of [DIVINE, CHAOS]) {
      const m = list.find(x => x.market_pair.includes(money) && x.market_pair.includes(EXALTED))
      if (m?.volume_traded[money] && m.volume_traded[EXALTED]) rate[money] = m.volume_traded[EXALTED] / m.volume_traded[money]
    }
    const sums = {}
    for (const { market_pair: [a, b], volume_traded: volume } of list) {
      for (const [item, money] of [[a, b], [b, a]]) {
        if (item in rate || !rate[money] || !volume[item] || !volume[money]) continue
        const sum = sums[item] ??= [0, 0]
        sum[0] += volume[money] * rate[money]
        sum[1] += volume[item]
      }
    }
    const prices = Object.fromEntries(Object.entries(rate).map(([id, price]) => [id, [price, 0]]))
    for (const [item, [paid, amount]] of Object.entries(sums)) prices[item] = [paid / amount, amount]
    out[league] = prices
  }
  return out
}

const at = hour => cached(`${EXCHANGE}${hour}`, { ttl: Infinity, keep: digest })
async function latest() {
  const now = Math.floor(Date.now() / 1000 / HOUR) * HOUR
  for (let back = 1; back <= 4; back++) {
    try { return { hour: now - back * HOUR, prices: await at(now - back * HOUR) } } catch (error) { if (back === 4) throw error }
  }
}

export async function currency(league) {
  const [{ hour, prices }, items] = await Promise.all([latest(), itemArt()])
  const day = await at(hour - 24 * HOUR).catch(() => ({}))
  const now = prices[league] ?? {}
  const before = day[league] ?? {}
  const list = []
  for (const [id, [price, volume]] of Object.entries(now)) {
    const [name, art, , , type] = items[id] ?? []
    if (!name) continue
    list.push({ id, name, art, type, price, volume, day: before[id] ? price / before[id][0] * 100 - 100 : null })
  }
  return { hour, divine: now[DIVINE]?.[0] ?? null, chaos: now[CHAOS]?.[0] ?? null, list }
}

// Two samples a day for a week: { itemId: [price | null, …] }, oldest first.
export async function history(league) {
  const { hour } = await latest()
  const hours = Array.from({ length: 15 }, (_, i) => hour - (14 - i) * 12 * HOUR)
  const samples = []
  await pool(hours, 4, async (h, i) => { samples[i] = (await at(h).catch(() => ({})))[league] ?? {} })
  const ids = new Set(samples.flatMap(s => Object.keys(s)))
  return { hours, series: Object.fromEntries([...ids].map(id => [id, samples.map(s => s[id]?.[0] ?? null)])) }
}

export async function uniques(league) {
  const items = await cached(`${SCOUT}/${encodeURIComponent(league)}/Items`, {
    ttl: HOUR,
    keep: raw => (Array.isArray(raw) ? raw : raw.Items).filter(i => i.Name && i.Type).map(i => ({ name: i.Name, base: i.Type, category: i.CategoryApiId, price: i.CurrentPrice })),
  })
  return items
}

export async function rates(league) {
  const { prices } = await latest()
  const now = prices[league] ?? {}
  return { exalted: 1, divine: now[DIVINE]?.[0] ?? null, chaos: now[CHAOS]?.[0] ?? null }
}

export const leagues = () => cached(SCOUT, { ttl: HOUR * 6, keep: raw => raw.map(l => ({ name: l.Value, current: l.IsCurrent })) })
