// Everything that would improve this character: pieces on sale, uniques, passives, gems, anoints, runes and quality,
// each measured on it and priced in one coin, and the best of it together for what there is to spend.
import { html, useStore, useState, useEffect, useMemo, state, set, call, engine, edit, change, openLink, say, explain, pct, tone, n, Heading, Tabs, Busy, Failure, Later, Price, Coin, useLoad } from '../core.js'
import { ItemArt, ItemCard, GemArt, rarityOf } from '../item.js'
import { slotName, Worth } from './character.js'
import { Changes, NodeCard, Sprite } from './tree.js'
import { treeData } from '../treeview.js'
import { artUrl } from '../core.js'
import { t } from '../i18n.js'

const SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3', 'Belt']
const KINDS = [['item', 'onSale'], ['unique', 'uniques'], ['passives', 'passives'], ['support', 'supports'], ['anoint', 'anoints'], ['rune', 'runes'], ['quality', 'quality']]
const COINS = [['', 'anyCoin'], ['exalted_chaos_divine', 'mainCoins'], ['divine', 'onlyDivine'], ['exalted', 'onlyExalted'], ['chaos', 'onlyChaos']]
const worth = (v, s) => ((v.dmgPct ?? 0) * s.damageWeight + (v.ehpPct ?? 0) * s.defenceWeight) / (s.damageWeight + s.defenceWeight)
const kindOf = o => o.kind === 'gemquality' ? 'quality' : o.kind
const keyOf = o => [o.kind, o.slot, o.group, o.socket, o.id && o.kind === 'item' ? o.id : o.name].join('|')

