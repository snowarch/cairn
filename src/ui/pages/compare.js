// Another build beside this one: what each part of it would do here, and what is missing to get there.
import { html, useStore, useLoad, useState, useMemo, set, state, call, change, engine, short, n, pct, tone, signed, say, explain, go, openLink, Heading, Tabs, Busy, Price } from '../core.js'
import { ItemArt, ItemCard, GemArt, rarityOf } from '../item.js'
import { TreeView, treeData, layout } from '../treeview.js'
import { slotName } from './character.js'
import { NodeCard, Tip } from './tree.js'
import { Crowd } from './crowd.js'
import { t } from '../i18n.js'

const LINES = [['damage', s => s.dps || s.hit], ['ehp', s => s.TotalEHP], ['life', s => s.Life], ['es', s => s.EnergyShield], ['ward', s => s.Ward], ['mana', s => s.Mana], ['armour', s => s.Armour], ['evasion', s => s.Evasion]]
const RESISTS = ['Fire', 'Cold', 'Lightning', 'Chaos']

export function Compare() {
  const { build, target } = useStore()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('gear')
  const [mode, setMode] = useState(target ? 'build' : 'crowd')
  const load = async params => {
    setBusy(true)
    try { set({ target: await call('target', params) }) } catch (error) { say(explain(error)) } finally { setBusy(false) }
  }
  const others = state.builds.filter(b => b.id !== build.id)
  const modes = html`<${Tabs} value=${mode} options=${[['crowd', t('othersLike')], ['build', t('oneBuild')]]} onChange=${setMode} />`
  if (mode === 'crowd') return html`<div class="page">${modes}<${Crowd} /></div>`
  return html`<div class="page">${modes}
    <form class="toolbar" onSubmit=${e => { e.preventDefault(); if (text.trim()) load({ text }) }}>
      <input type="text" style="flex:1;max-width:560px" placeholder=${t('importHint')} value=${text} onInput=${e => setText(e.target.value)} />
      <button class="button primary" disabled=${!text.trim() || busy}>${t('compare')}</button>
      ${target && others.length > 0 && html`<select onChange=${e => { if (e.target.value) load({ id: e.target.value }) }}><option value="">${t('recent')}</option>${others.map(b => html`<option value=${b.id}>${b.name || b.class}</option>`)}</select>`}
    </form>
    ${busy ? html`<${Busy} />` : target ? html`<${Result} key=${build.revision} target=${target} tab=${tab} setTab=${setTab} />` : html`<${Choose} load=${load} others=${others} />`}
  </div>`
}

