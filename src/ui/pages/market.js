// What currency and uniques are worth now, and how that moved.
import { html, useStore, useLoad, useState, useMemo, call, n, pct, tone, artUrl, Price, Coin, Spark, Tabs, Busy, Failure, openLink, state, COIN } from '../core.js'
import { artOf } from '../item.js'
import { t } from '../i18n.js'

// Groups of the Currency Exchange, by the item's class or the folder of its art.
const GROUPS = [
  ['currency', c => /^(StackableCurrency|AtlasCurrency)$/.test(c.type) && !/\/(Essence|Breach|Delirium|Ritual|Expedition|Verisium|Abyss)/.test(c.art)], ['Essences', c => /\/Essence/.test(c.art)], ['Omens', c => c.type === 'Omen'],
  ['Runes', c => /\/Runes?\//.test(c.art)], ['Soul Cores', c => c.type === 'SoulCore' && !/\/Runes?\//.test(c.art)], ['Uncut Gems', c => /^Uncut/.test(c.type)], ['Lineage', c => c.type === 'Support Skill Gem'],
  ['Fragments', c => /Fragment|Key|Breachstone|Map/.test(c.type)],
]
const isOther = c => !GROUPS.some(([, test]) => test(c))
const UNIQUES = [['weapon', 'Weapons'], ['armour', 'Armour'], ['accessory', 'Accessories'], ['jewel', 'Jewels'], ['flask', 'Flasks'], ['map', 'Maps'], ['sanctum', 'Relics']]

export function Market() {
  const [kind, setKind] = useState('currency')
  const [group, setGroup] = useState('all')
  const [query, setQuery] = useState('')
  const change = k => { setKind(k); setGroup('all') }
  return html`<div class="page">
    <div class="toolbar">
      <${Tabs} value=${kind} options=${[['currency', t('currency')], ['uniques', t('uniques')]]} onChange=${change} />
      <input type="search" placeholder=${t('search')} value=${query} onInput=${e => setQuery(e.target.value)} autofocus />
      ${kind === 'currency' ? html`<${Tabs} value=${group} options=${[['all', t('all')], ...GROUPS.map(([g]) => [g, g === 'currency' ? t('currency') : g]), ['other', t('others')]]} onChange=${setGroup} />`
        : html`<${Tabs} value=${group} options=${[['all', t('all')], ...UNIQUES]} onChange=${setGroup} />`}
      <${Converter} />
    </div>
    ${kind === 'currency' ? html`<${Currency} group=${group} query=${query} />` : html`<${Uniques} group=${group} query=${query} />`}
  </div>`
}

function Converter() {
  const { rates } = useStore()
  const [amount, setAmount] = useState(1)
  const [from, setFrom] = useState('divine')
  if (!rates?.divine) return null
  const next = { divine: 'exalted', exalted: 'chaos', chaos: 'divine' }
  const inExalted = amount * rates[from]
  return html`<div class="converter"><input type="number" min="0" value=${amount} onInput=${e => setAmount(+e.target.value)} /><button onClick=${() => setFrom(next[from])} title=${t('convert')}><${Coin} kind=${from} /></button><span>=</span>
    ${Object.keys(COIN).filter(k => k !== from).map(k => html`<span class="price">${n(inExalted / rates[k], inExalted / rates[k] < 10 ? 2 : 0)}<${Coin} kind=${k} /></span>`)}</div>`
}

function useSorted(list, first) {
  const [[key, down], setSort] = useState(first)
  const sorted = useMemo(() => [...list].sort((a, b) => {
    const [x, y] = [a[key], b[key]]
    const order = x == null ? 1 : y == null ? -1 : typeof x === 'string' ? x.localeCompare(y) : x - y
    return x == null || y == null ? order : down ? -order : order
  }), [list, key, down])
  const Head = ({ id, children, num }) => html`<th class=${num ? 'num' : ''}><button class=${key === id ? 'on' : ''} onClick=${() => setSort([id, key === id ? !down : id !== 'name'])}>${children}${key === id ? (down ? ' ▾' : ' ▴') : ''}</button></th>`
  return [sorted, Head]
}

function Currency({ group, query }) {
  const prices = useLoad(() => call('currency'), [])
  const past = useLoad(() => call('history'), [])
  const words = query.trim().toLowerCase()
  const test = group === 'all' ? null : group === 'other' ? isOther : GROUPS.find(([g]) => g === group)[1]
  // What is worth divines is followed in divines: in exalted everything seems to rise.
  const coins = past.data?.series['Metadata/Items/Currency/CurrencyModValues']
  const divine = prices.data?.list.find(c => c.id === 'Metadata/Items/Currency/CurrencyModValues')
  const inDivine = c => divine && c !== divine && c.price >= divine.price
  const trend = c => { const s = past.data.series[c.id]; return inDivine(c) && s && coins ? s.map((v, i) => v && coins[i] ? v / coins[i] : null) : s }
  const list = useMemo(() => (prices.data?.list ?? []).map(c => ({ ...c, moved: c.volume * c.price, day: c.day != null && inDivine(c) && divine.day != null ? (1 + c.day / 100) / (1 + divine.day / 100) * 100 - 100 : c.day })).filter(c => (!test || test(c)) && (!words || c.name.toLowerCase().includes(words))), [prices.data, group, words])
  const [sorted, Head] = useSorted(list, ['price', true])
  if (prices.error) return html`<${Failure} error=${prices.error} />`
  if (!prices.data) return html`<${Busy} />`
  return html`<table class="market"><thead><tr><${Head} id="name">${t('name')}<//><${Head} id="price" num>${t('value')}<//><${Head} id="day" num>${t('day')}<//><th>${t('week')}</th><${Head} id="moved" num>${t('volume')}<//></tr></thead>
    <tbody>${sorted.map(c => html`<tr key=${c.id}><td><span class="thing"><img src=${artUrl(c.art)} loading="lazy" alt="" />${c.name}</span></td><td class="num"><${Price} value=${c.price} /></td>
      <td class="num ${tone(c.day ?? 0)}">${pct(c.day)}</td><td>${past.data && html`<${Spark} values=${trend(c)} width=${130} />`}</td><td class="num dim">${c.moved ? html`<${Price} value=${c.moved} />` : ''}</td></tr>`)}</tbody></table>`
}

function Uniques({ group, query }) {
  const uniques = useLoad(() => call('uniques'), [])
  const words = query.trim().toLowerCase()
  const list = useMemo(() => (uniques.data ?? []).filter(u => (group === 'all' || u.category === group) && (!words || `${u.name} ${u.base}`.toLowerCase().includes(words))), [uniques.data, group, words])
  const [sorted, Head] = useSorted(list, ['price', true])
  if (uniques.error) return html`<${Failure} error=${uniques.error} />`
  if (!uniques.data) return html`<${Busy} />`
  return html`<table class="market"><thead><tr><${Head} id="name">${t('name')}<//><${Head} id="base">Base<//><${Head} id="price" num>${t('value')}<//><th></th></tr></thead>
    <tbody>${sorted.map(u => html`<tr key=${u.name + u.base}><td><span class="thing unique"><img src=${artUrl(artOf({ rarity: 'UNIQUE', title: u.name, base: u.base })?.[0])} loading="lazy" alt="" />${u.name}</span></td><td class="dim">${u.base}</td><td class="num"><${Price} value=${u.price} /></td>
      <td class="num"><button class="button small quiet" onClick=${async () => openLink(await call('uniqueLink', { name: u.name, base: u.base }))}>${t('open')}</button></td></tr>`)}</tbody></table>`
}
