// What opens over a screen: builds, the price of an item, combat conditions and settings.
import { html, useStore, useLoad, useState, useEffect, useRef, state, set, call, engine, edit, change, say, explain, openLink, go, n, short, pct, tone, artUrl, Heading, Tabs, Busy, Failure, Later, Price, useKey } from './core.js'
import { ItemCard, ItemArt, rarityOf } from './item.js'
import { Renew } from './shell.js'
import { slotName } from './pages/character.js'
import { Changes } from './pages/tree.js'
import { chooseLog } from './pages/session.js'
import { conditionName, sectionName } from './pobwords.js'
import { t, setLanguage, locale } from './i18n.js'

const close = () => set({ panel: null, after: null })
const Drawer = ({ title, side = 'right', width = 420, children }) => html`<div class="veil ${side}" onClick=${close}><section class="drawer" style=${{ width: `${width}px` }} onClick=${e => e.stopPropagation()}>
  ${title && html`<${Heading} side=${html`<button class="button quiet small" onClick=${close}>${t('close')}</button>`}>${title}<//>`}${children}</section></div>`

/* ---- builds ---- */
export async function openBuild(params, method = 'import') {
  const build = await change(() => call(method, params))
  if (build) { set({ builds: await call('builds'), panel: null, target: null, look: null, crowd: null }); if (['market', 'compendium', 'session'].includes(state.page) || state.page === 'start') go('character') }
}

export function ImportBox({ into }) {
  const [text, setText] = useState('')
  const send = value => value.trim() && openBuild({ text: value, into })
  return html`<form class="import" onSubmit=${e => { e.preventDefault(); send(text) }}>
    <input type="text" placeholder=${t('importHint')} value=${text} onInput=${e => setText(e.target.value)} onPaste=${e => { const pasted = e.clipboardData.getData('text'); if (pasted.length > 20) { e.preventDefault(); e.stopPropagation(); setText(pasted.slice(0, 80)); send(pasted) } }} />
    <button class="button" type="button" onClick=${async () => { const path = await call('pick', { kind: 'build' }); if (path) openBuild({ path, into }) }}>${t('file')}</button>
  </form>`
}

export function NewBuild() {
  const { data } = useLoad(() => call('tree'), [])
  if (!data) return html`<${Busy} />`
  return html`<div class="classes">${data.classes.filter(c => c.ascendancies.some(a => a?.name)).map(c => html`<div><b>${c.name}</b>${c.ascendancies.filter(a => a?.name).map(a => html`<button onClick=${() => openBuild({ class: c.name, ascendancy: a.name }, 'create')}>${a.name}</button>`)}</div>`)}</div>`
}

const ago = at => { const m = (Date.now() - at) / 60e3; const f = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }); return m < 60 ? f.format(-Math.round(m), 'minute') : m < 1440 ? f.format(-Math.round(m / 60), 'hour') : f.format(-Math.round(m / 1440), 'day') }

