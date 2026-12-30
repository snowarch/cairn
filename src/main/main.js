// The desktop window: serves the interface, the game's art from the local cache, and answers its calls.
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, protocol, session, shell } from 'electron'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join, normalize } from 'node:path'
import { copyFile, mkdir, rm } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { inData, readJson, save, sendWith, root } from './store.js'
import { art, treeAsset } from './data.js'
import { createApp } from './app.js'
import { READER, SITE } from './crowd.js'
import { newer, replace } from './release.js'

app.setName('Cairn')
app.setPath('userData', inData('window'))
protocol.registerSchemesAsPrivileged([{ scheme: 'cairn', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])

const uiDir = join(root, 'src/ui')
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self' cairn:; img-src 'self' cairn: https://web.poecdn.com"
let window

const core = createApp((event, payload) => window?.webContents.send('event', event, payload))

// `cairn --check` shows the item in the clipboard; anything else that looks like a build is opened.
function handleArguments(list) {
  const args = list.slice(app.isPackaged ? 1 : 2)
  if (args.includes('--check')) window.webContents.send('event', 'check', copied())
  const target = args.find(a => /^pob2?:/.test(a) || /\.(build|xml)$/.test(a))
  if (target) window.webContents.send('event', 'open', target)
}

// Under Wayland only the window in front may read the clipboard, and this is asked for from the game.
function copied() {
  if (process.env.WAYLAND_DISPLAY) try { return execFileSync('wl-paste', ['--no-newline'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 }) } catch {}
  return clipboard.readText()
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', (_, args) => {
    if (window.isMinimized()) window.restore()
    window.focus()
    handleArguments(args)
  })

  app.whenReady().then(async () => {
    asBrowser()
    protocol.handle('cairn', async request => {
      const { host, pathname } = new URL(request.url)
      const path = decodeURIComponent(pathname).slice(1)
      try {
        if (host === 'art' || host === 'tree') {
          if (path.includes('..')) return new Response(null, { status: 400 })
          const body = await (host === 'art' ? art(path) : treeAsset(path))
          return new Response(body, { headers: { 'Content-Type': path.endsWith('.json') ? 'application/json' : 'image/webp', 'Cache-Control': 'max-age=31536000', 'Access-Control-Allow-Origin': 'cairn://app' } })
        }
        const file = normalize(join(uiDir, path || 'index.html'))
        if (!file.startsWith(uiDir)) return new Response(null, { status: 400 })
        const response = await net.fetch(pathToFileURL(file).toString())
        const headers = new Headers(response.headers)
        headers.set('Content-Security-Policy', CSP)
        return new Response(response.body, { status: response.status, headers })
      } catch { return new Response(null, { status: 404 }) }
    })

    ipcMain.handle('call', async (event, id, method, params) => {
      if (!event.senderFrame?.url.startsWith('cairn://app/')) return
      try {
        if (local[method]) return { result: await local[method](params ?? {}, value => event.sender.send('progress', id, value)) }
        if (!Object.hasOwn(core.api, method)) throw new Error(`method ${method}`)
        return { result: await core.api[method](params ?? {}, value => event.sender.send('progress', id, value)) }
      } catch (error) {
        console.error(method, error)
        return { error: error.message, until: error.until }
      }
    })

    const bounds = await readJson(inData('window.json'), { width: 1480, height: 920 })
    Menu.setApplicationMenu(null)
    window = new BrowserWindow({
      ...bounds, minWidth: 1080, minHeight: 680, title: 'Cairn', backgroundColor: '#0b0a09', show: false, autoHideMenuBar: true, icon: png(512),
      webPreferences: { preload: join(root, 'src/main/preload.cjs'), sandbox: true },
    })
    window.once('ready-to-show', () => window.show())
    window.on('close', () => { if (!window.isMaximized()) save(inData('window.json'), JSON.stringify(window.getBounds())) })
    window.webContents.setWindowOpenHandler(({ url }) => { open(url); return { action: 'deny' } })
    window.webContents.on('will-navigate', (event, url) => { if (!url.startsWith('cairn://app/')) event.preventDefault() })
    ipcMain.once('ready', () => handleArguments(process.argv))
    if (process.env.CAIRN_DEBUG) window.webContents.openDevTools({ mode: 'detach' })
    await window.loadURL('cairn://app/index.html')
  })
  app.on('browser-window-created', (_, w) => w.on('closed', () => { if (w === window && ninja && !ninja.isDestroyed()) ninja.close() }))
  app.on('window-all-closed', () => app.quit())
  app.on('quit', () => core.stop())
}

