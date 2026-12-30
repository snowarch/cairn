// The passive tree of the build: taking and refunding points with the result measured before the click.
import { html, useStore, useLoad, useState, useEffect, useMemo, useRef, engine, edit, set, pct, n, Tabs, Heading, Busy, Failure, tone, signed } from '../core.js'
import { TreeView, treeData, layout, sheet } from '../treeview.js'
import { artOf } from '../item.js'
import { statName } from '../pobwords.js'
import { t } from '../i18n.js'

const ATTRIBUTES = ['Strength', 'Dexterity', 'Intelligence']
const HEAT = { damage: '255 96 48', TotalEHP: '86 160 255' }

export const Sprite = ({ node, size = 34 }) => {
  const [style, setStyle] = useState(null)
  useEffect(() => {
    let live = true
    sheet('skills').then(s => {
      const f = s.full[`notableActive:${node.icon}`] ?? s.full[`keystoneActive:${node.icon}`] ?? s.full[`normalActive:${node.icon}`]
      if (!f || !live) return
      const k = size / f.w
      setStyle({ width: `${size}px`, height: `${size}px`, backgroundImage: 'url(cairn://tree/main/skills.webp)', backgroundSize: `${s.image.width * k}px`, backgroundPosition: `${-f.x * k}px ${-f.y * k}px` })
    })
    return () => { live = false }
  }, [node.icon])
  return html`<span class="sprite" style=${style ?? { width: `${size}px`, height: `${size}px` }} />`
}

export const Changes = ({ list, limit = 12 }) => html`<div class="changes">${list.slice(0, limit).map(c => html`<p><span>${statName(c)}</span><b class=${c.good ? 'up' : 'down'}>${c.pct != null ? `${pct(c.pct)}` : signed(c.diff, 1)}</b></p>`)}</div>`

const Both = ({ v }) => html`<span class=${tone(v.dmgPct ?? 0)}>${pct(v.dmgPct ?? 0)}</span> <small>${t('damage').toLowerCase()}</small> <span class=${tone(v.ehpPct ?? 0)}>${pct(v.ehpPct ?? 0)}</span> <small>${t('life').toLowerCase()}</small>`

export function NodeCard({ node, info, choice }) {
  const kind = { keystone: 'unique', notable: 'rare', jewel: 'magic' }[node.type] ?? 'normal'
  return html`<article class="card compact ${kind}">
    <header><h3>${choice ?? node.name}</h3></header>
    ${(choice ? [`+5 to ${choice}`] : node.stats).length > 0 && html`<section>${(choice ? [`+5 to ${choice}`] : node.stats).map(s => html`<p class="mod">${s}</p>`)}</section>`}
    ${node.gem && html`<section><p class="property"><b style="color:var(--gem)">${node.gem}</b></p></section>`}
    ${info?.path?.length > 0 && html`<section class="changes">
      ${info.own && html`<p><span>${t('thisOne')}</span><b><${Both} v=${info.own} /></b></p>`}
      <p><span>${info.alloc ? t('refund') : info.own ? t('withPath') : t('take')}</span><b>${info.path.length} ${t(info.path.length === 1 ? 'point' : 'points')}</b></p>
      <${Changes} list=${info.changes} /></section>`}
  </article>`
}

