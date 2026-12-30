// Where the app keeps things, its settings, and every download it makes.
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, rename, stat, utimes } from 'node:fs/promises'
import { readFileSync, mkdirSync } from 'node:fs'

export const root = join(import.meta.dirname, '../..')
export const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version

const home = homedir()
export const dataDir = process.env.CAIRN_HOME ?? (
  process.platform === 'win32' ? join(process.env.APPDATA ?? join(home, 'AppData/Roaming'), 'Cairn')
  : process.platform === 'darwin' ? join(home, 'Library/Application Support/Cairn')
  : join(process.env.XDG_DATA_HOME || join(home, '.local/share'), 'cairn'))
export const inData = (...parts) => join(dataDir, ...parts)
mkdirSync(dataDir, { recursive: true })

export async function save(path, content) {
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}.${Math.random().toString(36).slice(2, 8)}`
  await writeFile(temp, content)
  await rename(temp, path)
}
export async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
}

/* Settings: a flat object, only what differs from the defaults is written. */
const DEFAULTS = { language: /^es/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'es' : 'en', league: null, trade: null, logPath: null, pobDir: null, liveTree: true, damageWeight: 1, defenceWeight: 0.5 }
const settingsPath = inData('settings.json')
let settings = { ...DEFAULTS }
try { settings = { ...DEFAULTS, ...JSON.parse(readFileSync(settingsPath, 'utf8')) } } catch {}
export const getSettings = () => settings
export async function setSettings(patch) {
  settings = { ...settings, ...patch }
  await save(settingsPath, JSON.stringify(settings, null, 2))
  return settings
}

/* Downloads. Every answer is kept on disk; an old copy is better than none when the network fails. */
const AGENT = `Cairn/${version} (desktop companion for Path of Exile 2)`
export class HttpError extends Error {
  constructor(response, url, body) { super(`HTTP ${response.status} ${new URL(url).host}`); this.status = response.status; this.headers = response.headers; this.body = body }
}
// How requests leave: the window sends the ones to the trade site as a browser does, and keeps its cookies.
let send = fetch
export const sendWith = how => { send = how }
export async function request(url, options = {}) {
  const response = await send(url, {
    signal: AbortSignal.timeout(options.timeout ?? 30000), ...options,
    headers: { 'User-Agent': AGENT, ...options.headers },
  })
  if (!response.ok) throw new HttpError(response, url, await response.text().catch(() => ''))
  return response
}

const running = new Map()
const file = url => inData('cache', createHash('sha1').update(url).digest('hex'))

// ttl in seconds; Infinity for what never changes. `keep` trims the answer before it is stored.
export function cached(url, { ttl = 3600, keep, raw = false } = {}) {
  if (running.has(url)) return running.get(url)
  const job = (async () => {
    const path = file(url)
    const age = await stat(path).then(s => (Date.now() - s.mtimeMs) / 1000, () => Infinity)
    const read = async () => raw ? readFile(path) : JSON.parse(await readFile(path, 'utf8'))
    if (age < ttl || (ttl === Infinity && age !== Infinity)) return read()
    try {
      const response = await request(url)
      const body = raw ? Buffer.from(await response.arrayBuffer()) : await response.json()
      const value = keep ? keep(body) : body
      await save(path, raw ? value : JSON.stringify(value))
      return value
    } catch (error) {
      if (age === Infinity) throw error
      // Try again in ten minutes instead of on every call.
      const later = Date.now() / 1000 - Math.max(0, ttl - 600)
      await utimes(path, later, later).catch(() => {})
      return read()
    }
  })().finally(() => running.delete(url))
  running.set(url, job)
  return job
}

export async function pool(items, size, work) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; await work(items[i], i) }
  }))
}