export function Upgrades() {
  const s = useStore()
  const { build, slot, settings, rates, look } = s
  const items = build.snapshot.items.filter(i => SLOTS.includes(i.slot) || (i.item && (i.node || i.slot.endsWith('Swap'))))
  const chosen = items.some(i => i.slot === slot) ? slot : null
  const budget = { amount: 1, coin: 'divine', pay: '', status: 'securable', corrupted: true, safe: true, ...settings.budget }
  const [draft, setDraft] = useState(budget)
  const [kind, setKind] = useState('all')
  const [order, setOrder] = useState('strongest')
  const { safe } = draft
  const [open, setOpen] = useState(null)
  const price = b => b.amount * (rates?.[b.coin] ?? 1)
  const save = async patch => { const next = { ...draft, ...patch }; setDraft(next); set({ settings: await call('settings', { budget: next }) }) }
  const setSafe = async safe => { await save({ safe }); if (look && look.revision === build.revision && !look.measuring) look.replan() }
  const share = settings.defenceWeight / (settings.damageWeight + settings.defenceWeight) * 100

  // Two things at once: what can be measured here, and slot by slot what is on sale. What was seen before comes first,
  // and when the site asks to wait it goes on by itself.
  const run = async (how = {}) => {
    if (state.settings.trade === null) return set({ panel: 'trade', after: () => run(how) })
    const here = state.settings.trade === 'here'
    const wanted = state.settings.budget ?? draft
    const slots = how.slots ?? (chosen ? [chosen] : items.filter(i => !i.slot.endsWith('Swap') && (i.item || i.slot !== 'Weapon 2')).map(i => i.slot))
    const keep = how.keep ? state.look : null
    const turn = { ideas: [], offers: [], plan: null, from: {}, depth: 1, ...keep, started: Date.now(), revision: state.build.revision, applied: null, worn: Object.fromEntries(state.build.snapshot.items.map(i => [i.slot, i.item && (i.item.title ?? i.item.name)])), slots, until: 0, error: null, links: {}, ...(how.depth && { depth: how.depth }) }
    set({ look: turn }); if (!keep) setOpen(null)
    const mine = () => state.look?.started === turn.started
    const update = patch => { Object.assign(turn, patch); if (mine()) set({ look: { ...turn } }) }
    const plan = async () => {
      if (!mine()) return
      update({ planning: true })
      try { update({ plan: await call('combine', { list: [...turn.ideas, ...turn.offers].filter(o => o.verdict && !o.verdict.lost), budget: price(state.settings.budget ?? draft), loose: (state.settings.budget ?? draft).safe === false }) }) } catch (error) { console.error(error) }
      update({ planning: false })
    }
    turn.replan = plan

    const local = async () => {
      if (keep?.ideas.length && !how.again) return
      update({ ideas: [], measuring: 'support' })
      await call('ideas', {}, p => { if (mine()) update({ measuring: p.kind, share: p.share, ...(p.list && { ideas: [...turn.ideas, ...p.list] }) }) })
      update({ measuring: null })
      await plan()
    }
    const market = async () => {
      const put = (name, offers) => update({ offers: [...turn.offers.filter(o => o.slot !== name), ...offers.map(o => ({ ...o, kind: 'item', slot: name, turn: o.verdict.turn, bring: o.verdict.bring }))] })
      for (let left = slots; left.length && mine();) {
        const pending = []
        let until = 0
        for (const [i, name] of left.entries()) {
          update({ working: name, done: slots.length - left.length + i, until: 0 })
          const found = await call('upgrades', { slot: name, price: price(wanted), coin: wanted.pay || null, status: wanted.status, corrupted: wanted.corrupted, here, light: slots.length > 1, depth: turn.depth, again: how.again },
            step => { if (step.offers) put(name, step.offers) })
          if (!mine()) return
          update({ links: { ...turn.links, [name]: found.link } })
          if (!here) { if (slots.length === 1) openLink(found.link); continue }
          put(name, found.offers)
          update({ from: { ...turn.from, [name]: found.from }, more: found.more })
          if (found.until) { pending.push(name); until = Math.max(until, found.until) }
        }
        left = pending
        if (!left.length) break
        update({ working: null, until, waiting: left[0] })
        await new Promise(done => setTimeout(done, until - Date.now() + 300))
      }
      update({ working: null, until: 0 })
    }
    try {
      const sale = market()
      await Promise.all([local(), sale])
      if (turn.offers.length) await plan()
    } catch (error) { console.error(error); update({ error, working: null, measuring: null }) }
  }

  const all = useMemo(() => [...(look?.offers ?? []), ...(look?.ideas ?? [])].filter(o => !o.verdict.lost && worth(o.verdict, settings) > 0.05), [look, settings])
  const limit = price(draft)
  const fits = all.filter(o => o.cost <= limit * 1.02 && (!chosen || o.slot === chosen) && (!safe || !o.verdict.breaks?.length))
  const count = Object.fromEntries(KINDS.map(([k]) => [k, fits.filter(o => kindOf(o) === k).length]))
  const value = { strongest: o => worth(o.verdict, settings), perDivine: o => worth(o.verdict, settings) / Math.max(o.cost, limit * 0.01, 1), cheapest: o => -o.cost }[order]
  // The best few of every place: twenty anoints that add the same would hide the rest.
  const shown = useMemo(() => {
    const seen = {}
    return fits.filter(o => kind === 'all' || kindOf(o) === kind).sort((a, b) => value(b) - value(a)).filter(o => {
      if (kind !== 'all') return true
      const place = `${o.kind} ${o.slot ?? o.group ?? ''}`
      return (seen[place] = (seen[place] ?? 0) + 1) <= (chosen ? 12 : o.kind === 'passives' ? 6 : 3)
    }).slice(0, 80)
  }, [look, settings, kind, order, safe, chosen, limit])
  // With nothing better, how close what is on sale comes.
  const nearest = chosen ? (look?.offers ?? []).filter(o => o.slot === chosen && !o.verdict.lost && o.cost <= limit * 1.02 && (!safe || !o.verdict.breaks?.length)).sort((a, b) => worth(b.verdict, settings) - worth(a.verdict, settings)).slice(0, 5) : []
  const hidden = safe ? all.filter(o => o.cost <= limit && o.verdict.breaks?.length && (!chosen || o.slot === chosen)).length : 0
  const stale = look && look.revision !== build.revision
  const busy = look && (look.working || look.measuring || look.planning)

  return html`<div class="page split upgrades">
    <div>
      <div class="toolbar">
        <label class="budget"><span class="dim">${t('budget')}</span><input type="number" min="0" step="any" value=${draft.amount} onInput=${e => setDraft({ ...draft, amount: +e.target.value })} onChange=${e => save({ amount: +e.target.value })} /></label>
        <div class="coins">${['exalted', 'chaos', 'divine'].map(c => html`<button class=${draft.coin === c ? 'on' : ''} title=${c} onClick=${() => save({ coin: c, amount: +(limit / (rates?.[c] ?? 1)).toPrecision(3) })}><${Coin} kind=${c} /></button>`)}</div>
        <label class="scale"><span>${t('damage')}</span><input type="range" min="0" max="100" value=${share} onChange=${async e => { const v = +e.target.value / 100; set({ settings: await call('settings', { damageWeight: 1 - v, defenceWeight: v }) }) }} /><span>${t('defence')}</span></label>
        <button class="button primary" disabled=${!!busy && !stale} onClick=${() => run()}>${t('analyze')}</button>
      </div>
      <div class="toolbar quiet">
        <select value=${draft.pay} onChange=${e => save({ pay: e.target.value })}>${COINS.map(([v, l]) => html`<option value=${v}>${t(l)}</option>`)}</select>
        <select value=${draft.status} onChange=${e => save({ status: e.target.value })}><option value="securable">${t('instant')}</option><option value="available">${t('anyStatus')}</option></select>
        <label class="check"><input type="checkbox" checked=${draft.corrupted} onChange=${e => save({ corrupted: e.target.checked })} />${t('corruptedToo')}</label>
        <label class="check"><input type="checkbox" checked=${safe} onChange=${e => setSafe(e.target.checked)} />${t('onlySafe')}</label>
      </div>
      <div class="strip">
        <button class="all ${chosen ? '' : 'on'}" onClick=${() => set({ slot: 'all' })}>${t('everySlot')}</button>
        ${items.map(i => html`<button key=${i.slot} class="slot ${i.item ? rarityOf(i.item) : ''} ${i.slot === chosen ? 'on' : ''}" title=${slotName(i.slot)} onClick=${() => set({ slot: i.slot })}>${i.item ? html`<${ItemArt} item=${i.item} />` : html`<em>${slotName(i.slot)}</em>`}</button>`)}
      </div>
      ${look?.measuring && html`<${Busy} text=${`${t('measuring')} · ${t(KINDS.find(([k]) => k === kindOf({ kind: look.measuring }))?.[1])}`} />`}
      ${look?.working && html`<${Busy} text=${`${t('searching')} · ${slotName(look.working)}${look.slots.length > 1 ? ` · ${look.done + 1}/${look.slots.length}` : ''}`} />`}
      ${look?.until > 0 && html`<${Later} until=${look.until} link=${look.links[look.waiting]} />`}
      ${look && settings.trade === 'site' && Object.keys(look.links).length > 0 && html`<div class="links"><span class="dim">${t('onSite')}</span>${Object.entries(look.links).map(([name, link]) => html`<button class="button small" onClick=${() => openLink(link)}>${slotName(name)}</button>`)}</div>`}
      ${look?.error && html`<${Failure} error=${look.error} retry=${() => run()} />`}
      ${look && (look.plan?.steps.length > 0 || look.planning) && !chosen && html`<${Plan} look=${look} stale=${stale} onPick=${setOpen} open=${open} left=${safe && all.filter(o => o.cost <= limit && o.verdict.breaks?.length && worth(o.verdict, settings) > 8).sort((a, b) => worth(b.verdict, settings) - worth(a.verdict, settings))[0]} />`}
      ${(fits.length > 0 || (look && !busy && !look.until)) && html`<div class="between kinds"><${Tabs} value=${kind} options=${[['all', t('all')], ...KINDS.filter(([k]) => count[k]).map(([k, l]) => [k, html`${t(l)}<small>${count[k]}</small>`])]} onChange=${setKind} />
        <select value=${order} onChange=${e => setOrder(e.target.value)}>${['strongest', 'perDivine', 'cheapest'].map(k => html`<option value=${k}>${t(k)}</option>`)}</select></div>
        <div class="offers ${stale ? 'stale' : ''}">${shown.map(o => html`<${Row} key=${keyOf(o)} idea=${o} on=${open && keyOf(open) === keyOf(o)} onClick=${() => setOpen(o)} />`)}</div>
        ${shown.length === 0 && !busy && html`<p class="empty">${t('nothing')}${look.from[chosen] && html` · ${t('from')} <${Price} value=${look.from[chosen]} />`}</p>`}
        ${shown.length === 0 && !busy && nearest.length > 0 && html`<h4 class="dim nearest">${t('nearest')}</h4><div class="offers">${nearest.map(o => html`<${Row} key=${keyOf(o)} idea=${o} on=${open && keyOf(open) === keyOf(o)} onClick=${() => setOpen(o)} />`)}</div>`}
        ${hidden > 0 && html`<button class="link" onClick=${() => setSafe(false)}>${n(hidden)} ${t('breakSomething')}</button>`}
        ${chosen && look.more && !busy && !look.until && html`<button class="button more" onClick=${() => run({ keep: true, slots: [chosen], depth: look.depth + 1 })}>${t('moreOnSale')}</button>`}`}
      ${!look && html`<div style="height:14px" /><${Worth} onPick=${entry => set({ slot: entry.slot })} />`}
    </div>
    <aside>${open && html`<${Detail} key=${keyOf(open) + build.revision} idea=${open} />`}</aside>
  </div>`
}

