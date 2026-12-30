// The installed game: its log file, read as it grows, and the folder where it looks for build plans.
import { existsSync, readFileSync } from 'node:fs'
import { open, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { getSettings, save } from './store.js'

const APP = '2694490'
const home = homedir()

function steamLibraries() {
  const roots = process.platform === 'win32' ? ['C:/Program Files (x86)/Steam', 'C:/Program Files/Steam']
    : process.platform === 'darwin' ? [join(home, 'Library/Application Support/Steam')]
    : [join(home, '.local/share/Steam'), join(home, '.steam/steam'), join(home, '.var/app/com.valvesoftware.Steam/.local/share/Steam'), join(home, 'snap/steam/common/.local/share/Steam')]
  const found = new Set()
  for (const root of roots) {
    try { for (const [, path] of readFileSync(join(root, 'steamapps/libraryfolders.vdf'), 'utf8').matchAll(/"path"\s+"([^"]+)"/g)) found.add(path.replaceAll('\\\\', '/')) } catch {}
  }
  return [...found]
}

export function find() {
  const libraries = steamLibraries()
  const logs = [getSettings().logPath, ...libraries.map(l => join(l, 'steamapps/common/Path of Exile 2/logs/Client.txt')),
    'C:/Program Files (x86)/Grinding Gear Games/Path of Exile 2/logs/Client.txt']
  const documents = process.platform === 'win32' ? [join(home, 'Documents'), join(home, 'OneDrive/Documents')]
    : libraries.map(l => join(l, `steamapps/compatdata/${APP}/pfx/drive_c/users/steamuser/Documents`))
  const folder = documents.map(d => join(d, 'My Games/Path of Exile 2')).find(existsSync)
  return { log: logs.find(p => p && existsSync(p)) ?? null, folder: folder ?? null }
}

// The game lists every .build file of this folder in its Build Planner.
export async function savePlan(name, text) {
  const { folder } = find()
  if (!folder) throw new Error('game')
  const path = join(folder, 'BuildPlanner', `${name.replace(/[<>:"/\\|?*]/g, ' ').trim() || 'Cairn'}.build`)
  await save(path, text)
  return path
}

/* ---- log ---- */

const LINE = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d) \d+ \S+ \[\w+ Client \d+\] (.*)$/
const EVENTS = [
  [/^Generating level (\d+) area "([^"]+)" with seed (\d+)/, m => ({ type: 'area', level: +m[1], id: m[2], seed: m[3] })],
  [/^: (\S+) \(([^)]+)\) is now level (\d+)/, m => ({ type: 'level', name: m[1], class: m[2], level: +m[3] })],
  [/^: (\S+) has been slain\./, m => ({ type: 'death', name: m[1] })],
  [/^Successfully (un)?allocated passive skill id: ([^,]+)/, m => ({ type: 'passive', id: m[2], on: !m[1] })],
  [/^: AFK mode is now (ON|OFF)/, m => ({ type: 'afk', on: m[1] === 'ON' })],
]
export function parse(line) {
  if (line.includes('***** LOG FILE OPENING')) return { type: 'start' }
  const m = line.match(LINE)
  if (!m) return null
  for (const [pattern, make] of EVENTS) {
    const e = m[7].match(pattern)
    if (e) return { ...make(e), at: +new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) }
  }
  return null
}

const away = id => /^(Hideout|G_|G\d+_town|.*(Town|Hub|Hideout))/i.test(id)

// What happened since the game was opened: areas with the time spent in each, deaths and levels.
export class Session {
  constructor() { this.name = this.class = this.level = null; this.reset() }
  reset() { Object.assign(this, { areas: [], deaths: 0, started: null, current: null, last: null, afk: null }) }
  #leave(at) {
    if (this.current && !this.afk) this.current.time += at - this.current.entered
  }
  add(e) {
    if (e.type === 'start') return this.reset()
    this.started ??= e.at
    this.last = e.at
    if (e.type === 'area') {
      this.#leave(e.at)
      const known = this.areas.find(a => a.seed === e.seed && a.id === e.id)
      this.current = known ?? { id: e.id, level: e.level, seed: e.seed, time: 0, deaths: 0, home: away(e.id), first: e.at }
      if (!known) this.areas.push(this.current)
      this.current.entered = e.at
    } else if (e.type === 'afk') {
      if (e.on) this.#leave(e.at)
      this.afk = e.on || null
      if (!e.on && this.current) this.current.entered = e.at
    } else if (e.type === 'death' && (!this.name || e.name === this.name)) {
      this.deaths++
      if (this.current) this.current.deaths++
    } else if (e.type === 'level') {
      this.name = e.name; this.class = e.class; this.level = e.level
    }
  }
  view() {
    return {
      name: this.name, class: this.class, level: this.level, deaths: this.deaths, started: this.started, last: this.last, afk: !!this.afk,
      areas: this.areas.map(a => ({ id: a.id, level: a.level, time: a.time, deaths: a.deaths, home: a.home, first: a.first, now: a === this.current, entered: a.entered })),
    }
  }
}

// Whose log it is only shows when a character gains a level: looks for the last time, from the end back.
async function lastLevel(path, size) {
  const handle = await open(path)
  try {
    const step = 16e6
    for (let end = size; end > 0; end -= step) {
      const from = Math.max(0, end - step - 400)
      const buffer = Buffer.alloc(end - from)
      await handle.read(buffer, 0, buffer.length, from)
      const at = buffer.lastIndexOf(') is now level ')
      if (at < 0) continue
      const line = buffer.toString('utf8', buffer.lastIndexOf('\n', at) + 1, buffer.indexOf('\n', at)).trim()
      const event = parse(line)
      if (event) return event
    }
  } finally { await handle.close() }
  return null
}

// Reads the end of the log, then what the game adds. Nothing else of the game is touched.
export class Log {
  #position = 0; #rest = ''; #timer
  constructor(onEvents, onName = () => {}) { this.onEvents = onEvents; this.onName = onName }
  async start(path, tail = 24e6) {
    this.stop()
    this.path = path
    const { size } = await stat(path)
    this.#position = Math.max(0, size - tail)
    this.onName(await lastLevel(path, size))
    await this.#read(true)
    this.#timer = setInterval(() => this.#read(false).catch(() => {}), 1500)
  }
  async #read(first) {
    const { size } = await stat(this.path)
    if (size < this.#position) { this.#position = 0; this.#rest = '' }
    if (size === this.#position) return
    const handle = await open(this.path)
    try {
      const buffer = Buffer.alloc(size - this.#position)
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, this.#position)
      this.#position += bytesRead
      const lines = (this.#rest + buffer.toString('utf8', 0, bytesRead)).split(/\r?\n/)
      this.#rest = lines.pop()
      const events = lines.map(parse).filter(Boolean)
      if (events.length) this.onEvents(events, first)
    } finally { await handle.close() }
  }
  stop() { clearInterval(this.#timer) }
}
