import { type ChildProcess, spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/** الخادم المنشور نفسه (`server.js`) في عمليّةٍ مستقلّة، على `dist` صغيرٍ مصنوع. */
const ROOT = resolve(__dirname, '../..')
const VIDEO = Buffer.alloc(
  3_000_000,
  Uint8Array.from({ length: 251 }, (_, i) => i),
)

let dir: string
let server: ChildProcess
let base: string

const freePort = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number }
      s.close(() => done(port))
    })
  })

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'f6een-server-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}')
  for (const f of readdirSync(ROOT))
    if (f === 'server.js' || f.endsWith('.mjs')) copyFileSync(join(ROOT, f), join(dir, f))
  writeFileSync(join(dir, 'dist/index.html'), '<p>home</p>')
  writeFileSync(join(dir, 'dist/privacy.html'), '<p>privacy</p>')
  writeFileSync(join(dir, 'dist/empty.txt'), '')
  writeFileSync(join(dir, 'dist/video.mp4'), VIDEO)
  writeFileSync(join(dir, 'secret.html'), 'secret')
  const port = await freePort()
  base = `http://127.0.0.1:${port}`
  server = spawn(process.execPath, ['server.js'], { cwd: dir, env: { ...process.env, PORT: String(port) } })
  await new Promise<void>((ready, fail) => {
    server.stdout!.once('data', () => ready())
    server.once('exit', (code) => fail(new Error(`server exit ${code}`)))
  })
}, 20_000)

afterAll(() => {
  server?.kill()
  rmSync(dir, { recursive: true, force: true })
})

const get = async (path: string, init?: RequestInit) => {
  const r = await fetch(base + path, init)
  return { r, body: Buffer.from(await r.arrayBuffer()) }
}

describe('خادم الملفّات', () => {
  it('الملفّ كاملاً بحجمه', async () => {
    const { r, body } = await get('/video.mp4')
    expect([r.status, r.headers.get('content-length')]).toEqual([200, '3000000'])
    expect(body.equals(VIDEO)).toBe(true)
  })

  it.each([
    ['bytes=0-0', 0, 1],
    ['bytes=100-299', 100, 300],
    ['bytes=2999990-', 2_999_990, 3_000_000],
    ['bytes=-5', 2_999_995, 3_000_000],
    ['bytes=2999999-9999999', 2_999_999, 3_000_000],
  ])('المدى %s', async (range, from, to) => {
    const { r, body } = await get('/video.mp4', { headers: { range } })
    expect(r.status).toBe(206)
    expect(r.headers.get('content-range')).toBe(`bytes ${from}-${to - 1}/3000000`)
    expect(r.headers.get('content-length')).toBe(String(to - from))
    expect(body.equals(VIDEO.subarray(from, to))).toBe(true)
  })

  it('مدىً خارج الملفّ 416، وHEAD بلا جسم، والفارغ 200', async () => {
    expect((await get('/video.mp4', { headers: { range: 'bytes=3000000-' } })).r.status).toBe(416)
    const head = await get('/video.mp4', { method: 'HEAD' })
    expect([head.r.headers.get('content-length'), head.body.length]).toEqual(['3000000', 0])
    const empty = await get('/empty.txt')
    expect([empty.r.status, empty.body.length]).toEqual([200, 0])
  })

  it('المسار النظيف وارتداد الصفحة و404 كما كانت', async () => {
    expect((await get('/privacy')).body.toString()).toContain('privacy')
    expect((await get('/any/page')).body.toString()).toContain('home')
    expect((await get('/missing.png')).r.status).toBe(404)
    expect((await get('/%2e%2e%2fsecret.html')).body.toString()).not.toContain('secret')
  })

  it('من قطع التحميل لا يُسقط الخادم', async () => {
    for (let i = 0; i < 10; i++) {
      const c = new AbortController()
      const r = await fetch(`${base}/video.mp4`, { signal: c.signal })
      await r.body!.getReader().read()
      c.abort()
    }
    expect((await get('/')).r.status).toBe(200)
  })
})