/* ---- the plan ---- */
export function Plan({ look, stale, onPick, open, left, name }) {
  const { plan } = look
  if (!plan) return html`<section class="plan"><${Busy} text=${t('planning')} /></section>`
  const { verdict: v } = plan
  const applied = look.applied === state.build.revision
  const copy = () => {
    const lines = plan.steps.map((o, i) => `${i + 1}. ${title(o)} (${where(o)})${o.cost ? ` ${n(o.cost, 1)} ex` : ''}${o.buy?.length ? `: ${o.buy.map(b => `${b.count > 1 ? `${b.count} x ` : ''}${b.name}`).join(', ')}` : ''}`)
    call('copy', { text: lines.join('\n') }); say(t('copied'))
  }
  const apply = () => change(async () => { const next = await call('adopt', { xml: plan.xml, parts: ['items', 'skills', 'tree'] }); return next }).then(() => state.look && set({ look: { ...state.look, applied: state.build.revision } }))
  return html`<section class="plan ${(stale && !applied) || look.planning ? 'stale' : ''}">
    <header><h2>${name ?? t('plan')}</h2>
      <p class="sum"><b class=${tone(v.dmgPct ?? 0)}>${pct(v.dmgPct ?? 0, 0)}</b> ${t('damage').toLowerCase()} <b class=${tone(v.ehpPct ?? 0)}>${pct(v.ehpPct ?? 0, 0)}</b> ${t('life').toLowerCase()} <${Price} value=${plan.spent} /><${Breaks} verdict=${v} /></p>
      <button class="button" onClick=${copy}>${t('copyList')}</button>
      ${applied ? html`<span class="up">${t('inPlace')}</span>` : html`<button class="button primary" disabled=${stale} onClick=${apply}>${t('tryAll')}</button>`}</header>
    ${plan.steps.map((o, i) => html`<${Row} key=${i} idea=${o} number=${i + 1} on=${open === o} onClick=${() => onPick(o)} />`)}
    ${left && html`<h4 class="dim nearest">${t('leftOut')}</h4><${Row} idea=${left} on=${open === left} onClick=${() => onPick(left)} />`}
  </section>`
}