export function Tree() {
  const { build, slot } = useStore()
  const { snapshot } = build
  const { tree, items } = snapshot
  const data = useLoad(() => treeData(tree.version), [tree.version])
  const map = useMemo(() => data.data && layout(data.data, snapshot.class, snapshot.ascendancy), [data.data, snapshot.class, snapshot.ascendancy])
  const allocated = useMemo(() => new Set(tree.nodes), [tree])
  const [heat, setHeat] = useState('none')
  const [query, setQuery] = useState('')
  const [attribute, setAttribute] = useState(3)
  const [weapon, setWeapon] = useState(0)
  const [hover, setHover] = useState(null)
  const [info, setInfo] = useState(null)
  const view = useRef()
  const power = useLoad(async progress => heat === 'none' ? null : { stat: heat, ...await engine('power', { stat: heat, depth: 8 }, progress) }, [heat, build.revision])

  const ready = power.data?.stat === heat && !power.loading
  const glow = useMemo(() => {
    if (!power.data || heat === 'none') return null
    const open = power.data.nodes.filter(([id, v]) => v > 0 && !allocated.has(id))
    const sorted = open.map(([, v]) => v).sort((a, b) => a - b)
    const top = sorted[Math.floor(sorted.length * 0.985)] || 1
    return { color: HEAT[heat], values: new Map(open.map(([id, v]) => [id, Math.min(1, v / top)])) }
  }, [power.data, heat])
  const jewels = useMemo(() => Object.fromEntries(items.filter(i => i.node && i.item).map(i => [i.node, artOf(i.item)?.[0]])), [items, useStore().art])
  const matches = useMemo(() => {
    const words = query.trim().toLowerCase()
    if (!map || words.length < 2) return null
    return new Set([...map.nodes.values()].filter(x => x.type !== 'mastery' && x.type !== 'class' && (x.name.toLowerCase().includes(words) || x.stats.some(s => s.toLowerCase().includes(words)))).map(x => x.id))
  }, [query, map])

  // What a point would change is asked once the pointer rests on it.
  useEffect(() => {
    setInfo(null)
    if (!hover || hover.node.type === 'start') return
    let live = true
    const timer = setTimeout(() => engine('node', { id: hover.node.id }).then(r => live && setInfo(r), () => {}), 90)
    return () => { live = false; clearTimeout(timer) }
  }, [hover?.node.id, build.revision])

  const click = node => {
    if (node.type === 'start') return
    const has = allocated.has(node.id)
    if (node.type === 'attribute' && has && tree.choices[node.id] !== ATTRIBUTES[attribute - 1]) return edit('allocate', { ids: [node.id], choice: attribute })
    edit('allocate', { ids: [node.id], toggle: true, set: weapon, choice: !has && node.type === 'attribute' ? attribute : undefined })
  }

  const { points } = tree
  return html`<div class="tree">
    <${TreeView} view=${view} map=${map} className=${snapshot.class} version=${tree.version} inset=${320} allocated=${allocated} heat=${glow} matches=${matches} path=${info?.path} jewels=${jewels}
      choices=${tree.choices} choiceData=${data.data?.choices} sets=${tree.sets} hover=${hover?.node}
      onHover=${(node, e) => setHover(old => node ? (old?.node === node ? old : { node, x: e.clientX, y: e.clientY }) : null)} onClick=${click} />
    ${!map && html`<div class="center">${data.error ? html`<${Failure} error=${data.error} />` : html`<${Busy} />`}</div>`}
    <div class="float bar">
      <input type="search" placeholder=${t('findNode')} value=${query} onInput=${e => setQuery(e.target.value)} style="width:190px" />
      <${Tabs} value=${heat} options=${[['none', t('none')], ['damage', t('damage')], ['TotalEHP', t('defence')]]} onChange=${setHeat} />
      <span class="points"><span><b>${points.used}</b> ${t('points')}</span>${(points.set1 > 0 || points.set2 > 0) && html`<span style="color:#d9684b">I ${points.set1}</span><span style="color:#5fa8dd">II ${points.set2}</span>`}<span><b>${points.ascendancy}</b> / 8</span></span>
      <${Tabs} value=${attribute} options=${[[1, 'Str'], [2, 'Dex'], [3, 'Int']]} onChange=${setAttribute} />
      <${Tabs} value=${weapon} options=${[[0, 'I+II'], [1, 'I'], [2, 'II']]} onChange=${setWeapon} />
    </div>
    <div class="float side"><${Ranking} heat=${heat === 'none' ? null : heat} power=${power} ready=${ready} map=${map} matches=${matches} allocated=${allocated}
      onPick=${node => view.current.center(node)} onStart=${() => setHeat('damage')} /></div>
    ${hover && html`<${Tip} at=${hover}><${NodeCard} node=${hover.node} info=${info} choice=${tree.choices[hover.node.id]} /><//>`}
  </div>`
}

export function Tip({ at, children }) {
  const box = useRef()
  const [style, setStyle] = useState({ left: -999, top: 0 })
  useEffect(() => {
    const { width, height } = box.current.getBoundingClientRect()
    const left = at.x + 26 + width > innerWidth ? at.x - width - 26 : at.x + 26
    setStyle({ left: `${Math.max(8, left)}px`, top: `${Math.max(54, Math.min(at.y - 30, innerHeight - height - 12))}px` })
  })
  return html`<div class="tip" ref=${box} style=${style}>${children}</div>`
}

function Ranking({ heat, power, ready, map, matches, allocated, onPick, onStart }) {
  if (matches && map) {
    const list = [...matches].map(id => map.nodes.get(id)).sort((a, b) => rank(b) - rank(a)).slice(0, 80)
    return html`<${Heading}>${matches.size} ${t('results')}<//>${list.map(node => html`<${NodeRow} node=${node} onPick=${onPick}>${allocated.has(node.id) && html`<span class="up">✓</span>`}<//>`)}`
  }
  if (!heat) return html`<${Heading}>${t('best')}<//><div style="padding:12px 16px"><button class="button primary" onClick=${onStart}>${t('damage')}</button></div>`
  if (!ready || !map) return html`<${Heading}>${t('best')}<//><div style="padding:0 16px"><${Busy} text=${power.progress ? `${power.progress}%` : null} /></div>`
  const share = v => v / power.data.base * 100
  const open = power.data.nodes.filter(([id, v]) => !allocated.has(id) && v > 0 && map.nodes.has(id) && ['notable', 'keystone'].includes(map.nodes.get(id).type)).sort((a, b) => b[2] / b[3] - a[2] / a[3]).slice(0, 25)
  const worst = power.data.nodes.filter(([id, , , d]) => allocated.has(id) && map.nodes.has(id) && map.nodes.get(id).type === 'notable' && !map.nodes.get(id).asc && d < 0).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1])).slice(0, 8)
  return html`<${Heading}>${t('best')}<//>
    ${open.map(([id, , path, d]) => html`<${NodeRow} node=${map.nodes.get(id)} onPick=${onPick}><span class="up">${pct(share(path))}</span><small> ${d}p</small><//>`)}
    ${worst.length > 0 && html`<div style="height:18px" /><${Heading}>${t('weakest')}<//>${worst.map(([id, v]) => html`<${NodeRow} node=${map.nodes.get(id)} onPick=${onPick}><span class="dim">${pct(share(Math.abs(v)))}</span><//>`)}`}`
}
const rank = node => ({ keystone: 3, notable: 2, jewel: 1 })[node.type] ?? 0
const NodeRow = ({ node, onPick, children }) => html`<button class="node-row" onClick=${() => onPick(node)} title=${node.stats.join('\n')}><${Sprite} node=${node} /><span style="min-width:0"><b>${node.name}</b></span><span>${children}</span></button>`
