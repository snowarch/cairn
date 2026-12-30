import { html, render, useStore, useEffect, state, set, call, change, say, explain, go } from './core.js'
import { Top, Rail, hasRail } from './shell.js'
import { Character } from './pages/character.js'
import { Tree } from './pages/tree.js'
import { Skills } from './pages/skills.js'
import { Upgrades } from './pages/upgrades.js'
import { Compare } from './pages/compare.js'
import { Market } from './pages/market.js'
import { Compendium, Search } from './pages/compendium.js'
import { Session } from './pages/session.js'
import { arrived } from './pages/crowd.js'
import { Start } from './pages/start.js'
import { Builds, Check, Conditions, Settings, TradeChoice, openBuild } from './panels.js'
import { t, setLanguage } from './i18n.js'

const PAGES = { character: Character, tree: Tree, skills: Skills, upgrades: Upgrades, compare: Compare, market: Market, compendium: Compendium, session: Session }
const FREE = new Set(['market', 'compendium', 'session'])
const PANELS = { builds: Builds, check: Check, search: Search, conditions: Conditions, settings: Settings, trade: TradeChoice }

function App() {
  const s = useStore()
  const Page = s.build || FREE.has(s.page) ? PAGES[s.page] : null
  const Panel = PANELS[s.panel]
  const rail = hasRail(s)
  if (s.stage === 'download' || s.stage === 'loading') return html`<div class="shell bare">${s.stage === 'download' && html`<${Start} onReady=${ready} />`}</div>`
  return html`<div class="shell ${rail ? '' : 'wide'} ${s.busy ? 'working' : ''}">
    <${Top} />
    ${rail ? html`<${Rail} />` : html`<span />`}
    <main key=${s.page}>${Page ? html`<${Page} />` : !s.busy && html`<${Start} />`}</main>
    ${Panel && html`<${Panel} />`}
    ${s.notice && html`<div class="notice"><span>${s.notice.text}</span>${s.notice.action && html`<button onClick=${() => { const run = s.notice.action[1]; set({ notice: null }); run() }}>${s.notice.action[0]}</button>`}</div>`}
  </div>`
}

const isItem = text => /^(Item Class|Rarity): /.test(text.trim())
const isBuild = text => /^(https?:\/\/)?(www\.)?(maxroll\.gg\/poe2\/pob|pob\.codes|pobb\.in|poe2?\.ninja|poe2db\.tw\/pob)\//.test(text.trim()) || /^pob2?:/.test(text) || /^eN[\w+/=-]{200,}$/.test(text.trim())
const typing = () => ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)

addEventListener('paste', e => {
  const text = e.clipboardData.getData('text')
  if (isItem(text)) { e.preventDefault(); set({ panel: 'check', copied: text }) } else if (!typing() && isBuild(text)) openBuild({ text })
})
addEventListener('keydown', e => {
  const command = e.ctrlKey || e.metaKey
  if (e.key === 'Escape' && state.panel) set({ panel: null, pick: null, after: null })
  else if (command && e.key.toLowerCase() === 'k') { e.preventDefault(); set({ panel: 'search', pick: null }) }
  else if (command && e.key.toLowerCase() === 'z' && !typing() && state.build) { e.preventDefault(); change(() => call('travel', { to: e.shiftKey ? 'redo' : 'undo' })) }
  else if (e.altKey && /^[1-8]$/.test(e.key)) { const page = Object.keys(PAGES)[e.key - 1]; if (state.build || FREE.has(page)) go(page) }
})

window.cairn.on((event, payload) => {
  if (event === 'update') set({ progress: payload })
  else if (event === 'session') set({ session: payload })
  else if (event === 'build') set({ build: payload })
  else if (event === 'check') set({ panel: 'check', copied: isItem(payload) ? payload : null })
  else if (event === 'crowd') arrived(payload)
  else if (event === 'open') openBuild(/^pob2?:/.test(payload) ? { text: payload } : { path: payload })
  else if (event === 'source-changed') say(t('sourceChanged'), [t('update'), () => change(() => call('refresh'))])
})

async function ready() {
  const boot = await call('boot')
  setLanguage(boot.settings.language)
  set({ settings: boot.settings, builds: boot.builds, game: boot.game, version: boot.version, engineVersion: boot.engine, stage: boot.engine ? 'ready' : 'download' })
  if (!boot.engine) return
  call('art').then(art => set({ art }), () => {})
  call('rates').then(rates => set({ rates }), () => {})
  call('newer').then(release => set({ release }), () => {})
  call('session').then(session => set({ session }), () => {})
  const last = boot.builds.find(b => b.id === boot.settings.last) ?? boot.builds[0]
  if (last) await change(() => call('open', { id: last.id }))
  document.documentElement.dataset.ready = 'yes'
  window.cairn.ready()
}
render(html`<${App} />`, document.getElementById('app'))
ready()
