// What the others of this class and skill use, next to what this character has: how many, what each thing would do here,
// what it costs, and in which order to go for it.
import { html, useStore, useState, useEffect, useMemo, state, set, call, engine, change, explain, openLink, pct, tone, n, Heading, Busy, Failure, Price, useLoad } from '../core.js'
import { ItemArt, GemArt } from '../item.js'
import { Art, Breaks, Detail, Plan, Row as Step, COLOR } from './upgrades.js'
import { NodeCard, Sprite } from './tree.js'
import { treeData } from '../treeview.js'
import { t } from '../i18n.js'

const LISTS = [['uniques', 'uniques'], ['supports', 'supportsOf'], ['spirit', 'spiritSkills'], ['skills', 'otherSkills'], ['passives', 'passives'], ['anoints', 'anoints'], ['weapons', 'inHand']]
const score = (v, s) => ((v.dmgPct ?? 0) * s.damageWeight + (v.ehpPct ?? 0) * s.defenceWeight) / (s.damageWeight + s.defenceWeight)
const worthIt = (r, s) => r.verdict && r.cost != null && !r.points && score(r.verdict, s) > 0.3

// The page of poe.ninja changed, or it is the first time: everything is tried on this character again.
export async function follow() {
  const { crowd, build } = state
  if (!crowd?.found || !build) return
  const skill = crowd.skill, turn = { ...crowd, revision: build.revision, busy: true, error: null, plan: null }
  const update = patch => { if (state.crowd?.at === turn.at) set({ crowd: Object.assign(turn, patch) && { ...turn } }) }
  set({ crowd: turn })
  try {
    const result = await call('follow', { crowd: crowd.found, skill }, partial => update({ result: { ...turn.result, ...partial, core: null } }))
    update({ result, busy: false })
    const { settings, rates } = state
    const { amount, coin, safe } = { amount: 1, coin: 'divine', safe: true, ...settings.budget }
    const list = Object.values(result.sections).flat().filter(r => worthIt(r, settings))
    if (list.length) update({ plan: await call('combine', { list, budget: amount * (rates?.[coin] ?? 1), loose: safe === false }) })
  } catch (error) { console.error(error); update({ busy: false, error }) }
}
export const arrived = found => {
  if (!state.crowd) return
  set({ crowd: { ...state.crowd, found, at: Date.now(), waiting: false, error: found ? null : new Error('network') } })
  follow()
}

export function Crowd() {
  const { build, crowd, settings } = useStore()
  const [open, setOpen] = useState(null)
  const s = build.snapshot
  const who = s.ascendancy ?? s.class
  const skills = s.groups.flatMap(g => g.skills.slice(0, 1))
  const [skill, setSkill] = useState(crowd?.skill ?? s.skill ?? skills[0])
  const look = async () => {
    set({ crowd: { skill, who, waiting: true, at: Date.now() } }); setOpen(null)
    try { await call('crowd', { skill }) } catch (error) { set({ crowd: { ...state.crowd, waiting: false, error } }) }
  }
  useEffect(() => { if (crowd?.found && crowd.revision !== build.revision && !crowd.busy) follow() }, [build.revision])
  const result = crowd?.result
  return html`<div class="split crowd"><div>
    <form class="toolbar" onSubmit=${e => { e.preventDefault(); look() }}>
      <span class="who">${who}</span>
      <select value=${skill} onChange=${e => setSkill(e.target.value)}>${[...new Set([s.skill, ...skills])].filter(Boolean).map(name => html`<option value=${name}>${name}</option>`)}</select>
      <button class="button primary" disabled=${crowd?.waiting}>${t('seeOthers')}</button>
      <span class="dim">${result ? html`<b>${n(result.total)}</b> ${t('characters')} · poe.ninja · ${t('filterThere')}` : 'poe.ninja'}</span>
    </form>
    ${crowd?.waiting && html`<${Busy} text=${t('readingPage')} />`}
    ${crowd?.error && html`<${Failure} error=${crowd.error} retry=${look} />`}
    ${crowd?.busy && result && html`<${Busy} text=${t('measuring')} />`}
    ${result?.core?.list.length > 1 && html`<${Together} core=${result.core} open=${open} onPick=${setOpen} />`}
    ${crowd?.plan?.steps.length > 0 && html`<${Plan} name=${t('path')} look=${{ plan: crowd.plan, applied: null, planning: false }} stale=${crowd.revision !== build.revision} onPick=${setOpen} open=${open} />`}
    ${result && html`<div class="lists">${LISTS.map(([key, label]) => result.sections[key]?.length > 0 && html`<section key=${key} class=${key}><${Heading}>${key === 'supports' ? `${t(label)} ${crowd.skill}` : t(label)}<//>
      ${result.sections[key].map(r => html`<${Line} key=${r.name} row=${r} on=${open === r} onClick=${r.verdict ? () => setOpen(r) : null} settings=${settings} />`)}</section>`)}</div>`}
  </div><aside>${open && (open.points ? html`<${Far} key=${open.node} row=${open} />` : html`<${Detail} key=${`${open.kind} ${open.name} ${build.revision}`} idea=${open} />`)}</aside></div>`
}

