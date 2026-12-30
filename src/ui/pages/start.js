// The first time: getting Path of Building, then the player's character.
import { html, useStore, useState, useEffect, call, set, explain, Heading } from '../core.js'
import { ImportBox, NewBuild } from '../panels.js'
import { t } from '../i18n.js'

export function Start({ onReady }) {
  const { progress, stage } = useStore()
  const [error, setError] = useState(null)
  const get = async () => {
    setError(null)
    try { await call('update'); onReady() } catch (e) { setError(e) }
  }
  useEffect(() => { if (stage === 'download') get() }, [stage])
  const share = progress?.total ? progress.done / progress.total * 100 : 0
  return html`<div class="start">
    <h1>Cairn</h1>
    ${stage === 'download' ? html`<p>${error ? explain(error) : t('downloading')}</p>${error ? html`<button class="button primary" onClick=${get}>${t('retry')}</button>` : html`<span class="meter"><i style=${{ width: `${share}%` }} /></span>`}`
      : html`<div class="choices"><${ImportBox} /><${Heading}>${t('newBuild')}<//><${NewBuild} /></div>`}
    <footer>This product isn't affiliated with or endorsed by Grinding Gear Games in any way.</footer>
  </div>`
}
