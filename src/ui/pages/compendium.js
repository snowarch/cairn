// Every gem, unique, passive, base and keyword of the game, in one search.
import { html, useStore, useLoad, useState, useMemo, useEffect, useRef, call, engine, edit, set, state, go, artUrl, n, Price, Tabs, Busy, Failure, openLink, pct, tone } from '../core.js'
import { GemArt, ItemArt, ItemCard, artOf } from '../item.js'
import { treeData } from '../treeview.js'
import { Sprite, Changes } from './tree.js'
import { t } from '../i18n.js'

let index
// One list for the compendium and the global search: { kind, name, sub, text, … }
export const entries = () => index ??= (async () => {
  const [library, tree, words, art] = await Promise.all([call('library'), treeData(), call('keywords'), call('art')])
  const plain = s => String(s ?? '').replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1')
  const list = [
    ...library.gems.map(g => ({ kind: g.support ? 'support' : 'gem', key: g.gemId, name: g.name, sub: g.tags, text: g.text ?? '', gem: g })),
    ...library.uniques.map(u => ({ kind: 'unique', key: `u${u.title}${u.base}`, name: u.title, sub: u.base, text: u.mods.map(m => m.text).join(' '), item: u })),
    ...Object.entries(tree.nodes).filter(([, x]) => (x.type === 'notable' || x.type === 'keystone') && x.stats.length).map(([id, x]) => ({ kind: 'passive', key: `p${id}`, name: x.name, sub: x.type === 'keystone' ? 'Keystone' : x.asc ? 'Ascendancy' : 'Notable', text: x.stats.join(' '), node: { ...x, id: +id } })),
    ...Object.entries(words).filter(([, w]) => w.term && w.definition).map(([id, w]) => ({ kind: 'keyword', key: `k${id}`, name: plain(w.term), sub: '', text: plain(w.definition) })),
  ]
  for (const e of list) { e.lowName = e.name.toLowerCase(); e.low = `${e.lowName} ${e.sub} ${e.text}`.toLowerCase() }
  return list.sort((a, b) => a.name.localeCompare(b.name))
})().catch(error => { index = null; throw error })

export function find(list, query, kinds) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const phrase = words.join(' ')
  const found = []
  for (const e of list) {
    if (kinds && !kinds.includes(e.kind)) continue
    if (!words.every(w => e.low.includes(w))) continue
    found.push([e.lowName === phrase ? 0 : e.lowName.startsWith(phrase) ? 1 : e.lowName.includes(phrase) ? 2 : words.every(w => e.lowName.includes(w)) ? 3 : 4, e])
  }
  return found.sort((a, b) => a[0] - b[0]).map(([, e]) => e)
}

export const EntryArt = ({ entry: e, size = 34 }) => e.gem ? html`<${GemArt} id=${e.gem.id} size=${size} />` : e.item ? html`<span class="cell" style=${{ width: `${size + 6}px`, height: `${size + 6}px` }}><${ItemArt} item=${e.item} /></span>` : e.node ? html`<${Sprite} node=${e.node} size=${size} />` : html`<span style=${{ width: `${size}px` }} />`

const KINDS = [['gem', 'gems'], ['support', 'supportGems'], ['unique', 'uniques'], ['passive', 'passives'], ['keyword', 'keywords']]
export function Compendium() {
  const { entry } = useStore()
  const all = useLoad(entries, [])
  const [kind, setKind] = useState(entry?.kind ?? 'gem')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(100)
  const found = useMemo(() => all.data ? find(all.data, query, [kind]) : [], [all.data, query, kind])
  useEffect(() => setShown(100), [query, kind])
  if (all.error) return html`<div class="page"><${Failure} error=${all.error} /></div>`
  if (!all.data) return html`<div class="page"><${Busy} /></div>`
  const chosen = entry && entry.kind === kind ? entry : found[0]
  return html`<div class="page split compendium">
    <div>
      <div class="toolbar"><${Tabs} value=${kind} options=${KINDS.map(([k, label]) => [k, t(label)])} onChange=${k => { setKind(k); set({ entry: null }) }} />
        <input type="search" placeholder=${t('search')} value=${query} onInput=${e => { setQuery(e.target.value); set({ entry: null }) }} autofocus style="flex:1" /><span class="dim">${found.length}</span></div>
      <div class="entries" onScroll=${e => { if (e.target.scrollTop + e.target.clientHeight > e.target.scrollHeight - 300) setShown(s => s + 100) }}>${found.slice(0, shown).map(e => html`
        <button key=${e.key} class=${e === chosen ? 'on' : ''} onClick=${() => set({ entry: e })}><${EntryArt} entry=${e} /><span><b class=${`kind-${e.kind}`}>${e.name}</b><small>${e.sub || e.text}</small></span></button>`)}</div>
    </div>
    <aside>${chosen && html`<${Entry} key=${chosen.key} entry=${chosen} />`}</aside>
  </div>`
}

