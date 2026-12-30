// The frame around every screen: the bar on top and the character on the left.
import { html, set, useStore, state, go, change, call, edit, say, explain, n, short, pct, signed, tone, Coin, artUrl, useEffect, useState } from './core.js'
import { GemArt } from './item.js'
import { warning } from './pobwords.js'
import { t } from './i18n.js'

const PAGES = ['character', 'tree', 'skills', 'upgrades', 'compare', 'market', 'compendium', 'session']
const NEEDS_BUILD = new Set(['character', 'tree', 'skills', 'upgrades', 'compare'])
export const hasRail = s => s.build && NEEDS_BUILD.has(s.page)

const Icon = ({ d }) => html`<svg viewBox="0 0 18 18"><path d=${d} /></svg>`
const ICONS = {
  search: 'M7.5 2.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10M11.5 11.5L15.5 15.5', undo: 'M6 3L2.5 6.5L6 10M3 6.5h7.5a4 4 0 0 1 0 8H6', redo: 'M12 3l3.5 3.5L12 10M15 6.5H7.5a4 4 0 0 0 0 8H12',
  gear: 'M9 6a3 3 0 1 0 0 6a3 3 0 1 0 0-6M9 1.5v2.2M9 14.3v2.2M1.5 9h2.2M14.3 9h2.2M3.7 3.7l1.5 1.5M12.8 12.8l1.5 1.5M14.3 3.7l-1.5 1.5M5.2 12.8l-1.5 1.5', tag: 'M9.5 2H16v6.5L8.5 16L2 9.5zM12.5 5.5h.1',
}

// A newer Cairn: got with a click, and in use from the next start.
export function Renew() {
  const { release } = useStore()
  const [step, setStep] = useState(null)
  if (!release) return null
  const get = async () => {
    setStep(0)
    try { setStep(await call('renew', {}, setStep) ? 'done' : null) } catch (error) { setStep(null); say(explain(error)) }
  }
  return step === 'done' ? html`<button class="button small" onClick=${() => call('restart')}>${t('restart')}</button>`
    : html`<button class="button small" disabled=${step !== null} onClick=${get}>${step === null ? `${t('update')} ${release.version}` : `${step}%`}</button>`
}

export function Top() {
  const s = useStore()
  const { build, page, rates } = s
  return html`<header class="top">
    <button class="who" onClick=${() => set({ panel: s.panel === 'builds' ? null : 'builds' })} title=${t('builds')}>
      <span>${build ? build.name || '–' : t('builds')}</span><svg width="10" height="6"><path d="M0 0h10L5 6z" /></svg>
    </button>
    <nav>${PAGES.map(id => html`<button class=${id === page ? 'on' : ''} disabled=${!build && NEEDS_BUILD.has(id)} onClick=${() => go(id)}>${t(id)}</button>`)}</nav>
    <div class="tools">
      <${Renew} />
      ${build && html`
        <button class="icon-button" disabled=${!build.undo} title="Ctrl+Z" onClick=${() => change(() => call('travel', { to: 'undo' }))}><${Icon} d=${ICONS.undo} /></button>
        <button class="icon-button" disabled=${!build.redo} title="Ctrl+Shift+Z" onClick=${() => change(() => call('travel', { to: 'redo' }))}><${Icon} d=${ICONS.redo} /></button>`}
      ${rates?.divine && html`<button class="rate" onClick=${() => go('market')}>1<${Coin} kind="divine" />${n(rates.divine)}<${Coin} kind="exalted" /></button>`}
      <button class="icon-button" title=${`${t('price')}  Ctrl+V`} onClick=${() => set({ panel: 'check' })}><${Icon} d=${ICONS.tag} /></button>
      <button class="icon-button" title=${`${t('search')}  Ctrl+K`} onClick=${() => set({ panel: 'search' })}><${Icon} d=${ICONS.search} /></button>
      <button class="icon-button" title=${t('settings')} onClick=${() => set({ panel: 'settings' })}><${Icon} d=${ICONS.gear} /></button>
    </div>
  </header>`
}

