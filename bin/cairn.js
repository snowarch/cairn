#!/usr/bin/env node
// The same answers as the window, as JSON, for a terminal or an assistant.
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { createApp } from '../src/main/app.js'
import { getSettings, root } from '../src/main/store.js'

const HELP = `cairn <command>

  open                         the window
  check                        the window with the item in the clipboard; bind it to a key
  builds                       saved builds
  import <link|code|file>      read a character and make it the current one
  use <id>                     make a saved build the current one
  stats                        numbers, gear, skills and warnings of the current build
  worth                        what each piece worn gives
  best [damage|defence]        passives that add most per point
  supports [skill]             supports that fit a skill, measured
  item [file]                  an item copied in the game: price and effect on the build (stdin without a file)
  upgrades <slot> <price>      pieces on sale that improve the build; price as 50ex or 2div
  price <name>                 currency or unique, by part of its name
  session                      areas, times and deaths of today
  code                         Path of Building code of the current build
`
const [command, ...args] = process.argv.slice(2)
const { api, stop } = createApp()
const print = value => value !== '' && console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2))
const current = async () => {
  const list = await api.builds()
  const entry = list.find(b => b.id === getSettings().last) ?? list[0]
  if (!entry) throw new Error('No build yet: cairn import <link>')
  return (await api.open({ id: entry.id })).snapshot
}
function electron(...extra) {
  const local = join(root, 'node_modules/.bin/electron')
  const found = existsSync(local) ? local : process.env.PATH.split(delimiter).flatMap(dir => { try { return readdirSync(dir).filter(f => /^electron\d*(\.exe)?$/.test(f)).map(f => join(dir, f)) } catch { return [] } })
    .sort((a, b) => (+b.match(/(\d*)(\.exe)?$/)[1] || 0) - (+a.match(/(\d*)(\.exe)?$/)[1] || 0))[0]
  if (!found) throw new Error('Electron is missing: npm install')
  spawn(found, [root, ...extra], { detached: true, stdio: 'ignore' }).unref()
  return ''
}
// Under Wayland only the window in front may read the clipboard, so it is read here.
function clipboard() {
  for (const [command, ...args] of [['wl-paste', '--no-newline'], ['xclip', '-selection', 'clipboard', '-o']]) {
    try { return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 }) } catch {}
  }
  return null
}
const ascending = (a, b) => (a.dmgPct ?? 0) + (a.ehpPct ?? 0) - (b.dmgPct ?? 0) - (b.ehpPct ?? 0)

const commands = {
  open: () => electron(),
  check() { const text = clipboard(); return electron(text === null ? '--check' : `--check=${Buffer.from(text).toString('base64')}`) },
  builds: () => api.builds(),
  async import() { const [text] = args; return (await api.import(existsSync(text) ? { path: resolve(text) } : { text })).snapshot.stats },
  async use() { return (await api.open({ id: args[0] })).snapshot.stats },
  async stats() {
    const s = await current()
    return {
      class: s.ascendancy ?? s.class, level: s.level, skill: s.skill, stats: s.stats, warnings: s.warnings,
      gear: s.items.filter(i => i.item).map(i => ({ slot: i.slot, name: i.item.name, mods: i.item.mods.map(m => m.text) })),
      skills: s.groups.filter(g => g.enabled).map(g => ({ skills: g.skills, supports: g.gems.filter(x => x.support).map(x => x.name), main: g.main })),
    }
  },
  async worth() { await current(); return (await api.engine({ method: 'weights' })).sort(ascending) },
  async best() {
    const s = await current()
    const [{ nodes }, tree] = [await api.engine({ method: 'power', params: { stat: args[0] === 'defence' ? 'TotalEHP' : 'damage', depth: 8 } }), await api.tree({ version: s.tree.version })]
    const taken = new Set(s.tree.nodes)
    return nodes.filter(([id, v]) => !taken.has(id) && v > 0 && ['notable', 'keystone'].includes(tree.nodes[id]?.type)).sort((a, b) => b[2] / b[3] - a[2] / a[3]).slice(0, 20)
      .map(([id, , gain, points]) => ({ name: tree.nodes[id].name, points, gain, stats: tree.nodes[id].stats }))
  },
  async supports() {
    const s = await current()
    const group = args.length ? s.groups.find(g => [...g.skills, ...g.gems.map(x => x.name)].some(x => x?.toLowerCase().includes(args.join(' ').toLowerCase()))) : s.groups.find(g => g.main)
    if (!group) throw new Error('No such skill')
    return (await api.engine({ method: 'supports', params: { group: group.index } })).list.slice(0, 25).map(({ name, dmgPct, ehpPct }) => ({ name, dmgPct, ehpPct }))
  },
  async item() { await current().catch(() => {}); return api.check({ text: readFileSync(args[0] ?? 0, 'utf8') }) },
  async upgrades() {
    const price = args.pop().match(/^([\d.]+)(ex|div)$/)
    if (!price) throw new Error('Price as 50ex or 2div')
    await current()
    const rates = await api.rates()
    const { offers, link, until } = await api.upgrades({ slot: args.join(' '), price: +price[1] * (price[2] === 'div' ? rates.divine : 1), here: getSettings().trade === 'here' })
    if (until) console.error(`The trade site asks to wait until ${new Date(until).toLocaleTimeString()}; these were seen before. ${link}`)
    return offers ? offers.filter(o => !o.verdict.lost).sort((a, b) => -ascending(a.verdict, b.verdict)).slice(0, 15).map(o => ({ name: o.name, base: o.base, exalted: o.price, ...o.verdict, mods: o.mods.map(m => m.text), seller: o.seller })) : { link }
  },
  async price() {
    const words = args.join(' ').toLowerCase()
    const [{ list, divine }, uniques] = [await api.currency(), await api.uniques()]
    const found = [...list, ...uniques].filter(x => x.name.toLowerCase().includes(words))
    return found.map(x => ({ name: x.name, base: x.base, exalted: x.price, divine: divine ? x.price / divine : null, day: x.day }))
  },
  async session() { await api.boot(); await new Promise(done => setTimeout(done, 700)); return api.session() },
  async code() { await current(); return api.code() },
}

if (!Object.hasOwn(commands, command ?? '')) { print(HELP); process.exit(command && command !== 'help' ? 1 : 0) }
try { print(await commands[command]()) } catch (error) { console.error(error.message); process.exitCode = 1 } finally { stop() }
process.exit()