const Icon = ({ row: r }) => {
  const tree = useLoad(() => r.kind === 'passives' || r.kind === 'anoint' ? treeData(state.build.snapshot.tree.version) : null, [])
  if (r.kind === 'passives' || r.kind === 'anoint') { const node = tree.data?.nodes[r.node]; return node ? html`<${Sprite} node=${{ ...node, id: r.node }} size=${30} />` : html`<span class="cell" />` }
  if (r.kind === 'unique') return html`<span class="cell"><${ItemArt} item=${{ rarity: 'UNIQUE', title: r.name, base: r.base }} /></span>`
  return r.id ? html`<${GemArt} id=${r.id} size=${30} />` : html`<span class="cell" />`
}

function Line({ row: r, on, onClick }) {
  const flat = r.verdict && !r.verdict.dmgPct && !r.verdict.ehpPct
  return html`<button class="line ${on ? 'on' : ''} ${r.have ? 'have' : ''}" disabled=${!onClick} onClick=${onClick}>
    <i style=${{ width: `${r.share}%` }} />${r.kind && html`<${Icon} row=${r} />`}
    <span class="name"><span style=${r.kind && !r.have ? { color: `var(--${COLOR[r.kind] ?? 'text'})` } : null}>${r.name}</span>
      <span class="effect">${r.have ? html`<small class="up">${t('youHave')}</small>` : flat ? html`<small class="dim">${t('noEffect')}</small>` : r.verdict ? html`${r.verdict.dmgPct ? html`<b class=${tone(r.verdict.dmgPct)}>${pct(r.verdict.dmgPct)}</b><small>${t('damage').toLowerCase()}</small>` : null}${r.verdict.ehpPct ? html`<b class=${tone(r.verdict.ehpPct)}>${pct(r.verdict.ehpPct)}</b><small>${t('life').toLowerCase()}</small>` : null}` : null}</span></span>
    <span class="cost">${r.have ? null : r.points || r.add ? html`<small>${r.points ?? r.add.length} ${t('points')}</small>` : r.cost ? html`<${Price} value=${r.cost} />` : null}</span>
    <b class="share">${n(r.share)}%</b></button>`
}

// What most of them wear and this character does not, all at once.
function Together({ core, open, onPick }) {
  const { verdict: v } = core
  const cost = core.list.reduce((sum, r) => sum + (r.cost ?? 0), 0)
  return html`<section class="plan"><header><h2>${t('core')}</h2>
      <p class="sum"><b class=${tone(v.dmgPct ?? 0)}>${pct(v.dmgPct ?? 0, 0)}</b> ${t('damage').toLowerCase()} <b class=${tone(v.ehpPct ?? 0)}>${pct(v.ehpPct ?? 0, 0)}</b> ${t('life').toLowerCase()} <${Price} value=${cost} /><${Breaks} verdict=${v} /></p>
      <button class="button" onClick=${() => change(() => call('adopt', { xml: core.xml, parts: ['items', 'skills', 'tree'] }))}>${t('tryAll')}</button></header>
    ${core.list.map(r => html`<${Step} key=${r.name} idea=${r} on=${open === r} onClick=${() => onPick(r)} />`)}</section>`
}

// A passive too far to take in one go, or one of the ascendancy.
function Far({ row }) {
  const tree = useLoad(() => treeData(state.build.snapshot.tree.version), [])
  const info = useLoad(() => engine('node', { id: row.node }), [])
  const node = tree.data?.nodes[row.node]
  return node ? html`<${NodeCard} node=${node} info=${info.data} />` : html`<${Busy} />`
}
