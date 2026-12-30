// Pieces on sale that improve this character, each one tried on before it is shown.
import { html, useStore, useState, useEffect, useMemo, state, set, call, engine, edit, change, openLink, say, explain, pct, tone, n, Heading, Tabs, Busy, Failure, Price, Coin, useLoad } from '../core.js'
import { ItemArt, ItemCard, artOf, rarityOf } from '../item.js'
import { slotName, Worth } from './character.js'
import { Changes } from './tree.js'
import { t } from '../i18n.js'

const SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3', 'Belt']
const total = o => (o.verdict.dmgPct ?? 0) + (o.verdict.ehpPct ?? 0)

export function Upgrades() {
  const s = useStore()
  const { build, slot, settings, rates, search } = s
  const items = build.snapshot.items.filter(i => SLOTS.includes(i.slot) || (i.item && (i.node || i.slot.endsWith('Swap'))))
  const chosen = items.some(i => i.slot === slot) ? slot : null
  const [amount, setAmount] = useState(settings.budget?.amount ?? 1)
  const [coin, setCoin] = useState(settings.budget?.coin ?? 'divine')
  const [status, setStatus] = useState('securable')
  const [order, setOrder] = useState('strongest')
  const [open, setOpen] = useState(null)
  const price = amount * (rates?.[coin] ?? 1)
  const share = settings.defenceWeight / (settings.damageWeight + settings.defenceWeight) * 100

  const run = async () => {
    if (state.settings.trade === null) return set({ panel: 'trade', after: run })
    const here = state.settings.trade === 'here'
    const slots = chosen ? [chosen] : items.filter(i => !i.node && (i.item || i.slot !== 'Weapon 2')).map(i => i.slot)
    set({ settings: await call('settings', { budget: { amount, coin } }) })
    setOpen(null)
    const turn = { started: Date.now(), slots, offers: [], mods: null, revision: build.revision }
    set({ search: turn })
    const update = patch => { Object.assign(turn, patch); if (state.search?.started === turn.started) set({ search: { ...turn } }) }
    for (const [i, name] of slots.entries()) {
      update({ working: name, step: 'weighing', done: i })
      try {
        const found = await call('upgrades', { slot: name, price, status, here, light: slots.length > 1 }, step => update({ step }))
        if (!here) { if (slots.length === 1) openLink(found.link); update({ links: [...(turn.links ?? []), [name, found.link]], mods: found.mods }); continue }
        update({ offers: [...turn.offers, ...found.offers.map(o => ({ ...o, slot: name }))], mods: found.mods, link: found.link, from: found.from })
        if (found.until) throw found
      } catch (error) { update({ error }); if (error.until) break }
    }
    update({ working: null })
  }

  const offers = useMemo(() => (search?.offers ?? []).filter(o => total(o) > 0.05), [search])
  const value = { strongest: total, perDivine: o => total(o) / Math.max(o.price ?? Infinity, 1), cheapest: o => -(o.price ?? Infinity) }[order]
  const sorted = [...offers].sort((a, b) => value(b) - value(a)).slice(0, 60)
  const stale = search && search.revision !== build.revision
  return html`<div class="page split">
    <div>
      <div class="toolbar">
        <label class="budget"><span class="dim">${t('budget')}</span><input type="number" min="0" step="any" value=${amount} onInput=${e => setAmount(+e.target.value)} /><button onClick=${() => setCoin(coin === 'divine' ? 'exalted' : 'divine')}><${Coin} kind=${coin} /></button></label>
        <label class="scale"><span>${t('damage')}</span><input type="range" min="0" max="100" value=${share} onChange=${async e => { const v = +e.target.value / 100; set({ settings: await call('settings', { damageWeight: 1 - v, defenceWeight: v }) }) }} /><span>${t('defence')}</span></label>
        <select value=${status} onChange=${e => setStatus(e.target.value)}><option value="securable">${t('instant')}</option><option value="available">${t('anyStatus')}</option></select>
        <button class="button primary" disabled=${!!search?.working} onClick=${run}>${t('findUpgrades')}</button>
      </div>
      <div class="strip">
        <button class="all ${chosen ? '' : 'on'}" onClick=${() => set({ slot: 'all' })}>${t('everySlot')}</button>
        ${items.map(i => html`<button key=${i.slot} class="slot ${i.item ? rarityOf(i.item) : ''} ${i.slot === chosen ? 'on' : ''}" title=${slotName(i.slot)} onClick=${() => set({ slot: i.slot })}>${i.item ? html`<${ItemArt} item=${i.item} />` : html`<em>${slotName(i.slot)}</em>`}</button>`)}
      </div>
      ${search?.working && html`<${Busy} text=${`${slotName(search.working)} · ${t(search.step)}${search.slots.length > 1 ? ` · ${search.done + 1}/${search.slots.length}` : ''}`} />`}
      ${search?.error && !search.working && html`<${Failure} error=${search.error} retry=${run} />`}
      ${search?.links && html`<div class="links">${search.links.map(([name, link]) => html`<button class="button" onClick=${() => openLink(link)}>${slotName(name)}</button>`)}</div>`}
      ${sorted.length > 0 && html`<div class="between"><${Tabs} value=${order} options=${['strongest', 'perDivine', 'cheapest'].map(k => [k, t(k)])} onChange=${setOrder} /><span class="dim">${offers.length} ${t('of')} ${search.offers.length}</span></div>
        <div class="offers ${stale ? 'stale' : ''}">${sorted.map(o => html`<${Offer} key=${o.id} offer=${o} on=${open?.id === o.id} many=${search.slots.length > 1} onClick=${() => setOpen(o)} />`)}</div>`}
      ${!search && html`<div style="height:14px" /><${Worth} onPick=${entry => set({ slot: entry.slot })} />`}
      ${search && !search.working && !search.links && !search.error && offers.length === 0 && html`<p class="empty">${t('nothing')}${search.from && html` · ${t('from')} <${Price} value=${search.from} />`}</p>`}
    </div>
    <aside>${open ? html`<${Detail} key=${open.id + build.revision} offer=${open} />` : search?.mods && html`<${Weights} mods=${search.mods} link=${search.link} />`}</aside>
  </div>`
}

