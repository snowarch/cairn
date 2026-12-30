// Skills with their supports, and every support that fits measured on the build.
import { html, useStore, useLoad, useState, useEffect, engine, edit, set, short, n, pct, tone, Heading, Busy, Failure, Tabs } from '../core.js'
import { GemArt } from '../item.js'
import { t } from '../i18n.js'

const mainGem = g => g.gems.findIndex(x => !x.support)
const titleOf = g => g.gems[mainGem(g)]?.name ?? g.skills[0] ?? g.label

export function Skills() {
  const { build } = useStore()
  const { groups } = build.snapshot
  const [chosen, choose] = useState(null) // { group, position | 'add' }
  const damage = useLoad(() => engine('skills'), [build.revision])
  const byGroup = Object.fromEntries((damage.data ?? []).map(d => [d.index, d]))
  const current = chosen && groups.find(g => g.index === chosen.group) ? chosen : { group: (groups.find(g => g.main) ?? groups[0])?.index, position: null }
  const group = groups.find(g => g.index === current.group)
  const addSkill = () => set({ panel: 'search', pick: { kinds: ['gem'], onPick: gem => edit('gem', { op: 'group', gemId: gem.gemId }) } })
  return html`<div class="page split skills">
    <div>
      <${Heading} side=${html`<button class="button small" onClick=${addSkill}>${t('addSkill')}</button>`}>${t('skills')}<//>
      <div class="groups">${groups.map(g => html`<${Group} key=${g.index} g=${g} result=${byGroup[g.index]} current=${current} choose=${choose} />`)}</div>
    </div>
    <aside>${group && html`<${Panel} key=${`${current.group}-${current.position}`} group=${group} position=${current.position} choose=${choose} />`}</aside>
  </div>`
}

function Group({ g, result, current, choose }) {
  const { items } = useStore().build.snapshot
  const at = mainGem(g)
  const gem = g.gems[at]
  const value = result && (result.dps || result.hit)
  const on = p => current.group === g.index && current.position === p
  const max = g.fromItem && !gem ? 0 : 5
  const supports = g.gems.map((x, i) => [x, i]).filter(([x]) => x.support)
  return html`<article class="group ${g.enabled ? '' : 'off'} ${g.main ? 'main' : ''}">
    <button class="lead ${on(null) ? 'on' : ''}" onClick=${() => choose({ group: g.index, position: null })}>
      <${GemArt} id=${gem?.id} size=${46} off=${!g.enabled} item=${g.itemId && items.find(i => i.item?.id === g.itemId)?.item} />
      <span><b class="gem-${gem?.color}">${titleOf(g)}</b><small>${gem ? `${t('level')} ${gem.effective ?? gem.level}${gem.quality ? ` · ${gem.quality}%` : ''}` : ''}${g.fromItem ? ` ${g.fromItem}` : g.fromTree ? ` ${g.fromTree}` : ''}</small></span>
    </button>
    <div class="supports">${supports.map(([x, i]) => html`<button key=${i} class="support ${on(i) ? 'on' : ''}" onClick=${() => choose({ group: g.index, position: i })}>
        <${GemArt} id=${x.id} size=${30} off=${!x.enabled || !g.enabled} /><span class=${x.lineage ? 'lineage' : ''}>${x.name}</span></button>`)}
      ${supports.length < max && html`<button class="support empty ${on('add') ? 'on' : ''}" onClick=${() => choose({ group: g.index, position: 'add' })}><i>+</i></button>`}</div>
    <div class="result">${value > 0 && html`<b>${short(value)}</b><small>${t(result.dps ? 'perSecond' : 'perHit')}</small>`}</div>
  </article>`
}

function Panel({ group, position, choose }) {
  const { build } = useStore()
  if (position === null) return html`<${GemPanel} group=${group} position=${mainGem(group)} />`
  const gem = position === 'add' ? null : group.gems[position]
  return html`${gem && html`<${GemPanel} group=${group} position=${position} />`}<${Supports} key=${build.revision} group=${group} position=${position} choose=${choose} />`
}

