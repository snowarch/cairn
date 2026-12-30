// A newer Cairn, from its releases. The AppImage puts the new one in its own place; the rest open the download page.
import { createHash } from 'node:crypto'
import { chmod, open, rename, rm } from 'node:fs/promises'
import { cached, request, version } from './store.js'

const LATEST = 'https://api.github.com/repos/snowarch/cairn/releases/latest'
const parts = tag => tag.replace(/^v/, '').split('.').map(Number)
export function isAfter(a, b) {
  const [x, y] = [parts(a), parts(b)]
  const i = x.findIndex((part, i) => part !== y[i])
  return i >= 0 && x[i] > y[i]
}

export async function newer({ now } = {}) {
  const keep = r => ({ version: r.tag_name.replace(/^v/, ''), page: r.html_url, image: r.assets.filter(a => a.name === 'Cairn.AppImage').map(a => ({ url: a.browser_download_url, size: a.size, digest: a.digest }))[0] })
  const latest = await cached(LATEST, { ttl: now ? 0 : 86400, keep }).catch(error => { if (error.status !== 404) throw error })
  return latest && isAfter(latest.version, version) ? latest : null
}

export async function replace(path, { url, size, digest }, progress = () => {}) {
  const fresh = `${path}.new`, hash = createHash('sha256')
  try {
    const { body } = await request(url, { timeout: 900000 })
    const file = await open(fresh, 'w')
    let done = 0
    try { for await (const chunk of body) { hash.update(chunk); await file.write(chunk); progress(Math.floor((done += chunk.length) / size * 100)) } } finally { await file.close() }
    if (digest !== `sha256:${hash.digest('hex')}`) throw new Error('damaged')
    await chmod(fresh, 0o755)
    await rename(fresh, path)
  } catch (error) { await rm(fresh, { force: true }); throw error }
}