function Offer({ offer: o, on, many, onClick }) {
  return html`<button class="offer ${on ? 'on' : ''}" onClick=${onClick}>
    <span class="cell"><${ItemArt} item=${o} /></span>
    <span class="what"><b style=${{ color: `var(--${o.rarity.toLowerCase()})` }}>${o.name}</b>${many && html` <small>${slotName(o.slot)}</small>`}<small class="mods">${o.mods.filter(m => m.kind !== 'rune').map(m => m.text).join(' · ')}</small></span>
    <span class="num"><b class=${tone(o.verdict.dmgPct ?? 0)}>${pct(o.verdict.dmgPct ?? 0)}</b><small>${t('damage').toLowerCase()}</small></span>
    <span class="num"><b class=${tone(o.verdict.ehpPct ?? 0)}>${pct(o.verdict.ehpPct ?? 0)}</b><small>${t('life').toLowerCase()}</small></span>
    <span class="num cost"><${Price} value=${o.price} />${(!o.verdict.usable || !o.verdict.capped) && html`<small class="down">${t(o.verdict.usable ? 'breaksResist' : 'missingStats')}</small>`}</span>
  </button>`
}

function Detail({ offer: o }) {
  const { data } = useLoad(() => engine('compare', { raw: o.raw, slot: o.slot }), [])
  const slot = data?.slots[0]
  if (!data) return html`<${Busy} />`
  return html`<${ItemCard} item=${{ ...data.item, icon: o.icon, w: o.w, h: o.h }}>
    <div class="actions">
      <div class="gives"><${Price} value=${o.price} />${o.currency !== 'exalted' && o.currency !== 'divine' && html`<small>${n(o.amount)} ${o.currency}</small>`}</div>
      <div class="row"><button class="button primary" onClick=${async () => openLink(await call('offerLink', { offer: o }))}>${t('openOffer')}</button>
        <button class="button" onClick=${() => edit('equip', { slot: slot.slot, raw: o.raw })}>${t('equip')}</button></div>
      ${slot?.verdict.lost ? html`<p class="down">${t('loses')} ${slot.verdict.lost}</p>` : slot && html`<${Changes} list=${slot.changes} limit=${14} />`}
    </div><//>`
}

function Weights({ mods, link }) {
  const top = Math.max(...mods.map(m => m.gain))
  return html`<section><${Heading} side=${link && html`<button class="button small" onClick=${() => openLink(link)}>${t('onSite')}</button>`}>${t('weights')}<//>
    <div class="weights">${mods.filter(m => m.gain > 0 && m.id.startsWith('explicit') && !m.text.startsWith('explicit')).slice(0, 16).map(m => html`<p><span>${m.text.replace('#', m.typical ?? '#')}</span><span class="meter"><i style=${{ width: `${m.gain / top * 100}%` }} /></span></p>`)}</div></section>`
}
