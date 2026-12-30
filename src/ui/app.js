import { html, render, useStore, useEffect, state, set, call, change, say, explain, go } from './core.js'
import { Top, Rail, hasRail } from './shell.js'
import { Character } from './pages/character.js'
import { Tree } from './pages/tree.js'
import { t, setLanguage } from './i18n.js'

const PAGES = { character: Character, tree: Tree }

function App() {
  const s = useStore()
  const Page = PAGES[s.page]
  const rail = hasRail(s)
  return html`<${Top} />
    ${rail ? html`<${Rail} />` : html`<span />`}
    <main>${Page && (s.build || !['character', 'tree'].includes(s.page)) && html`<${Page} />`}</main>
    ${s.notice && html`<div class="notice">${s.notice.text}${s.notice.action && html`<button onClick=${s.notice.action[1]}>${s.notice.action[0]}</button>`}</div>`}`
}

async function start() {
  const root = document.getElementById('app')
  const boot = await call('boot')
  setLanguage(boot.settings.language)
  set({ settings: boot.settings, builds: boot.builds, game: boot.game })
  render(html`<${App} />`, root)
  const wide = () => root.classList.toggle('wide', !hasRail(state))
  call('art').then(art => set({ art }), () => {})
  call('rates').then(rates => set({ rates }), () => {})
  const last = boot.builds.find(b => b.id === boot.settings.last) ?? boot.builds[0]
  if (last) await change(() => call('open', { id: last.id }))
  wide()
  document.documentElement.dataset.ready = 'yes'
}
start()
