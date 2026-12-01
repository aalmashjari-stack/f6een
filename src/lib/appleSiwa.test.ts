import { generateKeyPairSync, verify } from 'node:crypto'
import { describe, expect, it } from 'vitest'
// @ts-expect-error — وحدة JS بلا أنواع، يستوردها server.js
import { appleClientSecret, pemFromEnv, revokeWithCode } from '../../appleSiwa.mjs'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const part = (jwt: string, i: number) => JSON.parse(Buffer.from(jwt.split('.')[i], 'base64url').toString())

describe('appleClientSecret', () => {
  const now = Date.UTC(2026, 11, 1)
  const jwt = appleClientSecret({
    teamId: 'TEAM',
    keyId: 'KEY',
    clientId: 'com.f6een.app',
    privateKey: pem,
    now,
  })

  it('رأسٌ وحمولة بما تطلبه آبل', () => {
    expect(part(jwt, 0)).toEqual({ alg: 'ES256', kid: 'KEY', typ: 'JWT' })
    const p = part(jwt, 1)
    expect(p).toMatchObject({ iss: 'TEAM', sub: 'com.f6een.app', aud: 'https://appleid.apple.com' })
    expect(p.exp - p.iat).toBe(600)
    expect(p.iat).toBe(now / 1000)
  })

  it('توقيع ES256 بصيغة JWS (‏r||s بطول 64) يتحقّق بالمفتاح العلنيّ', () => {
    const [h, b, s] = jwt.split('.')
    const sig = Buffer.from(s, 'base64url')
    expect(sig.length).toBe(64)
    expect(
      verify('sha256', Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, sig),
    ).toBe(true)
  })

  it('المفتاح يُقرأ أيّاً كان شكل لصقه', () => {
    const variants = [
      pem, // الملفّ كما هو
      pem.replace(/\n/g, '\\n'), // سطر واحد بـ\n حرفيّة
      pem.replace(/\n/g, ' '), // الأسطر صارت مسافات
      `"${pem.trim()}"`, // بين علامتَي تنصيص
      pem.replace(/\n/g, '\r\n'), // نهايات ويندوز
    ]
    for (const v of variants) {
      const out = pemFromEnv(v)
      expect(out).toBe(pem)
      expect(() =>
        appleClientSecret({ teamId: 'T', keyId: 'K', clientId: 'c', privateKey: out }),
      ).not.toThrow()
    }
    expect(pemFromEnv(undefined)).toBeNull()
  })
})

describe('revokeWithCode', () => {
  const calls: { url: string; body: URLSearchParams }[] = []
  const fake = (responses: Response[]) =>
    (async (url: string, init: RequestInit) => {
      calls.push({ url, body: new URLSearchParams(String(init.body)) })
      return responses.shift()!
    }) as unknown as typeof fetch

  it('يبادل الرمز ثمّ يُلغي refresh_token', async () => {
    calls.length = 0
    const ok = await revokeWithCode({
      code: 'c1',
      clientId: 'com.f6een.app',
      clientSecret: 'sec',
      fetchImpl: fake([
        new Response(JSON.stringify({ refresh_token: 'r1', access_token: 'a1' })),
        new Response(''),
      ]),
    })
    expect(ok).toBe(true)
    expect(calls[0].url).toBe('https://appleid.apple.com/auth/token')
    expect(Object.fromEntries(calls[0].body)).toEqual({
      client_id: 'com.f6een.app',
      client_secret: 'sec',
      code: 'c1',
      grant_type: 'authorization_code',
    })
    expect(calls[1].url).toBe('https://appleid.apple.com/auth/revoke')
    expect(calls[1].body.get('token')).toBe('r1')
    expect(calls[1].body.get('token_type_hint')).toBe('refresh_token')
  })

  it('رمزٌ مرفوض عند آبل يرمي ولا يُلغي شيئاً', async () => {
    calls.length = 0
    await expect(
      revokeWithCode({
        code: 'bad',
        clientId: 'x',
        clientSecret: 's',
        fetchImpl: fake([new Response('{"error":"invalid_grant"}', { status: 400 })]),
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/apple_token_400/),
      appleError: 'invalid_grant',
    })
    expect(calls).toHaveLength(1)
  })
})