/* ---- one improvement ---- */
export const Art = ({ idea: o }) => {
  const tree = useLoad(() => o.node ? treeData(state.build.snapshot.tree.version) : null, [o.node])
  if (o.kind === 'item') return html`<span class="cell"><${ItemArt} item=${o} /></span>`
  if (o.kind === 'unique') return html`<span class="cell"><${ItemArt} item=${{ rarity: 'UNIQUE', title: o.name, base: o.base }} /></span>`
  if (o.kind === 'support' || o.kind === 'gemquality' || o.kind === 'skill') return html`<${GemArt} id=${o.id} />`
  if (o.node) return tree.data?.nodes[o.node] ? html`<${Sprite} node=${{ ...tree.data.nodes[o.node], id: o.node }} size=${40} />` : html`<span class="cell" />`
  return html`<span class="cell"><img class="art" src=${artUrl(o.buy?.[0]?.art)} alt="" /></span>`
}
const names = { Fire: 'Fire', Cold: 'Cold', Lightning: 'Lightning', Chaos: 'Chaos', Spirit: 'Spirit', Str: 'Str', Dex: 'Dex', Int: 'Int' }
export const COLOR = { item: 'rare', unique: 'unique', support: 'gem', gemquality: 'gem', skill: 'gem', anoint: 'rare', passives: 'rare', rune: 'currency', quality: 'currency' }
function where(o) {
  if (o.kind === 'item' || o.kind === 'unique') { const now = state.build.snapshot.items.find(i => i.slot === o.slot)?.item, worn = state.page === 'upgrades' ? state.look?.worn[o.slot] : now?.title ?? now?.name; return `${slotName(o.slot)}${worn ? ` · ${t('replaces')} ${worn}` : ''}` }
  if (o.kind === 'passives') return `${o.add.length} ${t(o.add.length === 1 ? 'point' : 'points')}${o.remove.length ? ` · ${t('givingUp')} ${o.remove.length} ${t('thatGiveLess')}` : ''}`
  if (o.kind === 'skill') return `${t('level')} ${o.level}`
  if (o.kind === 'support') return `${o.of}${o.old ? ` · ${t('replaces')} ${o.old}` : ''}`
  if (o.kind === 'anoint') return `${t('anointOf')} ${o.of}`
  if (o.kind === 'rune') return `${o.of}${o.old ? ` · ${t('replaces')} ${o.old}` : ''}`
  if (o.kind === 'quality') return `${o.of} · ${o.from}% → ${o.to}%`
  return `${o.from}% → ${o.to}%`
}
export const title = o => o.kind === 'quality' ? `${t('quality')} · ${slotName(o.slot)}` : o.kind === 'gemquality' ? `${t('quality')} · ${o.name}` : o.name
const SIDE = { EnergyShield: 'es', Mana: 'mana', ManaRegenRecovery: 'manaRegen' }
export const Breaks = ({ verdict, turn, bring }) => html`${(verdict.sides ?? []).map(b => html`<small class="chip">${t(SIDE[b.what])} ${pct(b.pct, 0)}</small>`)}${(verdict.breaks ?? []).map(b => html`<small class="chip down">${b.what === 'Move' ? t('move') : names[b.what]} ${b.missing ? `−${n(b.missing)}` : `${n(b.from)} → ${n(b.to)}`}</small>`)}${bring?.length > 0 && html`<small class="chip">${t('sameRunes')}</small>`}${turn && html`<small class="chip">${turn.count} ${t('passives').toLowerCase()} ${turn.from} → ${turn.to}</small>`}`

