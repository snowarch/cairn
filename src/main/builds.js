// Builds: reading them from whatever the player has at hand, and keeping them.
import { inflateSync, deflateSync } from 'node:zlib'
import { readFile, readdir, rm, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { inData, getSettings, readJson, request, save } from './store.js'

/* The sites PoB itself imports from: [address, raw code]. Not poe.ninja, which keeps its builds to its own
   site (https://poe.ninja/docs/api): there the player copies the code. */
const SITES = [
  [/maxroll\.gg\/poe2\/pob\/([\w-]+)/, 'https://maxroll.gg/poe2/api/pob/$1'],
  [/pob\.codes\/b\/([\w-]+)/, 'https://api.pob.codes/$1/raw'],
  [/pobb\.in\/(?:pob\/)?([\w-]+)/, 'https://pobb.in/pob/$1'],
  [/poe2db\.tw\/pob\/([\w-]+)/, 'https://poe2db.tw/pob/$1/raw'],
  [/pastebin\.com\/(?:raw\/)?(\w+)/, 'https://pastebin.com/raw/$1'],
  [/rentry\.co\/([\w-]+)/, 'https://rentry.co/paste/$1/raw'],
]
const PROTOCOL = { maxroll: 0, pobcodes: 1, pobbin: 2, poe2db: 3, pastebin: 4, rentry: 5 }

export function siteUrl(text) {
  const own = text.match(/^pob2?:[/\\]*(\w+)[/\\]+([\w-]+)/i)
  if (own && own[1].toLowerCase() in PROTOCOL) return SITES[PROTOCOL[own[1].toLowerCase()]][1].replace('$1', own[2])
  for (const [pattern, raw] of SITES) {
    const m = text.match(pattern)
    if (m) return raw.replace('$1', m[1])
  }
  return null
}

export function decode(text) {
  text = text.trim()
  if (text.startsWith('<')) return { xml: text }
  if (text.startsWith('{')) return { file: text }
  try {
    const xml = inflateSync(Buffer.from(text.replace(/\s+/g, '').replaceAll('-', '+').replaceAll('_', '/'), 'base64')).toString('utf8')
    if (xml.includes('<PathOfBuilding')) return { xml }
  } catch {}
  throw new Error('import')
}
export const encode = xml => deflateSync(Buffer.from(xml), { level: 9 }).toString('base64').replaceAll('+', '-').replaceAll('/', '_')

// Anything pasted: a link, a PoB code, PoB's XML or a plan of the game.
export async function read(text) {
  if (/^\s*((https?:\/\/)?(www\.)?poe2?\.ninja\/|pob2?:[/\\]*poeninja)/i.test(text)) throw new Error('ninja')
  const url = siteUrl(text.trim())
  if (!url) return { ...decode(text), source: null }
  return { ...decode(await (await request(url)).text()), source: { type: 'link', url: text.trim() } }
}
export async function readFrom(path) {
  return { ...decode(await readFile(path, 'utf8')), source: { type: 'file', path }, name: basename(path, extname(path)) }
}

/* Saved builds: builds/<id>.xml and what the list shows in builds/index.json. */
const dir = inData('builds')
const indexPath = join(dir, 'index.json')
export const list = () => readJson(indexPath, [])
export const load = id => readFile(join(dir, `${id}.xml`), 'utf8')
let writing = Promise.resolve()
const change = work => (writing = writing.catch(() => {}).then(async () => { const all = await list(); const next = work(all) ?? all; await save(indexPath, JSON.stringify(next, null, 1)); return next }))

export async function store(entry, xml) {
  await save(join(dir, `${entry.id}.xml`), xml)
  return change(all => [{ ...all.find(b => b.id === entry.id), ...entry, updated: Date.now() }, ...all.filter(b => b.id !== entry.id)])
}
export const rename = (id, name) => change(all => all.map(b => b.id === id ? { ...b, name } : b))
export async function remove(id) {
  await rm(join(dir, `${id}.xml`), { force: true })
  return change(all => all.filter(b => b.id !== id))
}

/* Path of Building's own folder, to open what is saved there. */
function pobFolders() {
  const home = homedir()
  const { pobDir } = getSettings()
  return [pobDir,
    ...(process.platform === 'win32'
      ? [join(process.env.APPDATA ?? '', 'Path of Building Community (PoE2)/Builds'), join(home, 'Documents/Path of Building (PoE2)/Builds')]
      : [join(home, '.local/share/pobfrontend/Path of Building (PoE2)/Builds'), join(home, 'Documents/Path of Building (PoE2)/Builds')]),
  ].filter(d => d && existsSync(d))
}
export async function pobBuilds() {
  const found = []
  async function walk(folder, depth) {
    for (const e of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
      const path = join(folder, e.name)
      if (e.isDirectory() && depth < 3) await walk(path, depth + 1)
      else if (e.name.endsWith('.xml')) found.push({ path, name: basename(e.name, '.xml'), updated: (await stat(path)).mtimeMs })
    }
  }
  for (const folder of pobFolders()) await walk(folder, 0)
  return found.sort((a, b) => b.updated - a.updated)
}
