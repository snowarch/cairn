import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'cairn-release-'))
process.env.CAIRN_HOME = join(dir, 'home')
const { isAfter, replace } = await import('../src/main/release.js')

test('a version is newer by its first part that differs', () => {
  assert.ok(isAfter('v0.2.0', '0.1.9'))
  assert.ok(isAfter('0.10.0', '0.9.0'))
  assert.ok(!isAfter('v0.1.0', '0.1.0'))
  assert.ok(!isAfter('0.1.9', '0.2.0'))
})

test('the new one takes the place of the old one only when it arrives whole', async t => {
  const fresh = Buffer.alloc(300000, 'new')
  const server = createServer((_, response) => response.end(fresh)).listen(0, '127.0.0.1')
  await new Promise(done => server.once('listening', done))
  t.after(() => server.close())
  const path = join(dir, 'Cairn.AppImage'), url = `http://127.0.0.1:${server.address().port}/`
  writeFileSync(path, 'old')
  await assert.rejects(replace(path, { url, size: fresh.length, digest: 'sha256:0' }), /damaged/)
  assert.equal(readFileSync(path, 'utf8'), 'old')
  const seen = []
  await replace(path, { url, size: fresh.length, digest: `sha256:${createHash('sha256').update(fresh).digest('hex')}` }, value => seen.push(value))
  assert.ok(readFileSync(path).equals(fresh))
  assert.equal(seen.at(-1), 100)
  if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o777, 0o755)
  assert.deepEqual(readdirSync(dir).filter(name => name.endsWith('.new')), [])
})