export function Row({ idea: o, on, number, onClick }) {
  return html`<button class="offer ${on ? 'on' : ''} ${number ? 'numbered' : ''}" onClick=${onClick}>
    ${number && html`<i>${number}</i>`}<${Art} idea=${o} />
    <span class="what"><b style=${{ color: `var(--${o.kind === 'item' ? o.rarity.toLowerCase() : COLOR[o.kind]})` }}>${title(o)}</b><small>${where(o)}</small>
      ${o.kind === 'item' && html`<small class="mods">${o.mods.filter(m => m.kind !== 'rune' && m.kind !== 'enchant').map(m => m.text).join(' · ')}</small>`}${o.kind === 'rune' && html`<small class="mods">${o.text}</small>`}
      <${Breaks} verdict=${o.verdict} turn=${o.turn} bring=${o.bring} /></span>
    <span class="num"><b class=${tone(o.verdict.dmgPct ?? 0)}>${pct(o.verdict.dmgPct ?? 0)}</b><small>${t('damage').toLowerCase()}</small></span>
    <span class="num"><b class=${tone(o.verdict.ehpPct ?? 0)}>${pct(o.verdict.ehpPct ?? 0)}</b><small>${t('life').toLowerCase()}</small></span>
    <span class="num cost">${o.cost === 0 ? html`<span class="dim">${t('gold')}</span>` : html`${o.upTo && html`<small>${t('upTo')}</small>`}<${Price} value=${o.cost} />`}</span>
  </button>`
}

