// Gear laid out as in the game's inventory, with what every piece gives to the build.
import { html, useStore, useLoad, useState, useEffect, set, state, go, edit, engine, call, openLink, say, explain, Heading, Delta, Busy, Failure, pct } from '../core.js'
import { ItemArt, ItemCard, artOf, rarityOf } from '../item.js'
import { t } from '../i18n.js'

// slot: x, y, width, height in inventory cells
const PLACES = {
  'Weapon 1': [0, 0, 2, 4], 'Weapon 2': [9.1, 0, 2, 4], Helmet: [4.55, 0, 2, 2], 'Body Armour': [4.55, 2.12, 2, 3], Belt: [4.55, 5.24, 2, 1],
  Amulet: [6.77, 2.12, 1, 1], 'Ring 1': [3.33, 3.24, 1, 1], 'Ring 2': [6.77, 3.24, 1, 1], 'Ring 3': [3.33, 2.12, 1, 1], Gloves: [2.33, 4.36, 2, 2], Boots: [6.77, 4.36, 2, 2],
  'Flask 1': [0, 4.36, 1, 2], 'Flask 2': [1.06, 4.36, 1, 2], 'Charm 1': [9.1, 4.36, 1, 1], 'Charm 2': [10.12, 4.36, 1, 1], 'Charm 3': [9.61, 5.36, 1, 1],
}
const U = 61
export const slotName = slot => slot.replace(/^Weapon 1.*/, 'Main hand').replace(/^Weapon 2.*/, 'Off hand').replace(/^Jewel \d+/, 'Jewel')

export function Slot({ entry, place, on, onClick }) {
  const { item } = entry
  const style = place && { left: `calc(var(--u) * ${place[0]})`, top: `calc(var(--u) * ${place[1]})`, width: `calc(var(--u) * ${place[2]})`, height: `calc(var(--u) * ${place[3]})` }
  const art = item && artOf(item)
  const size = art && place ? Math.min(U * place[2] / art[1], U * place[3] / art[2], U) * 0.96 : 52
  return html`<button class="slot ${item ? rarityOf(item) : ''} ${on ? 'on' : ''}" style=${style} onClick=${onClick} title=${item ? '' : slotName(entry.slot)}>
    ${item ? html`<${ItemArt} item=${item} size=${size} />` : html`<em>${slotName(entry.slot)}</em>`}</button>`
}

export function Character() {
  const { build, slot } = useStore()
  const { items } = build.snapshot
  const hasSwap = items.some(i => i.slot.endsWith('Swap') && i.item)
  const [swap, setSwap] = useState(build.snapshot.weaponSet === 2 || (hasSwap && !items.some(i => /^Weapon \d$/.test(i.slot) && i.item)))
  const weights = useLoad(() => engine('weights'), [build.revision])
  const bySlot = Object.fromEntries((weights.data ?? []).map(w => [w.slot, w]))
  const shown = items.filter(i => {
    const weapon = i.slot.match(/^Weapon \d( Swap)?$/)
    return !weapon || !!weapon[1] === swap
  })
  const chosen = items.find(i => i.slot === slot) ?? items.find(i => i.slot === 'Body Armour' && i.item) ?? items.find(i => i.item) ?? items[0]
  const jewels = items.filter(i => i.node && i.item)
  const pick = entry => set({ slot: entry.slot })
  return html`<div class="page split">
    <div style="display:grid;gap:26px">
      <div class="doll">
        ${shown.map(entry => {
          const place = PLACES[entry.slot.replace(' Swap', '')]
          return place && !entry.node && html`<${Slot} key=${entry.slot} entry=${entry} place=${place} on=${entry === chosen} onClick=${() => pick(entry)} />`
        })}
        ${hasSwap && html`<div class="swap" style=${{ left: `${U * 2.2}px`, top: 0 }}>${['I', 'II'].map((l, i) => html`<button class=${swap === !!i ? 'on' : ''} onClick=${() => setSwap(!!i)}>${l}</button>`)}</div>`}
      </div>
      ${jewels.length > 0 && html`<section><${Heading}>${t('jewels')}<//><div class="jewels" style="margin-top:12px">${jewels.map(j => html`<${Slot} key=${j.slot} entry=${j} on=${j === chosen} onClick=${() => pick(j)} />`)}</div></section>`}
      <${Worth} onPick=${pick} />
    </div>
    <aside>${chosen?.item ? html`<${ItemCard} item=${chosen.item}><${Actions} entry=${chosen} weight=${bySlot[chosen.slot]} /><//>` : chosen && html`<${EmptySlot} entry=${chosen} />`}</aside>
  </div>`
}
// The pieces that give the least come first: that is where a better one shows most.
export function Worth({ onPick }) {
  const { build } = useStore()
  const weights = useLoad(() => engine('weights'), [build.revision])
  if (weights.error) return html`<${Failure} error=${weights.error} />`
  if (!weights.data) return html`<${Busy} />`
  const items = Object.fromEntries(build.snapshot.items.map(i => [i.slot, i]))
  const ranked = weights.data.filter(w => items[w.slot]?.item).sort((a, b) => total(a) - total(b))
  if (!ranked.length) return null
  return html`<section><${Heading}>${t('worth')}<//><div class="worth">${ranked.map(w => html`<button key=${w.slot} onClick=${() => onPick(items[w.slot])}>
    <span style=${{ color: `var(--${rarityOf(items[w.slot].item)})` }}>${items[w.slot].item.title ?? items[w.slot].item.name}</span>
    <span class="label">${gives(w.dmgPct)}<small> ${t('damage').toLowerCase()}</small></span><span class="label">${gives(w.ehpPct)}<small> ${t('life').toLowerCase()}</small></span></button>`)}</div></section>`
}
// Without the piece the build loses this much: that is what it gives.
const gain = v => v == null ? null : v <= -99.9 ? 100 : (100 / (100 + v) - 1) * 100
const gives = v => { const g = gain(v); return html`<span class=${g > 0.05 ? 'up' : g < -0.05 ? 'down' : 'flat'}>${g == null ? '–' : pct(g, 0)}</span>` }
const total = w => (gain(w.dmgPct) ?? 0) + (gain(w.ehpPct) ?? 0)

function Actions({ entry, weight }) {
  const similar = async () => {
    try { const { raw } = await engine('item', { id: entry.item.id }); openLink(await call('similar', { raw })) } catch (error) { say(explain(error)) }
  }
  return html`<div class="actions">
    ${weight && html`<div class="gives"><span>${t('damage')} <b>${gives(weight.dmgPct)}</b></span><span>${t('ehp')} <b>${gives(weight.ehpPct)}</b></span></div>`}
    <div class="row">
      ${!/Flask|Charm/.test(entry.slot) && html`<button class="button primary" onClick=${() => go('upgrades', { slot: entry.slot })}>${t('better')}</button>`}
      <button class="button" onClick=${similar}>${t('similar')}</button>
      <button class="button quiet" onClick=${() => edit('equip', { slot: entry.slot })}>${t('remove')}</button>
    </div></div>`
}
const EmptySlot = ({ entry }) => html`<article class="card"><header><h3>${slotName(entry.slot)}</h3></header><section><p class="type">${t('empty')}</p></section>
  <div class="actions"><div class="row"><button class="button primary" onClick=${() => go('upgrades', { slot: entry.slot })}>${t('better')}</button></div></div></article>`