export function Builds() {
  const { builds, build } = useStore()
  const [creating, create] = useState(false)
  const pob = useLoad(() => call('pobBuilds'), [])
  const [name, setName] = useState(null)
  return html`<${Drawer} side="left" width=${430}>
    ${build && html`<section class="current">
      ${name === null ? html`<h2 onClick=${() => setName(build.name)}>${build.name || '–'}</h2>` : html`<input type="text" value=${name} ref=${el => el?.focus()} onInput=${e => setName(e.target.value)} onKeyDown=${e => e.key === 'Enter' && e.target.blur()}
        onBlur=${async () => { const list = await call('rename', { id: build.id, name }); set({ builds: list, build: { ...build, name } }); setName(null) }} />`}
      <div class="row">
        ${build.source && html`<button class="button primary" onClick=${async () => { if (await change(() => call('refresh'))) { set({ builds: await call('builds') }); close() } }}>${t('update')}</button>`}
        <button class="button" onClick=${async () => { try { await call('plan'); say(t('sent')) } catch (error) { say(error.message === 'game' ? t('noLog') : explain(error)) } }}>${t('sendToGame')}</button>
        <button class="button" onClick=${async () => { call('copy', { text: await call('code') }); say(t('copied')) }}>${t('copyCode')}</button>
        <button class="button" onClick=${async () => { await change(() => call('duplicate')); set({ builds: await call('builds') }) }}>${t('duplicate')}</button>
        <button class="button quiet" onClick=${() => setName(build.name)}>${t('rename')}</button>
      </div>
      ${!build.source && html`<label class="dim">${t('updateWith')}<${ImportBox} into=${build.id} /></label>`}</section>`}
    <${Heading} side=${html`<button class="button small" onClick=${() => create(!creating)}>${t('newBuild')}</button>`}>${creating ? t('newBuild') : t('import')}<//>
    ${creating ? html`<${NewBuild} />` : html`<${ImportBox} />`}
    ${builds.length > 0 && html`<${Heading}>${t('recent')}<//><div class="builds">${builds.map(b => html`<div class=${b.id === build?.id ? 'on' : ''} key=${b.id}>
      <button onClick=${() => b.id === build?.id ? close() : openBuild({ id: b.id }, 'open')}><b>${b.name || b.class}</b><small>${b.class} ${b.level} · ${b.skill ?? ''}</small><span class="num"><b>${short(b.damage)}</b><small>${ago(b.updated)}</small></span></button>
      <button class="remove" title=${t('delete')} onClick=${async () => {
        if (b.id === build?.id) return
        const { list, removed } = await call('remove', { id: b.id })
        set({ builds: list })
        say(`${t('deleted')}: ${b.name}`, [t('undo'), async () => set({ builds: await call('restore', removed) })])
      }}>${b.id === build?.id ? '' : '×'}</button></div>`)}</div>`}
    ${pob.data?.length > 0 && html`<${Heading}>${t('fromPob')}<//><div class="builds">${pob.data.slice(0, 30).map(b => html`<div key=${b.path}><button onClick=${() => openBuild({ path: b.path })}><b>${b.name}</b><small /><span class="num"><small>${ago(b.updated)}</small></span></button></div>`)}</div>`}
  <//>`
}

/* ---- the price of an item ---- */
export function Check() {
  const { copied, build } = useStore()
  const [text, setText] = useState(copied ?? '')
  const result = useLoad(() => text.trim() ? call('check', { text }) : null, [text])
  useEffect(() => { if (copied) setText(copied) }, [copied])
  useEffect(() => { if (!copied) call('paste').then(value => { if (/^(Item Class|Rarity): /.test(value)) setText(value) }) }, [])
  const r = result.data
  return html`<${Drawer} title=${t('price')} width=${470}>
    ${!text && html`<p class="hint">${t('pasteItem')}</p>`}
    ${result.error && html`<p class="hint">${result.error.message === 'item' ? t('notItem') : explain(result.error)}</p>`}
    ${result.loading && text && html`<${Busy} />`}
    ${r?.kind === 'currency' && html`<article class="card currency"><header><h3>${r.name}</h3></header>${r.art && html`<div class="card-art"><img class="art" width="64" src=${artUrl(r.art)} alt="" /></div>`}
      <section class="big">${r.price == null ? html`<p class="type">${t('noPrice')}</p>` : html`<p><${Price} value=${r.price} per=${t('each')} /> <span class=${tone(r.day ?? 0)}>${r.day != null ? pct(r.day) : ''}</span></p>${r.stack > 1 && html`<p><span class="dim">${n(r.stack)} × </span><${Price} value=${r.price * r.stack} /></p>`}`}</section></article>`}
    ${r?.kind === 'gear' && html`<${Gear} key=${text} data=${r} text=${text} build=${build} />`}
  <//>`
}

