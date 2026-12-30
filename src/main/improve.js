// Everything the player could do to the character, apart from pieces on sale: what it costs, in Exalted Orbs, and what
// to get for it.
import { currency, uniques } from './market.js'

export const KINDS = ['support', 'anoint', 'passives', 'rune', 'unique', 'quality', 'gemquality']
const POLISH = { armour: "Armourer's Scrap", weapon: "Blacksmith's Whetstone", caster: "Arcanist's Etcher" }
const PRISM = "Gemcutter's Prism"

// Path of Building calls the emotions by their last word; the exchange sells each by its whole name.
const emotion = name => name.match(/^(?!Ancient )(?:\w+ )?Liquid (\w+)$/)?.[1]

export async function prices(league) {
  const [{ list }, known] = await Promise.all([currency(league), uniques(league).catch(() => [])])
  const goods = Object.fromEntries(list.map(c => [c.name, c]))
  const emotions = Object.fromEntries(list.filter(c => emotion(c.name)).map(c => [emotion(c.name), c]))
  const unique = Object.fromEntries(known.filter(u => u.price).map(u => [`${u.name}|${u.base}`, u.price]))
  const named = Object.fromEntries(known.filter(u => u.price).map(u => [u.name, u.price]))
  const skillGems = list.flatMap(c => { const m = c.name.match(/^Uncut (Skill|Spirit) Gem \(Level (\d+)\)$/); return m ? [[m[1] === 'Spirit', +m[2], c]] : [] })
  const uncut = list.flatMap(c => { const m = c.name.match(/^Uncut Support Gem \(Level (\d+)\)$/); return m ? [[+m[1], c]] : [] })
  const price = {
    names: [...Object.keys(goods), ...Object.keys(emotions), ...Object.keys(named)],
    // -> { cost, upTo, buy: [{ name, count, price, art }] }; null when nobody sells it.
    of(idea) {
      const bill = this.one(idea)
      if (!bill || !Array.isArray(idea.bring)) return bill
      // A new piece takes the runes and the anoint of the old one, bought again. What nobody sells is left out.
      const extra = idea.bring.map(b => this.one(b)).filter(Boolean)
      return { ...bill, cost: bill.cost + extra.reduce((sum, b) => sum + b.cost, 0), buy: [...bill.buy, ...extra.flatMap(b => b.buy)] }
    },
    one(idea) {
      const bill = (list, extra) => list.every(([c]) => c) ? {
        cost: list.reduce((sum, [c, count]) => sum + c.price * count, 0), buy: list.map(([c, count]) => ({ name: c.name, art: c.art, id: c.id, count, price: c.price })), ...extra,
      } : null
      if (idea.kind === 'passives') return { cost: 0, buy: [] }
      if (idea.kind === 'item') return { cost: idea.price, buy: [] }
      if (idea.kind === 'unique') { const price = unique[`${idea.name}|${idea.base}`] ?? named[idea.name]; return price ? { cost: price, buy: [] } : null }
      if (idea.kind === 'rune') return bill([[goods[idea.name], 1]])
      if (idea.kind === 'anoint') {
        const count = {}
        for (const name of idea.recipe) count[name] = (count[name] ?? 0) + 1
        return bill(Object.entries(count).map(([name, n]) => [emotions[name], n]))
      }
      // How much each one raises depends on the piece: this is the most it can take.
      if (idea.kind === 'quality') return bill([[goods[POLISH[idea.with]], idea.to - idea.from]], { upTo: true })
      if (idea.kind === 'gemquality') return bill([[goods[PRISM], idea.to - idea.from]], { upTo: true })
      if (idea.kind === 'skill') { const gem = skillGems.filter(([spirit, level]) => spirit === !!idea.spirit && level >= idea.level).sort((a, b) => a[2].price - b[2].price)[0]; return bill([[gem?.[2], 1]]) }
      if (idea.lineage) return bill([[goods[idea.name], 1]])
      const gem = uncut.filter(([level]) => level >= idea.tier).sort((a, b) => a[1].price - b[1].price)[0]
      return bill([[gem?.[1], 1]])
    },
  }
  return price
}