/* The class art of the passive tree, behind the name. */
const sheets = {}
function Portrait({ name, ascendancy }) {
  const [style, setStyle] = useState(null)
  const file = `background-${(name ?? '').toLowerCase()}`
  useEffect(() => {
    let live = true
    Promise.all([sheets[file] ??= fetch(`cairn://tree/main/${file}.json`).then(r => r.json()), call('tree')]).then(([sheet, tree]) => {
      const list = tree.classes.find(c => c.name === name)?.ascendancies ?? []
      const index = list.findIndex(a => a?.name === ascendancy) + 1
      const frame = (Object.entries(sheet.frames).find(([k]) => k.endsWith(`:Class${index}`)) ?? Object.entries(sheet.frames)[0])[1].frame
      const scale = 330 / frame.w
      const size = sheet.meta.size
      if (live) setStyle({ backgroundImage: `url(cairn://tree/main/${file}.webp)`, backgroundSize: `${size.w * scale}px ${size.h * scale}px`, backgroundPosition: `${-frame.x * scale - 28}px ${-frame.y * scale - 62}px` })
    }, () => {})
    return () => { live = false }
  }, [name, ascendancy])
  return html`<div class="portrait">${style && html`<div style=${style} />`}</div>`
}

const p = v => `${n(v)}%`
const DEFENCES = [
  ['life', 'Life', n], ['es', 'EnergyShield', n], ['ward', 'Ward', n], ['mana', 'Mana', n], ['spirit', 'Spirit', n, s => s.Spirit ? `${n(s.SpiritUnreserved)} ${t('reserved')}` : null],
  ['armour', 'Armour', n, s => s.PhysicalDamageReduction ? `${p(s.PhysicalDamageReduction)}` : null], ['evasion', 'Evasion', n, s => s.EvadeChance ? `${p(s.EvadeChance)}` : null], ['deflect', 'DeflectChance', p], ['block', 'EffectiveBlockChance', p],
]
const OFFENCE = [
  ['crit', 'CritChance', v => `${n(v, 1)}%`], ['critBonus', 'CritMultiplier', v => `${n(v * 100 - 100)}%`], ['speed', 'Speed', v => n(v, 2)], ['hitChance', 'HitChance', v => v < 100 ? p(v) : null], ['cost', 'ManaCost', n],
]
const OTHERS = [
  ['regen', 'LifeRegenRecovery', v => `${n(v)}/s`], ['move', 'EffectiveMovementSpeedMod', v => `${signed(v * 100 - 100, 0)}%`], ['rarity', 'EffectiveLootRarityMod', v => v > 1 ? `${signed(v * 100 - 100, 0)}%` : null], ['stun', 'StunThreshold', n],
]
const HITS = [['Physical', 'text'], ['Fire', 'fire'], ['Cold', 'cold'], ['Lightning', 'lightning'], ['Chaos', 'chaos']]

// The game never lets more spirit be reserved than there is: something listed here is switched off over there, and an
// import cannot tell which.
function Overspent({ s }) {
  const over = -s.stats.SpiritUnreserved
  return html`<div class="warning spirit"><p>${t('overspent')} ${n(s.stats.Spirit + over)} / ${n(s.stats.Spirit)}</p><p class="dim">${t('whichIsOff')}</p>
    <div>${s.reserved.map(r => html`<button class="button small ${r.spirit >= over ? '' : 'quiet'}" disabled=${!r.group} onClick=${() => edit('gem', { group: r.group, enabled: false })}>${r.name} <small>${n(r.spirit)}</small></button>`)}</div></div>`
}
function Row({ row: [key, stat, show, note], now, base }) {
  const value = now[stat]
  const text = value ? show(value) : null
  if (!text && !base?.[stat]) return null
  const diff = base && value !== base[stat] ? (value ?? 0) - (base[stat] ?? 0) : 0
  return html`<p><span>${t(key)}</span>${note?.(now) && html`<small>${note(now)}</small>`}<b>${text ?? 0}</b>${diff !== 0 && Math.abs(diff) > 0.004 && html`<span class="delta ${tone(diff * 100)}">${diff > 0 ? '▲' : '▼'}</span>`}</p>`
}

