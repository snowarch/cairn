import test from 'node:test'
import assert from 'node:assert/strict'
import { sortOut } from '../src/main/crowd.js'
import { digest, DIVINE, EXALTED, CHAOS } from '../src/main/market.js'
import { findStat, itemText, itemQuery, shape, gather } from '../src/main/trade.js'
import { absorb, createSite, readLimits, waitFor } from '../src/main/site.js'
import { decode, encode, siteUrl } from '../src/main/builds.js'
import { parse, Session } from '../src/main/game.js'
import { mix, readCopied } from '../src/main/app.js'

const market = (a, b, x, y, league = 'L') => ({ league, market_pair: [a, b], volume_traded: { [a]: x, [b]: y } })

test('prices come from what was traded, across every coin', () => {
  const { L } = digest({ markets: [market(DIVINE, EXALTED, 10, 3000), market(CHAOS, EXALTED, 100, 2000), market('Rune', DIVINE, 4, 2), market('Rune', EXALTED, 10, 1000), market(DIVINE, EXALTED, 1, 5, 'Other')] })
  assert.equal(L[DIVINE][0], 300)
  assert.equal(L[CHAOS][0], 20)
  assert.equal(L.Rune[0], (2 * 300 + 1000) / 14)
})

test('a market nobody traded in has no price', () => {
  assert.equal(digest({ markets: [market('Rune', EXALTED, 0, 0)] }).L.Rune, undefined)
})

test('hits made by other tools count in the window they belong to', () => {
  const now = 1e6
  const sent = absorb([], [[1, 10, 0], [2, 60, 0], [20, 300, 0]], now)
  assert.equal(sent.length, 20)
  assert.equal(sent.filter(t => now - t < 10e3).length, 1)
  assert.equal(sent.filter(t => now - t < 60e3).length, 2)
})

test('the site limits are read from its headers, with room for others', () => {
  const headers = new Headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '5:10:60,15:60:300', 'x-rate-limit-ip-state': '1:10:0,3:60:0' })
  assert.deepEqual(readLimits(headers), { rules: [[4, 10], [12, 60]], used: [[1, 10, 0], [3, 60, 0]] })
})

test('modifiers find the statistic of the site', () => {
  const all = { explicit: { '#% increased Mana Cost': 'cost', '# to maximum Life': 'life', '#% increased Armour (Local)': 'local', '#% increased Armour': 'global', 'Adds # to # Fire Damage': 'fire' } }
  assert.deepEqual(findStat(all, { kind: 'explicit', text: '+58 to maximum Life' }), { id: 'life', value: 58 })
  assert.deepEqual(findStat(all, { kind: 'explicit', text: '12% reduced Mana Cost' }), { id: 'cost', value: -12 })
  assert.equal(findStat(all, { kind: 'explicit', text: '80% increased Armour' }, true).id, 'local')
  assert.equal(findStat(all, { kind: 'explicit', text: 'Adds 10 to 20 Fire Damage' }).value, 15)
  assert.equal(findStat(all, { kind: 'explicit', text: 'Nothing like it' }), null)
  assert.equal(shape('+1.5% to Fire'), '#% to Fire')
})

test('a listing turns into the text Path of Building reads', () => {
  const text = itemText({ rarity: 'Rare', name: 'Doom Spiral', typeLine: 'Topaz Ring', ilvl: 82, properties: [{ name: '[Quality]', values: [['+10%', 1]] }], requirements: [{ name: 'Level', values: [['60', 0]] }],
    implicitMods: [{ description: '+26% to [Resistances|Lightning Resistance]' }], explicitMods: [{ description: '+58 to maximum Life', flags: { fractured: true } }], corrupted: true })
  assert.equal(text, 'Rarity: Rare\nDoom Spiral\nTopaz Ring\nItem Level: 82\nQuality: 10\nLevelReq: 60\nImplicits: 1\n+26% to Lightning Resistance\n{fractured}+58 to maximum Life\nCorrupted')
})

test('searches ask for uniques by name and for the rest by what counts', () => {
  assert.deepEqual(itemQuery({ rarity: 'UNIQUE', title: 'Reverie', base: 'Shaman Mantle' }).query, { status: { option: 'securable' }, stats: [{ type: 'and', filters: [] }], filters: {}, name: 'Reverie', type: 'Shaman Mantle' })
  const { query } = itemQuery({ rarity: 'RARE', type: 'Ring' }, [{ id: 'a', on: true, min: 5 }, { id: 'b', on: true, min: -3 }, { id: 'c', on: true }, { id: 'd', on: false }], { count: 2 })
  assert.equal(query.filters.type_filters.filters.category.option, 'accessory.ring')
  assert.deepEqual(query.stats[0], { type: 'count', filters: [{ id: 'a', value: { min: 5 } }, { id: 'b', value: { max: -3 } }, { id: 'c' }], value: { min: 2 } })
})

test('builds are read from codes, XML, plans and links', () => {
  const xml = '<?xml version="1.0"?><PathOfBuilding2><Build/></PathOfBuilding2>'
  assert.equal(decode(encode(xml)).xml, xml)
  assert.equal(decode(xml).xml, xml)
  assert.equal(decode('{"name":"x"}').file, '{"name":"x"}')
  assert.throws(() => decode('hello'))
  assert.equal(siteUrl('https://pobb.in/abc_-1'), 'https://pobb.in/pob/abc_-1')
  assert.equal(siteUrl('https://poe.ninja/poe2/pob/1a2b'), null)
  assert.equal(siteUrl('https://maxroll.gg/poe2/pob/xyz'), 'https://maxroll.gg/poe2/api/pob/xyz')
  assert.equal(siteUrl('pob2://pobbin/1a2b'), 'https://pobb.in/pob/1a2b')
  assert.equal(siteUrl('https://example.com/a'), null)
})