function Gear({ data, text, build }) {
  const { item, compare } = data
  const [filters, setFilters] = useState(data.filters)
  const on = filters.filter(f => f.on).length
  const [count, setCount] = useState(Math.max(2, Math.ceil(on * 0.7)))
  const [found, setFound] = useState(null)
  const live = useRef(true), timer = useRef()
  useEffect(() => () => { live.current = false; clearTimeout(timer.current) }, [])
  const search = async () => {
    if (state.settings.trade === null) return set({ panel: 'trade', after: () => set({ panel: 'check', copied: text }) })
    const here = state.settings.trade === 'here'
    clearTimeout(timer.current)
    setFound({ loading: true })
    try {
      const r = await call('listings', { item, filters, count: Math.min(count, on), here })
      if (!live.current) return
      if (here) setFound(r); else { openLink(r.link); setFound(null) }
      if (r.until) timer.current = setTimeout(search, r.until - Date.now() + 300)
    } catch (error) { setFound({ error }) }
  }
  const toggle = (i, patch) => setFilters(filters.map((f, k) => k === i ? { ...f, ...patch } : f))
  const best = compare?.slots[0]
  return html`<${ItemCard} item=${item} compact>
      ${(best || data.unique != null) && html`<div class="actions">
        <div class="gives">${data.unique != null && html`<${Price} value=${data.unique} />`}${best && html`<span>${t('damage')} <b class=${tone(best.verdict.dmgPct ?? 0)}>${pct(best.verdict.dmgPct ?? 0)}</b></span><span>${t('life')} <b class=${tone(best.verdict.ehpPct ?? 0)}>${pct(best.verdict.ehpPct ?? 0)}</b></span>`}</div>
        ${best?.verdict.lost && html`<p class="down">${t('loses')} ${best.verdict.lost}</p>`}${best && html`<div class="row"><button class="button" onClick=${() => { edit('equip', { slot: best.slot, raw: item.raw ?? text }); close() }}>${t('equip')}</button>${best.worn && html`<small>${t('replaces')} ${best.worn.title ?? best.worn.name}</small>`}</div>`}</div>`}<//>
    ${item.rarity !== 'UNIQUE' && filters.length > 0 && html`<div class="filters">${filters.map((f, i) => html`<label key=${f.id + i} class=${f.on ? '' : 'off'}><input type="checkbox" checked=${f.on} onChange=${() => toggle(i, { on: !f.on })} /><span class=${f.kind === 'total' ? 'total' : ''}>${f.text}</span>${f.min != null && html`<input type="number" value=${f.min} onChange=${e => toggle(i, { min: +e.target.value })} />`}</label>`)}
      ${on > 2 && html`<label class="matches"><span>${t('matches')} <b>${Math.min(count, on)}</b> ${t('of')} ${on}</span><input type="range" min="1" max=${on} value=${Math.min(count, on)} onInput=${e => setCount(+e.target.value)} /></label>`}</div>`}
    <button class="button primary" style="width:100%" disabled=${found?.loading} onClick=${search}>${t('seeListings')}</button>
    ${found?.loading && html`<${Busy} />`}${found?.error && html`<${Failure} error=${found.error} retry=${search} />`}${found?.until && html`<${Later} until=${found.until} link=${found.link} />`}
    ${found?.offers && html`<div class="listed"><div class="between"><span class="dim">${n(found.total)} ${t('results')}</span><button class="button small quiet" onClick=${() => openLink(found.link)}>${t('onSite')}</button></div>
      ${found.offers.map(o => html`<div class="listing" key=${o.id}><${Price} value=${o.price} /><span class="mods">${o.mods.filter(m => m.kind === 'explicit').map(m => m.text).join(' · ')}</span><button class="button small" onClick=${async () => openLink(await call('offerLink', { offer: o }))}>${t('open')}</button></div>`)}</div>`}`
}

/* ---- trade: here or on the site ---- */
export function TradeChoice() {
  const { after } = useStore()
  const choose = async trade => { set({ settings: await call('settings', { trade }), panel: null, after: null }); after?.() }
  return html`<div class="veil" onClick=${close}><section class="dialog" onClick=${e => e.stopPropagation()}><h2>${t('tradeTitle')}</h2><p>${t('tradeNote')}</p>
    <div class="row"><button class="button primary" onClick=${() => choose('here')}>${t('tradeHere')}</button><button class="button" onClick=${() => choose('site')}>${t('tradeSite')}</button></div></section></div>`
}