export function Rail() {
  const { build } = useStore()
  const [more, setMore] = useState(false)
  const { snapshot: s, base } = build
  const now = s.stats
  const old = build.changed ? base.stats : null
  const main = s.groups.find(g => g.main)
  const damage = now.dps || now.hit
  const oldDamage = old && (now.dps ? old.dps : old.hit)
  const groups = s.groups.filter(g => g.skills.length || g.gems.some(x => !x.support))
  return html`<aside class="rail">
    <${Portrait} name=${s.class} ascendancy=${s.ascendancy} />
    <div class="identity"><h1>${build.name || s.ascendancy || s.class}</h1>
      <p>${s.ascendancy ?? s.class} <input type="number" min="1" max="100" value=${s.level} key=${s.level} aria-label=${t('level')} onChange=${e => edit('set', { level: +e.target.value })} /></p></div>
    <div class="headline">
      ${main && html`<div class="skill">${s.skillGem && html`<${GemArt} id=${s.skillGem} size=${34} />`}
        <select value=${main.index} onChange=${e => edit('set', { main: +e.target.value })}>${groups.map(g => html`<option value=${g.index} selected=${g.main}>${g.skills[0] ?? g.gems.find(x => !x.support)?.name ?? g.label}</option>`)}</select></div>`}
      <dl>
        <div><dt>${t('damage')}</dt><dd>${short(damage)}</dd><span class="under dim">${old && damage !== oldDamage && oldDamage ? html`<span class="delta ${tone(damage / oldDamage * 100 - 100)}">${pct(damage / oldDamage * 100 - 100)}</span>` : t(now.dps ? 'perSecond' : 'perHit')}</span></div>
        <div><dt>${t('ehp')}</dt><dd>${short(now.TotalEHP)}</dd>${old && now.TotalEHP !== old.TotalEHP && html`<span class="delta ${tone(now.TotalEHP / old.TotalEHP * 100 - 100)}">${pct(now.TotalEHP / old.TotalEHP * 100 - 100)}</span>`}</div>
      </dl>
    </div>
    <div class="resists">${['Fire', 'Cold', 'Lightning', 'Chaos'].map(e => html`<div class=${(now[`${e}Resist`] ?? 0) < (e === 'Chaos' ? 0 : 75) ? 'low' : ''} style=${{ color: `var(--${e.toLowerCase()})` }}><b>${n(now[`${e}Resist`] ?? 0)}%</b><small>${now[`${e}ResistOverCap`] ? `+${n(now[`${e}ResistOverCap`])}` : e}</small></div>`)}</div>
    ${!s.tree.latest && html`<div class="warning"><p>${t('oldTree')} ${s.tree.version.replace('_', '.')} <button onClick=${() => edit('modernize')}>${t('modernize')}</button></p></div>`}
    ${now.SpiritUnreserved < 0 && html`<${Overspent} s=${s} />`}
    ${s.warnings.filter(w => !/Spirit is negative/.test(w)).length > 0 && html`<div class="warning">${s.warnings.filter(w => !/Spirit is negative/.test(w)).map(w => html`<p>${warning(w)}</p>`)}</div>`}
    <div class="stats"><h3>${t('defence')}</h3>${DEFENCES.map(row => html`<${Row} row=${row} now=${now} base=${old} />`)}</div>
    <div class="stats offence"><h3>${t('offence')}</h3>${OFFENCE.map(row => html`<${Row} row=${row} now=${now} base=${old} />`)}</div>
    <div class="stats"><p><span>Str</span><b class=${now.ReqStr > now.Str ? 'down' : ''}>${n(now.Str)}</b><span>Dex</span><b class=${now.ReqDex > now.Dex ? 'down' : ''}>${n(now.Dex)}</b><span>Int</span><b class=${now.ReqInt > now.Int ? 'down' : ''}>${n(now.Int)}</b></p>
      ${OTHERS.map(row => html`<${Row} row=${row} now=${now} base=${old} />`)}</div>
    ${more && html`<div class="stats"><h3>${t('hitTaken')}</h3>${HITS.map(([e, color]) => html`<p style=${{ color: `var(--${color})` }}><span style="color:inherit">${e}</span><b style="color:inherit">${short(now[`${e}MaximumHitTaken`])}</b></p>`)}</div>`}
    <footer>
      ${!more && html`<button class="button quiet" onClick=${() => setMore(true)}>${t('hitTaken')}</button>`}
      <button class="button" onClick=${() => set({ panel: 'conditions' })}>${t('conditions')}</button>
      ${build.changed && html`<button class="button" onClick=${() => change(() => call('pin'))}>${t('pin')}</button><button class="button" onClick=${() => change(() => call('reset'))}>${t('revert')}</button>`}
    </footer>
  </aside>`
}
