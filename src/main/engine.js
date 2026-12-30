// Path of Building: keeps a private copy of its Lua files up to date and runs it without a window.
import { spawn, execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { inData, root, request, save, pool } from './store.js'

const REPO = 'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/master/'
const pobDir = inData('pob')
const manifestPath = join(pobDir, 'manifest.xml')

const versionOf = manifest => manifest.match(/<Version number="([^"]+)"/)?.[1]
function filesOf(manifest) {
  const list = []
  for (const [, attributes] of manifest.matchAll(/<File ([^>]+?)\/>/g)) {
    const { name, part, sha1 } = Object.fromEntries([...attributes.matchAll(/(\w+)="([^"]*)"/g)].map(m => [m[1], m[2].replaceAll('{space}', ' ')]))
    if (!name.endsWith('.lua')) continue
    if (part === 'program' || part === 'tree') list.push({ name, sha1, url: `${REPO}src/${name}` })
    else if (part === 'runtime' && name.startsWith('lua/')) list.push({ name, sha1, url: `${REPO}runtime/${name}` })
  }
  return list
}

export async function installedVersion() {
  return versionOf(await readFile(manifestPath, 'utf8').catch(() => ''))
}

// Downloads only the files that changed. Returns true when there is a new version in place.
export async function update(onProgress = () => {}) {
  const manifest = await (await request(`${REPO}manifest.xml`)).text()
  const old = await readFile(manifestPath, 'utf8').catch(() => '')
  if (old && versionOf(old) === versionOf(manifest)) return false
  const have = new Map(filesOf(old).map(f => [f.name, f.sha1]))
  const missing = filesOf(manifest).filter(f => have.get(f.name) !== f.sha1 || !existsSync(join(pobDir, f.name)))
  let done = 0
  onProgress(0, missing.length)
  await pool(missing, 24, async f => {
    for (let attempt = 1; ; attempt++) {
      try {
        const body = Buffer.from(await (await request(encodeURI(f.url))).arrayBuffer())
        if (createHash('sha1').update(body).digest('hex') !== f.sha1 && attempt < 3) throw new Error(`checksum ${f.name}`)
        await save(join(pobDir, f.name), body)
        break
      } catch (error) { if (attempt === 3) throw error }
    }
    onProgress(++done, missing.length)
  })
  // PoB takes itself for a development copy unless its manifest names a branch.
  await save(manifestPath, manifest.replace(/<Version number="([^"]+)"[^>]*\/>/, '<Version number="$1" branch="master" platform="linux" />'))
  return true
}

function luajit() {
  const name = process.platform === 'win32' ? 'luajit.exe' : 'luajit'
  const bundled = process.resourcesPath && join(process.resourcesPath, 'luajit', name)
  for (const path of [process.env.CAIRN_LUAJIT, bundled, join(root, 'vendor/luajit', name), name]) {
    if (!path || (path !== name && !existsSync(path))) continue
    // PoB's code needs the operators that LuaJIT added in 2025.
    try { execFileSync(path, ['-e', 'local a; local b = a?.b'], { stdio: 'ignore' }); return path } catch {}
  }
  throw new Error('luajit')
}

export class Engine {
  #process; #waiting = new Map(); #id = 0; #ready
  constructor(name) { this.name = name }

  start() {
    this.#ready ??= (async () => {
      const userDir = inData('engine', this.name)
      await mkdir(userDir, { recursive: true })
      const child = spawn(luajit(), [join(root, 'engine/host.lua').replace('app.asar', 'app.asar.unpacked'), join(root, 'engine').replace('app.asar', 'app.asar.unpacked'), userDir],
        { cwd: process.env.CAIRN_POB || pobDir, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
      this.#process = child
      let log = ''
      child.stderr.on('data', d => { log = (log + d).slice(-4000) })
      const version = await new Promise((resolve, reject) => {
        child.once('error', reject)
        child.once('exit', code => {
          reject(new Error(`engine ${code}: ${log}`))
          for (const w of this.#waiting.values()) w.reject(new Error(`engine stopped: ${log}`))
          this.#waiting.clear()
          this.#ready = null
        })
        createInterface({ input: child.stdout }).on('line', line => {
          const message = JSON.parse(line)
          if (message.ready) return resolve(message.version)
          const waiting = this.#waiting.get(message.id)
          if (!waiting) return
          if ('partial' in message) return waiting.onPartial?.(message.partial)
          this.#waiting.delete(message.id)
          if ('error' in message) waiting.reject(new Error(message.error))
          else waiting.resolve(message.result)
        })
      })
      return version
    })()
    this.#ready.catch(() => { this.#ready = null })
    return this.#ready
  }

  async call(method, params = {}, onPartial) {
    await this.start()
    const id = ++this.#id
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject, onPartial })
      this.#process.stdin.write(`${JSON.stringify({ id, method, params })}\n`)
    })
  }

  stop() { this.#process?.kill(); this.#ready = null }
}
