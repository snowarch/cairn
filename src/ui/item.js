// Items drawn the way the game draws them: the art in its cell and the description card.
// The card is the game's own text, so all of it stays in English.
import { html, state, n, artUrl } from './core.js'
import { t } from './i18n.js'

export const rarityOf = item => (item.rarity ?? 'NORMAL').toLowerCase()

// [art, width, height] in inventory cells
export function artOf(item) {
  const { uniques, bases } = state.art
  if (item.icon) return [item.icon, item.w, item.h]
  return (item.rarity === 'UNIQUE' && (uniques[item.title] ?? uniques[item.name])) || bases[item.base] || null
}
export function ItemArt({ item, size }) {
  const art = artOf(item)
  if (!art?.[0]) return html`<span class="art missing">${(item.base ?? item.name ?? '?').slice(0, 1)}</span>`
  return html`<img class="art" src=${art[0].startsWith('https:') ? art[0] : artUrl(art[0])} style=${size && { width: `${art[1] * size}px`, height: `${art[2] * size}px` }} alt="" draggable=${false} />`
}
// Skills that come with an item or a passive have no gem: the picture is what grants them.
export const GemArt = ({ id, size = 40, off, item }) => {
  const art = state.art.gems[id] ?? (item && artOf(item)?.[0])
  return html`<span class="gem-art ${off ? 'off' : ''}" style=${{ width: `${size}px`, height: `${size}px` }}>${art && html`<img src=${artUrl(art)} alt="" draggable=${false} onError=${e => { e.target.style.display = 'none' }} />`}</span>`
}

const line = (label, value, className = '') => value ? html`<p class="property"><span>${label}: </span><b class=${className}>${value}</b></p>` : null
const range = r => r && `${n(r[0])}–${n(r[1])}`

export function ItemCard({ item, children, compact }) {
  const rarity = rarityOf(item)
  const { armour: a, weapon: w, flask: f, req } = item
  const kinds = [['enchant', 'rune'], ['implicit'], ['explicit']].map(k => item.mods.filter(m => k.includes(m.kind))).filter(list => list.length)
  const needs = [req?.level > 1 && `Level ${req.level}`, req?.str && `${n(req.str)} Str`, req?.dex && `${n(req.dex)} Dex`, req?.int && `${n(req.int)} Int`].filter(Boolean)
  return html`<article class="card ${rarity} ${compact ? 'compact' : ''}">
    <header class=${item.title && rarity !== 'magic' ? 'two' : ''}>
      <h3>${item.title && rarity !== 'magic' ? item.title : item.name}</h3>
      ${item.title && rarity !== 'magic' && html`<h4>${item.base}</h4>`}
    </header>
    ${!compact && html`<div class="card-art"><${ItemArt} item=${item} size=${52} /></div>`}
    <section>
      <p class="type">${item.subType && !item.type?.includes(item.subType) ? `${item.type} · ${item.subType}` : item.type}</p>
      ${line('Quality', item.quality ? `+${item.quality}%` : null, 'blue')}
      ${a && html`${line('Block', a.block && `${n(a.block)}%`)}${line('Armour', a.armour && n(a.armour), 'blue')}${line('Evasion Rating', a.evasion && n(a.evasion), 'blue')}${line('Energy Shield', a.es && n(a.es), 'blue')}${line('Runic Ward', a.ward && n(a.ward), 'blue')}`}
      ${w && html`${line('Physical Damage', range(w.Physical))}${['Fire', 'Cold', 'Lightning', 'Chaos'].map(k => line(`${k} Damage`, range(w[k]), k.toLowerCase()))}${line('Critical Hit Chance', w.crit && `${n(w.crit, 2)}%`)}${line('Attacks per Second', w.speed && n(w.speed, 2))}${line('DPS', n(w.dps))}`}
      ${line('Spirit', item.spirit)}${line('Charm Slots', item.charms)}${line('Radius', item.radius)}${line('Limited to', item.limit)}
      ${f && html`${line('Recovers Life', f.life && n(f.life))}${line('Recovers Mana', f.mana && n(f.mana))}${line('Charges', f.max && `${n(f.used)} / ${n(f.max)}`)}`}
    </section>
    ${needs.length > 0 && html`<section><p class="property"><span>Requires: </span><b>${needs.join(', ')}</b></p></section>`}
    ${kinds.map(list => html`<section>${list.map(m => html`<p class="mod ${m.desecrated ? 'desecrated' : m.fractured ? 'fractured' : m.crafted ? 'crafted' : m.kind} ${m.unsupported ? 'unsupported' : ''}" title=${m.unsupported ? t('unsupported') : null}>${m.text}</p>`)}</section>`)}
    ${(item.corrupted || item.mirrored) && html`<section><p class="corrupted">${item.corrupted ? 'Corrupted' : 'Mirrored'}</p></section>`}
    ${children}
  </article>`
}
