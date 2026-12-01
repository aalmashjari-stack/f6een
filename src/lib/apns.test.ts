import { EventEmitter } from 'node:events'
import { generateKeyPairSync, verify } from 'node:crypto'
import { describe, expect, it } from 'vitest'
// @ts-expect-error — وحدة JS بلا أنواع، يستوردها server.js
import { alertPayload, apnsJwt, sendToAll } from '../../apns.mjs'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()

describe('apnsJwt', () => {
  it('ES256 برأسٍ فيه kid وحمولةٍ فيها iss وiat، ويتحقّق بالمفتاح العلنيّ', () => {
    const jwt = apnsJwt({ teamId: 'TEAM', keyId: 'KEY', privateKey: pem, now: 1_700_000_000_000 })
    const [h, b, s] = jwt.split('.')
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'ES256', kid: 'KEY' })
    expect(JSON.parse(Buffer.from(b, 'base64url').toString())).toEqual({ iss: 'TEAM', iat: 1_700_000_000 })
    const sig = Buffer.from(s, 'base64url')
    expect(
      verify('sha256', Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, sig),
    ).toBe(true)
  })
})

describe('alertPayload', () => {
  it('عنوانٌ ونصٌّ وصوت', () => {
    expect(JSON.parse(alertPayload('أ', 'ب'))).toEqual({
      aps: { alert: { title: 'أ', body: 'ب' }, sound: 'default' },
    })
  })
})

/** جلسةُ HTTP/2 مزيّفة: الردّ لكلّ (بيئة، رمز) من جدول. */
function fakeConnect(table: Record<string, [number, string?]>, seen: string[]) {
  return (host: string) => {
    const env = host.includes('sandbox') ? 'sandbox' : 'production'
    const s = new EventEmitter() as EventEmitter & {
      closed: boolean
      destroyed: boolean
      close: () => void
      request: (h: Record<string, string>) => EventEmitter
    }
    s.closed = false
    s.destroyed = false
    s.close = () => (s.closed = true)
    s.request = (h) => {
      const token = h[':path'].split('/').pop()!
      seen.push(`${env}:${token}:${h['apns-topic']}:${h.authorization}`)
      const req = new EventEmitter() as EventEmitter & {
        setTimeout: () => void
        close: () => void
        end: () => void
      }
      req.setTimeout = () => {}
      req.close = () => {}
      req.end = () => {
        const [status, reason] = table[`${env}:${token}`] ?? [500, 'InternalServerError']
        queueMicrotask(() => {
          req.emit('response', { ':status': status })
          if (reason) req.emit('data', JSON.stringify({ reason }))
          req.emit('end')
        })
      }
      return req
    }
    return s
  }
}

describe('sendToAll', () => {
  it('الإنتاج أوّلاً، والتطوير عند BadDeviceToken، و410 ورفضُ البيئتين رموزٌ ميّتة', async () => {
    const seen: string[] = []
    const r = await sendToAll({
      tokens: ['prod', 'dev', 'gone', 'bad', 'busy'],
      payload: alertPayload('t', 'b'),
      topic: 'com.f6een.app',
      jwt: 'J',
      connectImpl: fakeConnect(
        {
          'production:prod': [200],
          'production:dev': [400, 'BadDeviceToken'],
          'sandbox:dev': [200],
          'production:gone': [410, 'Unregistered'],
          'production:bad': [400, 'BadDeviceToken'],
          'sandbox:bad': [400, 'BadDeviceToken'],
          'production:busy': [429, 'TooManyRequests'],
        },
        seen,
      ),
    })
    expect(r.delivered.sort()).toEqual(['dev', 'prod'])
    expect(r.dead.sort()).toEqual(['bad', 'gone'])
    expect(r.failed).toEqual([{ token: 'busy', reason: '429 TooManyRequests' }])
    expect(seen).toContain('production:prod:com.f6een.app:bearer J')
    expect(seen).toContain('sandbox:dev:com.f6een.app:bearer J')
    expect(seen.filter((x) => x.startsWith('sandbox:gone'))).toHaveLength(0)
  })
})