// Nothing chosen yet: the player's own builds, and where others play this class.
function Choose({ load, others }) {
  const { build } = useStore()
  const pob = useLoad(() => call('pobBuilds'), [])
  return html`<div class="choose">
    ${others.length > 0 && html`<${Heading}>${t('recent')}<//><div class="builds">${others.map(b => html`<div key=${b.id}><button onClick=${() => load({ id: b.id })}><b>${b.name || b.class}</b><small>${b.class} ${b.level} · ${b.skill ?? ''}</small><span class="num"><b>${short(b.damage)}</b></span></button></div>`)}</div>`}
    ${pob.data?.length > 0 && html`<${Heading}>${t('fromPob')}<//><div class="builds">${pob.data.slice(0, 12).map(b => html`<div key=${b.path}><button onClick=${() => load({ path: b.path })}><b>${b.name}</b><small /><span /></button></div>`)}</div>`}
  </div>`
}

function Result({ target, tab, setTab }) {
  const { build } = useStore()
  const [mine, theirs] = [build.snapshot, target.snapshot]
  const lines = LINES.map(([key, get]) => [t(key), get(mine.stats) ?? 0, get(theirs.stats) ?? 0]).filter(([, a, b]) => a || b)
  const parts = [['items', 'itsItems'], ['skills', 'itsSkills'], ['tree', 'itsTree']]
  const sameTree = mine.class === theirs.class && mine.tree.version === theirs.tree.version
  return html`<div class="versus">
      <table><thead><tr><th></th><th class="num">${t('mine')}<small>${mine.ascendancy ?? mine.class} ${mine.level}</small></th><th class="num">${t('theirs')}<small>${theirs.ascendancy ?? theirs.class} ${theirs.level}${theirs.tree.latest ? '' : ` · ${theirs.tree.version.replace('_', '.')}`}</small></th></tr></thead>
        <tbody><tr><td class="dim">${t('main')}</td>${[mine, theirs].map(s => html`<td class="num">${s.skill}<small>${t(s.stats.dps ? 'perSecond' : 'perHit')}</small></td>`)}</tr>${lines.map(([label, a, b]) => html`<tr><td class="dim">${label}</td><td class="num">${short(a)}</td><td class="num ${label === t('damage') && !mine.stats.dps !== !theirs.stats.dps ? '' : tone(b - a)}">${short(b)}</td></tr>`)}
          <tr><td class="dim">${t('resist')}</td>${[mine, theirs].map(s => html`<td class="num">${RESISTS.map((r, i) => html`${i > 0 && ' '}<span style=${{ color: `var(--${r.toLowerCase()})` }}>${n(s.stats[`${r}Resist`])}</span>`)}</td>`)}</tr></tbody></table>
      <section><${Heading}>${t('ifYouTake')}<//><div class="parts">
        ${parts.map(([part, label]) => {
          const s = target.parts[part]
          if (!s || (part === 'tree' && !sameTree)) return null
          const d = (s.dps || s.hit) / (mine.stats.dps || mine.stats.hit) * 100 - 100
          return html`<div><b>${t(label)}</b><span class=${tone(d)}>${Number.isFinite(d) ? pct(d, 0) : '–'} <small>${t('damage').toLowerCase()}</small></span><span class=${tone(s.TotalEHP - mine.stats.TotalEHP)}>${pct(s.TotalEHP / mine.stats.TotalEHP * 100 - 100, 0)} <small>${t('life').toLowerCase()}</small></span>
            <button class="button small" onClick=${() => change(() => call('adopt', { xml: target.xml, parts: [part] }))}>${t('adopt')}</button></div>`
        })}</div></section>
    </div>
    <${Tabs} value=${tab} options=${[['gear', t('gear')], ['skills', t('skills')], ...(mine.class === theirs.class ? [['tree', t('tree')]] : [])]} onChange=${setTab} />
    ${tab === 'gear' ? html`<${Gear} mine=${mine} theirs=${theirs} />` : tab === 'skills' ? html`<${Gems} mine=${mine} theirs=${theirs} />` : html`<${Passives} mine=${mine} theirs=${theirs} />`}`
}

function Gear({ mine, theirs }) {
  const uniques = useLoad(() => call('uniques'), [])
  const [hover, setHover] = useState(null)
  const own = Object.fromEntries(mine.items.map(i => [i.slot, i.item]))
  const rows = theirs.items.filter(i => i.item)
  const same = (a, b) => a && a.title === b.title && a.base === b.base && a.mods.map(m => m.text).join() === b.mods.map(m => m.text).join()
  const price = item => item.rarity === 'UNIQUE' ? uniques.data?.find(u => u.name === item.title)?.price : null
  const missing = rows.filter(r => !same(own[r.slot], r.item))
  const total = missing.reduce((sum, r) => sum + (price(r.item) ?? 0), 0)
  const cell = item => item ? html`<span class="thing" style=${{ color: `var(--${rarityOf(item)})` }} onPointerEnter=${e => setHover({ item, x: e.clientX, y: e.clientY })} onPointerLeave=${() => setHover(null)}><span class="cell"><${ItemArt} item=${item} /></span>${item.title ?? item.name}</span>` : html`<span class="dim">${t('empty')}</span>`
  return html`<table><thead><tr><th></th><th>${t('mine')}</th><th>${t('theirs')}</th><th class="num">${total > 0 && html`<${Price} value=${total} />`}</th><th></th></tr></thead>
    <tbody>${rows.map(r => html`<tr><td class="dim">${slotName(r.slot)}</td><td>${cell(own[r.slot])}</td><td>${cell(r.item)}</td>
      <td class="num">${same(own[r.slot], r.item) ? html`<span class="dim">${t('same')}</span>` : price(r.item) != null && html`<${Price} value=${price(r.item)} />`}</td>
      <td class="num">${!same(own[r.slot], r.item) && html`<button class="button small" onClick=${() => shop(r.item)}>${r.item.rarity === 'UNIQUE' ? t('open') : t('similar')}</button>`}</td></tr>`)}</tbody></table>
    ${hover && html`<${Tip} at=${hover}><${ItemCard} item=${hover.item} compact /><//>`}`
}
async function shop(item) {
  try { openLink(item.rarity === 'UNIQUE' ? await call('uniqueLink', { name: item.title, base: item.base }) : await call('similar', { item })) } catch (error) { say(explain(error)) }
}

function Gems({ mine, theirs }) {
  const have = new Set(mine.groups.flatMap(g => g.gems.map(x => x.name)))
  return html`<div class="groups">${theirs.groups.filter(g => g.gems.length).map(g => {
    const lead = g.gems.find(x => !x.support) ?? g.gems[0]
    return html`<article class="group"><div class="lead"><${GemArt} id=${lead.id} size=${46} /><span><b class=${have.has(lead.name) ? '' : 'up'}>${lead.name}</b><small>${t('level')} ${lead.level}</small></span></div>
      <div class="supports">${g.gems.filter(x => x !== lead).map(x => html`<span class="support"><${GemArt} id=${x.id} size=${30} /><span class=${have.has(x.name) ? '' : 'up'}>${x.name}</span></span>`)}</div><span /></article>`
  })}</div>`
}

function Passives({ mine, theirs }) {
  const data = useLoad(() => treeData(theirs.tree.version), [])
  const [hover, setHover] = useState(null)
  const map = useMemo(() => data.data && layout(data.data, theirs.class, theirs.ascendancy), [data.data])
  const allocated = useMemo(() => new Set(mine.tree.nodes), [mine])
  const marks = useMemo(() => { const goal = new Set(theirs.tree.nodes); return { add: new Set(theirs.tree.nodes.filter(id => !allocated.has(id))), remove: new Set(mine.tree.nodes.filter(id => !goal.has(id))) } }, [mine, theirs])
  return html`<div class="tree-box"><${TreeView} map=${map} className=${theirs.class} version=${theirs.tree.version} allocated=${allocated} marks=${marks} hover=${hover?.node}
      onHover=${(node, e) => setHover(old => node ? (old?.node === node ? old : { node, x: e.clientX, y: e.clientY }) : null)} />
    <div class="float points"><span class="up"><b>${marks.add.size}</b> ${t('toTake')}</span><span class="down"><b>${marks.remove.size}</b> ${t('toRefund')}</span></div></div>
    ${hover && hover.node.type !== 'start' && html`<${Tip} at=${hover}><${NodeCard} node=${hover.node} /><//>`}`
}