// The trade site is behind Cloudflare, which counts whoever forgets its cookies as somebody new each time and is stricter
// with them. Asked through Chromium, under this program's own name, the cookies are kept. They come partitioned by page,
// and here there is no page.
function asBrowser() {
  const { defaultSession } = session
  const site = 'https://www.pathofexile.com/'
  defaultSession.webRequest.onHeadersReceived({ urls: [`${site}*`] }, ({ responseHeaders }, next) => {
    for (const name of Object.keys(responseHeaders)) if (name.toLowerCase() === 'set-cookie') responseHeaders[name] = responseHeaders[name].map(c => c.replace(/;\s*partitioned/i, ''))
    next({ responseHeaders })
  })
  sendWith((url, options) => {
    if (!url.startsWith(site)) return fetch(url, options)
    const { 'User-Agent': _, ...headers } = options.headers
    return net.fetch(url, { ...options, headers, credentials: 'include' })
  })
}

const png = size => join(root, `assets/icons/${size}x${size}.png`)
const open = url => { if (/^https:\/\//.test(url)) shell.openExternal(url) }
// The entry in the programs menu, for whoever runs it without a package that brings one. Only when asked, and it leaves
// nothing behind when taken off.
const share = join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'))
const entry = join(share, 'applications/cairn.desktop'), icon = join(share, 'icons/hicolor/512x512/apps/cairn.png')
const quoted = path => `"${path.replace(/[\\"`$]/g, '\\$&').replace(/%/g, '%%')}"`
async function menu({ add } = {}) {
  if (process.platform !== 'linux') return null
  // AppImageLauncher makes and keeps its own.
  try { if (readdirSync(join(share, 'applications')).some(name => /^appimagekit_.*-Cairn\.desktop$/.test(name))) return null } catch {}
  if (add === true) {
    await mkdir(join(icon, '..'), { recursive: true })
    await copyFile(png(512), icon)
    const command = process.env.APPIMAGE ? [process.env.APPIMAGE] : /\.asar$/.test(root) ? [process.execPath] : [process.execPath, root]
    await save(entry, ['[Desktop Entry]', 'Type=Application', 'Name=Cairn', 'Comment=Companion for Path of Exile 2', 'Comment[es]=Compañero para Path of Exile 2', `Exec=${command.map(quoted).join(' ')}`, 'Icon=cairn', 'StartupWMClass=cairn', 'Categories=Game;', 'Terminal=false', ''].join('\n'))
  } else if (add === false) await Promise.all([entry, icon].map(path => rm(path, { force: true })))
  return existsSync(entry)
}
// A window on poe.ninja, for the player to look at and filter. What it shows is read each time it changes.
let ninja
async function crowd({ skill, show = true }) {
  const url = await core.api.crowdPage({ skill })
  if (!ninja || ninja.isDestroyed()) {
    ninja = new BrowserWindow({ width: 1240, height: 860, title: 'poe.ninja', show, backgroundColor: '#0b0a09', autoHideMenuBar: true, icon: png(512), webPreferences: { sandbox: true, session: session.fromPartition('poe.ninja') } })
    const { webContents: page } = ninja
    page.session.setPermissionRequestHandler((_, __, answer) => answer(false))
    page.setWindowOpenHandler(({ url }) => { open(url); return { action: 'deny' } })
    page.on('will-navigate', (event, to) => { if (!to.startsWith(`${SITE}/`)) event.preventDefault() })
    let turn = 0
    const read = async () => {
      const mine = ++turn
      await new Promise(done => setTimeout(done, 700))
      if (mine !== turn || ninja.isDestroyed()) return
      const found = await page.executeJavaScript(READER).catch(() => null)
      if (mine === turn) window?.webContents.send('event', 'crowd', found)
    }
    page.on('did-finish-load', read)
    page.on('did-navigate-in-page', read)
  } else if (show) ninja.show()
  await ninja.loadURL(url).catch(error => { if (error.code !== 'ERR_ABORTED') throw new Error('network') })
}
const image = process.env.APPIMAGE
const local = {
  menu, crowd, newer,
  async renew(_, progress) {
    const latest = await newer()
    if (!image || !latest?.image) return open(latest?.page)
    await replace(image, latest.image, progress)
    return true
  },
  restart() { app.relaunch(image ? { execPath: image, args: [] } : undefined); app.quit() },
  openLink: ({ url }) => open(url),
  copy: ({ text }) => clipboard.writeText(text),
  paste: () => clipboard.readText(),
  async pick({ kind }) {
    const filters = { build: [{ name: 'Build', extensions: ['build', 'xml', 'txt'] }], log: [{ name: 'Client.txt', extensions: ['txt'] }] }[kind]
    const { filePaths } = await dialog.showOpenDialog(window, { properties: [kind === 'folder' ? 'openDirectory' : 'openFile'], filters })
    return filePaths[0] ?? null
  },
}