function GemPanel({ group, position }) {
  const gem = group.gems[position]
  const detail = useLoad(() => gem?.gemId ? engine('gemdetail', { gemId: gem.gemId, level: gem.level }) : null, [gem?.gemId, gem?.level])
  if (!gem) return html`<article class="card gem"><header><h3>${titleOf(group)}</h3></header><section><p class="type">${group.fromItem ?? group.fromTree}</p></section></article>`
  const d = detail.data
  const change = patch => edit('gem', { group: group.index, position, ...patch })
  return html`<article class="card gem">
    <header><h3>${gem.name}</h3></header>
    <section><p class="type">${gem.tags}</p>
      ${d && html`${d.mana ? html`<p class="property"><span>${t('cost')}: </span><b>${n(d.mana)}</b></p>` : ''}${d.spirit ? html`<p class="property"><span>${t('spirit')}: </span><b>${n(d.spirit)}</b></p>` : ''}${d.castTime && !gem.support ? html`<p class="property"><span>Cast Time: </span><b>${n(d.castTime, 2)} s</b></p>` : ''}${d.crit ? html`<p class="property"><span>Critical Hit Chance: </span><b>${n(d.crit, 1)}%</b></p>` : ''}`}</section>
    ${d?.lines.length > 0 && html`<section class="lines">${d.lines.slice(0, 16).map((l, i) => html`${l.set && l.set !== d.lines[i - 1]?.set && html`<p class="property"><b>${l.set}</b></p>`}<p class="mod">${l.text}</p>`)}</section>`}
    <div class="actions">
      ${gem.gemId && html`<div class="row fields">
        ${!gem.support && html`<label>${t('level')}<input type="number" min="1" max="40" value=${gem.level} onChange=${e => change({ level: +e.target.value })} /></label>`}
        <label>${t('quality')}<input type="number" min="0" max="50" value=${gem.quality} onChange=${e => change({ quality: +e.target.value })} /></label>
      </div>`}
      <div class="row">
        ${!gem.support && !group.main && html`<button class="button primary" onClick=${() => edit('set', { main: group.index })}>${t('main')}</button>`}
        <button class="button" onClick=${() => gem.support ? change({ enabled: !gem.enabled }) : edit('gem', { group: group.index, enabled: !group.enabled })}>${(gem.support ? gem.enabled : group.enabled) ? t('turnOff') : t('turnOn')}</button>
        <button class="button quiet" onClick=${() => gem.support ? edit('gem', { op: 'remove', group: group.index, position: position + 1 }) : edit('gem', { op: 'drop', group: group.index })}>${t('remove')}</button>
      </div>
    </div>
  </article>`
}

// Positions are counted from one in the engine.
function Supports({ group, position, choose }) {
  const [by, setBy] = useState('dmgPct')
  const adding = position === 'add'
  const list = useLoad(progress => engine('supports', { group: group.index, replace: adding ? undefined : position + 1 }, progress), [])
  const pick = gem => { choose({ group: group.index, position: adding ? group.gems.length : position }); return edit('gem', { op: adding ? 'add' : 'replace', group: group.index, position: adding ? undefined : position + 1, gemId: gem.gemId }) }
  const rows = [...(list.data?.list ?? [])].sort((a, b) => (b[by] ?? 0) - (a[by] ?? 0))
  return html`<section>
    <${Heading} side=${html`<${Tabs} value=${by} options=${[['dmgPct', t('damage')], ['ehpPct', t('defence')]]} onChange=${setBy} />`}>${adding ? t('add') : t('replace')}<//>
    ${list.error ? html`<${Failure} error=${list.error} />` : !list.data ? html`<${Busy} text=${`${t('measured')} ${list.progress ?? 0}%`} />` : html`<div class="picks">${rows.slice(0, 60).map(g => html`
      <button key=${g.gemId} onClick=${() => pick(g)}><${GemArt} id=${g.id} size=${28} /><span class=${g.lineage ? 'lineage' : ''}>${g.name}</span><b class=${tone(g[by] ?? 0)}>${pct(g[by] ?? 0)}</b></button>`)}</div>`}
  </section>`
}
