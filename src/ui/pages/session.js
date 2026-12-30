// What the game's log says about today: areas, time in each, deaths.
import { html, useStore, useState, useEffect, call, set, n, duration, Heading } from '../core.js'
import { t, locale } from '../i18n.js'

export async function chooseLog() {
  const path = await call('pick', { kind: 'log' })
  if (path) set({ game: await call('setLog', { path }) })
}

export function Session() {
  const { session: s, game } = useStore()
  const [, tick] = useState(0)
  useEffect(() => { const timer = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(timer) }, [])
  if (!game?.log) return html`<div class="page"><div class="empty"><h2>${t('noLog')}</h2><button class="button primary" onClick=${chooseLog}>${t('chooseLog')}</button></div></div>`
  if (!s?.started) return html`<div class="page"></div>`
  const live = Date.now() - s.last < 45 * 60e3
  const spent = a => a.time + (a.now && live && !s.afk ? Date.now() - a.entered : 0)
  const maps = s.areas.filter(a => !a.home)
  const inMaps = maps.reduce((sum, a) => sum + spent(a), 0)
  const home = s.areas.filter(a => a.home).reduce((sum, a) => sum + spent(a), 0)
  const real = maps.filter(a => spent(a) > 20e3)
  const hours = (inMaps + home) / 3.6e6
  const clock = at => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const longest = Math.max(1, ...maps.map(spent))
  return html`<div class="page">
    <dl class="figures">
      <div><dt>${t('maps')}</dt><dd>${real.length}</dd></div>
      <div><dt>${t('average')}</dt><dd>${real.length ? duration(inMaps / real.length) : '–'}</dd></div>
      <div><dt>${t('perHour')}</dt><dd>${hours > 0.05 ? n(real.length / hours, 1) : '–'}</dd></div>
      <div><dt>${t('deaths')}</dt><dd class=${s.deaths ? 'down' : ''}>${s.deaths}</dd></div>
      <div><dt>${t('played')}</dt><dd>${duration(inMaps + home)}</dd></div>
      <div><dt>${t('inHideout')}</dt><dd>${duration(home)}</dd></div>
    </dl>
    <table><thead><tr><th>${t('maps')}</th><th class="num">${t('level')}</th><th class="num">${t('time')}</th><th style="width:34%"></th><th class="num">${t('deaths')}</th><th class="num"></th></tr></thead>
      <tbody>${[...maps].reverse().map(a => html`<tr key=${a.id + a.first}><td class=${a.now && live ? 'gold' : ''}>${a.name}</td><td class="num dim">${a.level}</td><td class="num">${duration(spent(a))}</td>
        <td><span class="meter"><i style=${{ width: `${spent(a) / longest * 100}%` }} /></span></td><td class="num down">${a.deaths || ''}</td><td class="num dim">${clock(a.first)}</td></tr>`)}</tbody></table>
  </div>`
}
