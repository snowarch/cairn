// Shared by every screen: the state, the calls to the main process, numbers and prices.
import { html, useEffect, useReducer, useRef, useState } from './vendor/preact.js'
import { locale, t } from './i18n.js'

export { html, useEffect, useRef, useState } from './vendor/preact.js'
export { useMemo, useCallback, useLayoutEffect, render } from './vendor/preact.js'

/* ---- state ---- */
export const state = {
  page: 'character', build: null, builds: [], settings: {}, art: { bases: {}, uniques: {}, gems: {} }, rates: null, league: null, session: null,
  slot: null, panel: null, notice: null, look: null, crowd: null, busy: 0, stage: 'loading', progress: null,
}
const listeners = new Set()
export function set(patch) { Object.assign(state, patch); for (const l of listeners) l() }
export function useStore() {
  const [, refresh] = useReducer(x => x + 1, 0)
  useEffect(() => { listeners.add(refresh); return () => listeners.delete(refresh) }, [])
  return state
}

/* ---- calls ---- */
export async function call(method, params, onProgress) {
  const { result, error, until } = await window.cairn.call(method, params, onProgress)
  if (error) throw Object.assign(new Error(error), { until })
  return result
}
export const engine = (method, params, onProgress) => call('engine', { method, params }, onProgress)

export function say(text, action) {
  const notice = { text, action }
  set({ notice })
  setTimeout(() => { if (state.notice === notice) set({ notice: null }) }, action ? 12000 : 3500)
}
export const explain = error => error.until ? `${t('limitUntil')} ${new Date(error.until).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}`
  : error.message === 'import' ? t('cantRead') : error.message === 'ninja' ? t('ninja') : error.message === 'damaged' ? t('damaged') : /luajit/.test(error.message) ? t('needsLuajit') : /fetch failed|ENOTFOUND|ECONN|timeout/i.test(error.message) ? t('offline') : error.message.split('\n')[0]

// Work that changes the build: the answer is the build as it ends up.
export async function change(work) {
  set({ busy: state.busy + 1 })
  try { const build = await work(); if (build) set({ build }); return build } catch (error) { console.error(error); say(explain(error)) } finally { set({ busy: state.busy - 1 }) }
}
export const edit = (method, params) => change(() => engine(method, params))

// Loads something and keeps the last answer on screen while a newer one comes.
export function useLoad(work, deps) {
  const [result, setResult] = useState({ loading: true })
  const turn = useRef(0)
  useEffect(() => {
    const mine = ++turn.current
    setResult(r => ({ ...r, loading: true, error: null, progress: null }))
    Promise.resolve(work(progress => { if (mine === turn.current) setResult(r => ({ ...r, progress })) })).then(
      data => { if (mine === turn.current) setResult({ data }) },
      error => { if (mine === turn.current) { console.error(error); setResult({ error }) } })
    return () => { turn.current++ }
  }, deps)
  return result
}

/* ---- numbers ---- */
export const n = (v, digits = 0) => v == null ? '–' : v.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: 0 })
export const short = v => v == null ? '–' : Math.abs(v) >= 1e14 ? '∞' : Math.abs(v) >= 1e7 ? `${n(v / 1e6, 2)} M` : n(v)
export const signed = (v, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n(Math.abs(v), Math.abs(v) >= 100 ? 0 : digits)}`
export const pct = (v, digits = 1) => v == null ? '–' : Math.abs(v) < 0.05 ? '0%' : `${signed(v, digits)}%`
export const tone = v => v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat'
export const Delta = ({ value, digits }) => html`<span class="delta ${tone(value)}">${pct(value, digits)}</span>`
export function duration(ms) {
  const s = Math.round(ms / 1000)
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60]
  return h ? `${h}:${String(m).padStart(2, '0')} h` : m ? `${m}:${String(s % 60).padStart(2, '0')}` : `0:${String(s).padStart(2, '0')}`
}

/* ---- art ---- */
export const artUrl = path => path ? `cairn://art/${path.split('/').map(encodeURIComponent).join('/')}` : null
export const COIN = { divine: 'Art/2DItems/Currency/CurrencyModValues.webp', exalted: 'Art/2DItems/Currency/CurrencyAddModToRare.webp', chaos: 'Art/2DItems/Currency/CurrencyRerollRare.webp' }
export const Coin = ({ kind }) => html`<img class="coin" src=${artUrl(COIN[kind])} alt=${kind} />`

// Prices are kept in Exalted Orbs and shown in the coin people would ask for them.
export function Price({ value, per }) {
  if (value == null) return html`<span class="price dim">–</span>`
  const divine = state.rates?.divine
  const big = divine && value >= divine * 0.95
  const amount = big ? value / divine : value
  return html`<span class="price">${n(amount, amount < 0.1 ? 3 : amount < 10 ? 2 : amount < 100 ? 1 : 0)}<${Coin} kind=${big ? 'divine' : 'exalted'} />${per && html`<small>${per}</small>`}</span>`
}

/* ---- small pieces ---- */
export const Heading = ({ children, side }) => html`<header class="heading"><h2>${children}</h2><i />${side}</header>`
export const Busy = ({ text }) => html`<div class="busy"><i /><span>${text ?? t('loading')}</span></div>`
export const Failure = ({ error, retry }) => html`<div class="failure"><span>${explain(error)}</span>${retry && html`<button onClick=${retry}>${t('retry')}</button>`}</div>`
// The trade site asked to wait: it goes on by itself, and meanwhile the search is a click away.
export function Later({ until, link }) {
  const [, tick] = useState(0)
  useEffect(() => { const timer = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(timer) }, [])
  const left = Math.max(0, Math.ceil((until - Date.now()) / 1000))
  return html`<div class="later"><span>${t('goesOn')} <b>${left < 100 ? `${left} s` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</b></span>${link && html`<button class="button small" onClick=${() => openLink(link)}>${t('openTrade')}</button>`}</div>`
}
export const Tabs = ({ value, options, onChange }) => html`<div class="tabs" role="tablist">${options.map(([id, label]) => html`
  <button role="tab" aria-selected=${id === value} class=${id === value ? 'on' : ''} onClick=${() => onChange(id)}>${label}</button>`)}</div>`

export function Spark({ values, width = 96, height = 24 }) {
  const known = values?.map((v, i) => [i, v]).filter(([, v]) => v != null) ?? []
  if (known.length < 2) return html`<svg class="spark" width=${width} height=${height} />`
  const all = known.map(([, v]) => v)
  const [low, high] = [Math.min(...all), Math.max(...all)]
  const x = i => 1 + i / (values.length - 1) * (width - 2)
  const y = v => high === low ? height / 2 : height - 2 - (v - low) / (high - low) * (height - 4)
  return html`<svg class="spark ${tone(all.at(-1) - all[0])}" width=${width} height=${height}><path d=${known.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')} /></svg>`
}

export function useKey(key, action, deps = []) {
  useEffect(() => {
    const listen = e => { if (e.key === key) action(e) }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, deps)
}
export const go = (page, patch) => set({ page, panel: null, ...patch })
export const openLink = url => call('openLink', { url })