test('parts of a build move to another with their jewels', () => {
  const mine = '<P><Tree><Spec nodes="1"><Sockets><Socket nodeId="1" itemId="5"/></Sockets></Spec></Tree><Skills a="1"><Skill/></Skills><Items><Item id="5"/></Items></P>'
  const theirs = '<P><Tree><Spec nodes="2"><Sockets><Socket nodeId="2" itemId="9"/></Sockets></Spec></Tree><Skills a="2"/><Items><Item id="9"/></Items></P>'
  const tree = mix(mine, theirs, ['tree'])
  assert.match(tree, /nodes="2".*nodeId="1".*<Item id="5"/)
  assert.match(mix(mine, theirs, ['skills']), /nodes="1".*<Skills a="2"\/>.*id="5"/)
  assert.match(mix(mine, theirs, ['items']), /nodes="1".*nodeId="2".*<Skills a="1">.*id="9"/)
})

test('copied text is told apart: gear, currency, anything else', () => {
  assert.deepEqual(readCopied('Item Class: Stackable Currency\r\nRarity: Currency\r\nDivine Orb\r\n--------\r\nStack Size: 1,234/10'), { name: 'Divine Orb', rarity: 'Currency', type: 'Stackable Currency', stack: 1234, gear: false })
  assert.equal(readCopied('Item Class: Rings\nRarity: Rare\nDoom Spiral\nTopaz Ring').gear, true)
  assert.equal(readCopied('Item Class: Waystones\nRarity: Rare\nGrim Map\nWaystone (Tier 15)').gear, false)
  assert.equal(readCopied('hola'), null)
})

test('the log gives areas, time, deaths and passives', () => {
  const at = (time, text) => `2026/12/30 05:${time} 123456 abc [INFO Client 212] ${text}`
  const lines = [at('00:00', 'Generating level 80 area "MapBazaar" with seed 1'), at('02:00', ': Bruja has been slain.'), at('03:00', 'Generating level 65 area "HideoutFelled" with seed 2'), at('04:00', 'Generating level 80 area "MapBazaar" with seed 1'),
    at('05:00', ': AFK mode is now ON. Autoreply "x"'), at('07:00', ': AFK mode is now OFF.'), at('08:00', ': Bruja (Infernalist) is now level 93'), at('09:00', ': Friend has been slain.'), at('10:00', 'Generating level 65 area "HideoutFelled" with seed 2')]
  const session = new Session()
  for (const line of lines) session.add(parse(line))
  const view = session.view()
  const map = view.areas.find(a => a.id === 'MapBazaar')
  assert.equal(map.time, 7 * 60e3)
  assert.equal(map.deaths, 1)
  assert.equal(view.deaths, 1)
  assert.deepEqual([view.name, view.level], ['Bruja', 93])
  assert.equal(view.areas.find(a => a.id === 'HideoutFelled').home, true)
  assert.deepEqual(parse(at('00:01', 'Successfully unallocated passive skill id: cold37, name: Echoing Frost')), { type: 'passive', id: 'cold37', on: false, at: +new Date(2026, 11, 30, 5, 0, 1) })
  assert.equal(parse('nothing'), null)
})

test('the trade site is asked at a pace, over any of its windows', () => {
  const limit = { rules: [[2, 10], [3, 60]], sent: [0, 30e3, 35e3], until: 0 }
  assert.equal(waitFor(limit, 36e3), 24500)
  assert.ok(waitFor(limit, 61e3) <= 0)
  assert.equal(waitFor({ rules: [], sent: [], until: 70e3 }, 61e3), 9e3)
})

test('a listing keeps the skills it grants', () => {
  const raw = itemText({ rarity: 'Rare', name: 'Brood Bite', typeLine: 'Bone Wand', grantedSkills: [{ name: 'Grants Skill', values: [['Level 19 Bone Blast', 25]] }], explicitMods: [{ description: '+57 to maximum Mana' }] })
  assert.match(raw, /Implicits: 1\nGrants Skill: Level 19 Bone Blast\n\+57 to maximum Mana/)
})

test('what others use comes from the page as groups, never as players', () => {
  const page = { total: 6090, url: 'https://poe.ninja/x', lists: [
    { title: 'Items', rows: [['Rare Wand', 100], ['Blueflame Bracers', 91], ['Byrnabas', 67], ['Some Relic', 1]] },
    { title: 'Elemental Discharge Linked Gems', rows: [['Zenith II', 91], ["Mórrigan's Insight", 37]] },
    { title: 'Weapon Configuration', rows: [['Wand / Focus', 45], ['Wand', 0.3]] },
  ] }
  const seen = sortOut(page, 'Elemental Discharge')
  assert.deepEqual(seen.uniques, [{ name: 'Blueflame Bracers', share: 91 }, { name: 'Byrnabas', share: 67 }])
  assert.deepEqual([seen.supports.length, seen.share["morrigan's insight"], seen.weapons.length, seen.passives], [2, 37, 1, []])
})