/* ---- combat conditions, as Path of Building asks for them ---- */
export function Conditions() {
  const [all, setAll] = useState(false)
  const [sections, setSections] = useState(null)
  const load = async params => { try { setSections(await call('config', { all, ...params })) } catch (error) { say(explain(error)) } }
  useEffect(() => { load({}) }, [all])
  const put = (var_, value) => load({ var: var_, value })
  return html`<${Drawer} title=${t('conditions')} width=${440}>
    ${!sections ? html`<${Busy} />` : sections.map(s => html`<section class="conditions"><h3>${sectionName(s.title)}</h3>${s.list.map(c => html`<label key=${c.var}><span>${conditionName(c.label)}</span>
      ${c.type === 'check' ? html`<input type="checkbox" checked=${c.value} onChange=${e => put(c.var, e.target.checked || null)} />`
        : c.type === 'list' ? html`<select onChange=${e => put(c.var, c.options[e.target.selectedIndex].value)}>${c.options.map(o => html`<option selected=${o.value === c.value}>${o.label}</option>`)}</select>`
        : html`<input type="number" value=${c.value ?? ''} placeholder=${c.hint ?? ''} onChange=${e => put(c.var, e.target.value === '' ? null : +e.target.value)} />`}</label>`)}</section>`)}
    <button class="button" onClick=${() => setAll(!all)}>${t(all ? 'less' : 'more')}</button>
  <//>`
}

/* ---- settings ---- */
export function Settings() {
  const { settings, game } = useStore()
  const leagues = useLoad(() => call('leagues'), [])
  const [update, setUpdate] = useState(null)
  const [inMenu, setInMenu] = useState(null)
  useEffect(() => { call('menu').then(setInMenu) }, [])
  const save = async patch => set({ settings: await call('settings', patch) })
  const Row = ({ label, children }) => html`<label class="setting"><span>${label}</span><div>${children}</div></label>`
  return html`<${Drawer} title=${t('settings')} width=${460}>
    <${Row} label=${t('language')}><${Tabs} value=${settings.language} options=${[['es', 'Español'], ['en', 'English']]} onChange=${async code => { setLanguage(code); await save({ language: code }) }} /><//>
    <${Row} label=${t('league')}><select onChange=${async e => { await save({ league: e.target.value || null }); set({ rates: await call('rates') }) }}><option value="">${t('automatic')}</option>${(leagues.data ?? []).map(l => html`<option value=${l.name} selected=${settings.league === l.name}>${l.name}</option>`)}</select><//>
    <${Row} label=${t('tradeTitle')}><${Tabs} value=${settings.trade} options=${[['here', t('here')], ['site', t('onSite')]]} onChange=${trade => save({ trade })} /><//>
    <${Row} label=${t('gameLog')}><button class="button small" onClick=${chooseLog}>${game?.log ? t('found') : t('choose')}</button><//>
    <${Row} label=${t('liveTree')}><input type="checkbox" checked=${settings.liveTree} onChange=${e => save({ liveTree: e.target.checked })} /><//>
    <${Row} label=${t('pobFolder')}><button class="button small" onClick=${async () => { const path = await call('pick', { kind: 'folder' }); if (path) save({ pobDir: path }) }}>${settings.pobDir ? settings.pobDir.split(/[\\/]/).slice(-2).join('/') : t('choose')}</button><//>
    ${inMenu !== null && html`<${Row} label=${t('programsMenu')}><button class="button small" onClick=${async () => setInMenu(await call('menu', { add: !inMenu }))}>${inMenu ? t('remove') : t('add')}</button><//>`}
    <${Row} label=${`Path of Building ${state.engineVersion ?? ''}`}><button class="button small" disabled=${update === 'busy'} onClick=${async () => { setUpdate('busy'); try { const fresh = await call('update'); if (fresh) location.reload(); else setUpdate('done') } catch (error) { setUpdate(null); say(explain(error)) } }}>${update === 'busy' ? `${state.progress?.done ?? 0}/${state.progress?.total ?? 0}` : update === 'done' ? t('upToDate') : t('checkUpdate')}</button><//>
    <${Row} label=${`Cairn ${state.version}`}>${state.release ? html`<${Renew} />` : html`<button class="button small" onClick=${async () => { try { const release = await call('newer', { now: true }); set({ release }); if (!release) say(t('upToDate')) } catch (error) { say(explain(error)) } }}>${t('checkUpdate')}</button>`}<//>
    <footer class="about"><p>${t('sources')}</p><p>This product isn't affiliated with or endorsed by Grinding Gear Games in any way.</p></footer>
  <//>`
}