export function Entry({ entry: e }) {
  const { build } = useStore()
  const prices = useLoad(() => e.item ? call('uniques') : null, [])
  const gem = useLoad(() => e.gem ? call('gem', { gemId: e.gem.gemId }) : null, [])
  const tried = useLoad(() => e.item && build ? engine('compare', { unique: e.item.title, base: e.item.base }) : null, [build?.revision])
  if (e.gem) return html`<article class="card gem"><header><h3>${e.name}</h3></header><section><p class="type">${e.sub}</p>${e.gem.tier > 0 && html`<p class="property"><span>Tier: </span><b>${e.gem.tier}</b></p>`}${e.gem.level > 0 && html`<p class="property"><span>Requires: </span><b>Level ${e.gem.level}</b></p>`}</section>
    <section><p>${e.text}</p></section>${gem.data?.lines.length > 0 && html`<section class="lines">${gem.data.lines.slice(0, 20).map(l => html`<p class="mod">${l.text}</p>`)}<p class="type">Level ${gem.data.level}</p></section>`}
    ${build && !e.gem.support && html`<div class="actions"><div class="row"><button class="button" onClick=${async () => { await edit('gem', { op: 'group', gemId: e.gem.gemId }); go('skills') }}>${t('addSkill')}</button></div></div>`}</article>`
  if (e.item) {
    const price = prices.data?.find(u => u.name === e.item.title && u.base === e.item.base) ?? prices.data?.find(u => u.name === e.item.title)
    const best = tried.data?.slots[0]
    return html`<${ItemCard} item=${e.item}><div class="actions">
      <div class="gives">${price && html`<${Price} value=${price.price} />`}${best && html`<span>${t('damage')} <b class=${tone(best.verdict.dmgPct ?? 0)}>${pct(best.verdict.dmgPct ?? 0)}</b></span><span>${t('life')} <b class=${tone(best.verdict.ehpPct ?? 0)}>${pct(best.verdict.ehpPct ?? 0)}</b></span>`}</div>
      <div class="row"><button class="button primary" onClick=${async () => openLink(await call('uniqueLink', { name: e.item.title, base: e.item.base }))}>${t('open')}</button>${best && html`<button class="button" onClick=${async () => { await edit('equip', { slot: best.slot, raw: tried.data.item.raw }); go('character', { slot: best.slot }) }}>${t('equip')}</button>`}</div>
      ${best && html`<${Changes} list=${best.changes} limit=${10} />`}</div><//>`
  }
  if (e.node) return html`<article class="card ${e.node.type === 'keystone' ? 'unique' : 'rare'}"><header><h3>${e.name}</h3></header><section><p class="type">${e.sub}</p></section><section>${e.node.stats.map(s => html`<p class="mod">${s}</p>`)}</section>${e.node.flavour && html`<section><p class="flavour">${e.node.flavour.join(' ')}</p></section>`}</article>`
  return html`<article class="card"><header><h3>${e.name}</h3></header><section><p>${e.text}</p></section></article>`
}

// Ctrl+K, and the same list when a screen asks to pick something.
export function Search() {
  const { pick } = useStore()
  const all = useLoad(entries, [])
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const found = useMemo(() => all.data && (query.trim() || pick) ? find(all.data, query, pick?.kinds).slice(0, 40) : [], [all.data, query])
  const close = () => set({ panel: null, pick: null })
  const choose = e => { if (!e) return; close(); if (pick) pick.onPick(e.gem ?? e.item ?? e); else go('compendium', { entry: e }) }
  return html`<div class="veil" onClick=${close}><div class="palette" onClick=${e => e.stopPropagation()}>
    <input type="text" placeholder=${pick ? t('addSkill') : t('search')} value=${query} ref=${el => el && !el.dataset.f && (el.dataset.f = 1, el.focus())} onInput=${e => { setQuery(e.target.value); setAt(0) }}
      onKeyDown=${e => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, found.length - 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, at - 1)) } else if (e.key === 'Enter') choose(found[at]) }} />
    ${!all.data && html`<div style="padding:0 18px"><${Busy} /></div>`}
    <div class="entries">${found.map((e, i) => html`<button key=${e.key} class=${i === at ? 'on' : ''} ref=${i === at ? el => el?.scrollIntoView({ block: 'nearest' }) : null} onPointerMove=${() => at !== i && setAt(i)} onClick=${() => choose(e)}><${EntryArt} entry=${e} size=${28} /><span><b class=${`kind-${e.kind}`}>${e.name}</b><small>${e.sub || e.text}</small></span></button>`)}</div>
  </div></div>`
}
