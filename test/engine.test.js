// Against the real Path of Building: needs LuaJIT, and downloads PoB the first time.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const own = !process.env.CAIRN_HOME
process.env.CAIRN_HOME ??= mkdtempSync(join(tmpdir(), 'cairn-'))
const { createApp } = await import('../src/main/app.js')
const events = []
const { api, stop } = createApp((event, payload) => events.push([event, payload]))
test.after(() => { stop(); if (own) rmSync(process.env.CAIRN_HOME, { recursive: true }) })

const WAND = `Rarity: Rare
Test Wand
Bone Wand
Item Level: 80
Implicits: 0
90% increased Spell Damage
+3 to Level of all Lightning Spell Skills`
const engine = (method, params) => api.engine({ method, params })
const damage = v => v.snapshot.stats.dps || v.snapshot.stats.hit
let spark, view

test('a new character of any class', async () => {
  await api.update()
  view = await api.create({ class: 'Monk', ascendancy: 'Invoker' })
  assert.equal(view.snapshot.ascendancy, 'Invoker')
  view = await api.create({ class: 'Sorceress', ascendancy: 'Stormweaver' })
  assert.deepEqual([view.snapshot.class, view.snapshot.ascendancy, view.snapshot.level], ['Sorceress', 'Stormweaver', 1])
})

test('a skill does damage, and grows with level, supports and gear', async () => {
  await engine('set', { level: 80 })
  spark = (await api.library()).gems.find(g => g.name === 'Spark')
  view = await engine('gem', { op: 'group', gemId: spark.gemId })
  const bare = damage(view)
  assert.ok(bare > 0)
  const { list } = await engine('supports', { group: 1 })
  assert.ok(list.length > 20 && list[0].dmgPct > 0)
  view = await engine('gem', { op: 'add', group: 1, gemId: list[0].gemId })
  assert.ok(Math.abs(damage(view) / bare * 100 - 100 - list[0].dmgPct) < 0.5, 'measured what it then does')
})

test('what a comparison says is what wearing the item does', async () => {
  const before = damage(view)
  const { slots: [best] } = await engine('compare', { raw: WAND })
  assert.equal(best.slot, 'Weapon 1')
  view = await engine('equip', { slot: 'Weapon 1', raw: WAND })
  assert.ok(Math.abs(damage(view) / before * 100 - 100 - best.verdict.dmgPct) < 0.5)
  const [{ dmgPct }] = await engine('rate', { items: ['Rarity: Rare\nPlain\nBone Wand\nItem Level: 1\nImplicits: 0'] })
  assert.ok(dmgPct < 0)
})

test('losing the item that gives the main skill is no upgrade', async () => {
  const staff = `Rarity: Rare\nGiver\nAshen Staff\nItem Level: 80\nImplicits: 1\nGrants Skill: Level 18 Firebolt`
  const worn = await engine('equip', { slot: 'Weapon 1', raw: staff })
  const group = worn.snapshot.groups.find(g => g.skills.includes('Firebolt'))
  assert.ok(group, 'the staff gives Firebolt')
  await engine('set', { main: group.index })
  const { slots } = await engine('compare', { raw: WAND, slot: 'Weapon 1' })
  assert.deepEqual([slots[0].verdict.lost, slots[0].verdict.dmgPct], ['Firebolt', -100])
  await api.travel({ to: 'undo' })
  view = await api.travel({ to: 'undo' })
})

test('passives: the way there is counted apart from the node, and every step can be taken back', async () => {
  const tree = await api.tree()
  const { nodes } = await engine('power', { stat: 'damage', depth: 6 })
  const [id, , gain] = nodes.filter(([id, v]) => tree.nodes[id]?.type === 'notable' && v > 0).sort((a, b) => b[2] - a[2])[0]
  const info = await engine('node', { id })
  assert.ok(info.path.length > 1 && info.own && info.verdict.dmgPct > 0)
  const before = damage(view)
  const next = await engine('allocate', { ids: [id] })
  assert.ok(Math.abs(damage(next) / before * 100 - 100 - info.verdict.dmgPct) < 0.5)
  assert.equal(next.snapshot.tree.points.used, info.path.length)
  assert.ok(gain > 0)
  assert.equal(damage(await api.travel({ to: 'undo' })), before)
  assert.equal(damage(await api.travel({ to: 'redo' })), damage(next))
  view = await engine('allocate', { ids: [info.path[0]], toggle: true })
})

test('a plan stays within its price, breaks nothing and is worth what it says', async () => {
  const wand = more => WAND.replace('90%', `${more}%`)
  const item = (slot, raw, cost) => ({ kind: 'item', slot, raw, cost, verdict: { dmgPct: 10, ehpPct: 0 } })
  const before = damage(view)
  const plan = await api.combine({ budget: 100, list: [
    item('Weapon 1', wand(120), 40), item('Weapon 1', wand(400), 900),
    item('Ring 1', 'Rarity: Rare\nTest Loop\nTopaz Ring\nItem Level: 80\nImplicits: 0\n30% increased Lightning Damage', 30),
    // More damage than anything else, and nobody here has the strength for it.
    item('Helmet', 'Rarity: Rare\nTest Helm\nWarrior Greathelm\nItem Level: 80\nImplicits: 0\n300% increased Spell Damage\n+300 to maximum Life', 10),
  ] })
  assert.deepEqual(plan.steps.map(s => s.slot).sort(), ['Ring 1', 'Weapon 1'])
  assert.equal(plan.spent, 70)
  view = await api.adopt({ xml: plan.xml, parts: ['items', 'skills', 'tree'] })
  assert.ok(Math.abs((damage(view) / before - 1) * 100 - plan.verdict.dmgPct) < 0.5)
})

test('the log of the game keeps the passives up to date', async () => {
  const folder = join(process.env.CAIRN_HOME, 'fake-game')
  mkdirSync(folder, { recursive: true })
  const log = join(folder, 'Client.txt')
  writeFileSync(log, '2026/12/30 05:00:00 1 a [INFO Client 1] : Someone (Stormweaver) is now level 80\n')
  await api.setLog({ path: log })
  const { nodes } = await api.tree()
  const { nodes: worth } = await engine('power', { stat: 'damage', depth: 6 })
  const taken = new Set(view.snapshot.tree.nodes)
  const id = worth.map(([id]) => id).find(id => nodes[id]?.type === 'notable' && !taken.has(id))
  const { path } = await engine('node', { id })
  const said = (word, list) => list.map(n => `2026/12/30 05:01:00 2 a [DEBUG Client 1] Successfully ${word} passive skill id: ${nodes[n].id}, name: ${nodes[n].name}\n`).join('')
  appendFileSync(log, said('allocated', [...path].reverse()))
  for (let i = 0; i < 40 && !events.some(([e]) => e === 'build'); i++) await new Promise(done => setTimeout(done, 200))
  assert.ok(path.every(n => api.current().snapshot.tree.nodes.includes(n)))
  events.length = 0
  appendFileSync(log, said('unallocated', [id]))
  for (let i = 0; i < 40 && !events.some(([e]) => e === 'build'); i++) await new Promise(done => setTimeout(done, 200))
  assert.ok(!api.current().snapshot.tree.nodes.includes(id))
})

test('a build comes back the same from its code, and its parts can be tried apart', async () => {
  const mine = api.current()
  const code = await api.code()
  const { snapshot, parts } = await api.target({ text: code })
  assert.equal(snapshot.stats.dps, mine.snapshot.stats.dps)
  for (const part of ['tree', 'skills', 'items']) assert.equal(parts[part].dps, mine.snapshot.stats.dps, part)
})