export function Detail({ idea: o }) {
  const { verdict, buy, mods, ...bare } = o
  const { data, error } = useLoad(() => engine('detail', { change: bare }), [])
  const tree = useLoad(() => o.node ? treeData(state.build.snapshot.tree.version) : null, [])
  if (error) return html`<${Failure} error=${error} />`
  if (!data) return html`<${Busy} />`
  const act = html`<div class="actions">
      <div class="gives">${o.cost ? html`<${Price} value=${o.cost} />` : html`<span class="dim">${t('gold')}</span>`}${o.amount && !['exalted', 'divine'].includes(o.currency) && html`<small>${n(o.amount, 1)} ${o.currency}</small>`}<${Breaks} verdict=${data.verdict} turn=${o.turn} /></div>
      <div class="row">${o.kind === 'item' && html`<button class="button primary" onClick=${async () => openLink(await call('offerLink', { offer: o }))}>${t('openOffer')}</button>`}
        ${o.kind === 'unique' && html`<button class="button primary" onClick=${async () => openLink(await call('uniqueLink', { name: o.name, base: o.base }))}>${t('openTrade')}</button>`}
        <button class="button" onClick=${() => edit('perform', { list: [bare] })}>${t('equip')}</button></div>
      ${o.buy?.length > 0 && html`<div class="buy"><small>${t('inExchange')}</small>${o.buy.map(b => html`<button title=${t('copyName')} onClick=${() => { call('copy', { text: b.name }); say(`${t('copied')}: ${b.name}`) }}><img src=${artUrl(b.art)} alt="" /><span>${b.count > 1 ? `${b.count} × ` : ''}${b.name}</span><${Price} value=${b.price * b.count} /></button>`)}</div>`}
      <${Changes} list=${data.changes} limit=${16} /></div>`
  if (data.item && o.kind !== 'anoint') return html`<${ItemCard} item=${o.kind === 'item' ? { ...data.item, icon: o.icon, w: o.w, h: o.h } : data.item}>${act}<//>`
  const node = id => tree.data?.nodes[id]
  return html`<article class="card ${COLOR[o.kind] === 'gem' ? 'gem' : 'rare'}"><header><h3>${title(o)}</h3></header>
    <section><p class="type">${where(o)}</p>${o.node && node(o.node)?.stats.map(s => html`<p class="mod">${s}</p>`)}</section>
    ${o.kind === 'passives' && tree.data && html`<section class="swap-nodes">${o.add.filter(id => id !== o.node).map(id => html`<p class="up">+ ${node(id)?.name}<small>${node(id)?.stats.join(' · ')}</small></p>`)}${o.remove.map(id => html`<p class="down">− ${node(id)?.name}<small>${node(id)?.stats.join(' · ')}</small></p>`)}</section>`}
    ${act}</article>`
}
