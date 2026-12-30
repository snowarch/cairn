// What other players of the same class and skill use, read from the poe.ninja page the player opens. poe.ninja keeps its
// builds for its own site and lets an app read what is on a page someone has open, so that is all this does: it asks for
// nothing of its own, and the page is there to be looked at and filtered further.
export const SITE = 'https://poe.ninja'
export const page = (league, who, skill) => `${SITE}/poe2/builds/${league.toLowerCase().replace(/^(hc|ssf) (.*)$/, '$2$1').replace(/[^a-z]/g, '')}?${new URLSearchParams({ class: who, ...(skill && { skills: skill }) })}`

// Runs in the page: the lists at its side, each with its share. They only draw the rows in view, so it scrolls them.
export const READER = `(async () => {
  const rest = ms => new Promise(done => setTimeout(done, ms))
  const side = () => document.querySelector('nav[aria-label="Sidebar"]')
  const total = () => document.querySelector('main')?.innerText.match(/Found ([\\d,.]+) characters/)?.[1]
  for (let i = 0; i < 80 && !(total() && side()?.querySelectorAll('h2').length > 3); i++) await rest(250)
  if (!total()) return null
  await rest(400)
  const lists = []
  for (const title of side().querySelectorAll('h2')) {
    let block = title.parentElement
    while (block && !block.querySelector('[role=checkbox], input[type=checkbox], li')) block = block.parentElement
    if (!block || block.querySelectorAll('h2').length > 1) continue
    const rows = new Map()
    const scroller = [...block.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY))
    const back = scroller?.scrollTop
    for (let turn = 0; turn < 8; turn++) {
      for (const row of block.querySelectorAll('[role=checkbox], label, li')) {
        const words = row.innerText.split('\\n').map(s => s.trim()).filter(Boolean)
        const share = words.at(-1)?.match(/^([\\d.]+)%$/)
        const chosen = row.getAttribute('aria-checked') === 'true'
        if (words.length && (share || chosen)) rows.set(words[0], share ? +share[1] : 100)
      }
      if (!scroller || scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) break
      scroller.scrollTop += scroller.clientHeight * 0.8
      await rest(60)
    }
    if (scroller) scroller.scrollTop = back
    lists.push({ title: title.textContent.trim(), rows: [...rows] })
  }
  return { total: +total().replace(/\\D/g, ''), lists, url: location.href }
})()`

export const fold = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// The lists of the page as the app needs them. Only groups and shares come through: no player is named.
export function sortOut({ total, lists, url }, skill) {
  const of = title => lists.find(l => fold(l.title) === fold(title))?.rows ?? []
  const pick = (rows, least, most) => rows.filter(([, share]) => share >= least).slice(0, most).map(([name, share]) => ({ name, share }))
  const items = of('Items')
  return {
    total, url,
    share: Object.fromEntries([...of(`${skill} Linked Gems`)].map(([name, share]) => [fold(name), share])),
    uniques: pick(items.filter(([name]) => !/^(Rare|Magic|Normal|Unique) /.test(name)), 4, 16),
    supports: pick(of(`${skill} Linked Gems`), 4, 14),
    spirit: pick(of('Spirit Skills'), 10, 10),
    skills: pick(of('Main Skills').filter(([name]) => fold(name) !== fold(skill ?? '')), 9, 8),
    passives: pick(of('Passives'), 5, 14),
    anoints: pick(of('Anointed Passives'), 2, 8),
    weapons: pick(of('Weapon Configuration'), 5, 4),
  }
}
