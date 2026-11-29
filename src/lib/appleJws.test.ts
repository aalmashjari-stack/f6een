import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPrivateKey, sign, X509Certificate } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error — وحدة JS بلا أنواع، يستوردها server.js
import { APPLE_ROOT_G3_SHA256, verifyAppleJws } from '../../appleJws.mjs'

/**
 * سلسلةٌ مزيّفة بشكل سلسلة آبل (جذر ← وسطى بوسم WWDR ← ورقة بوسم التوقيع)،
 * تُصنع بـopenssl عند الاختبار. فنختبر المحقّق نفسه بجذرٍ نملكه، ونتأكّد أنّ
 * الجذر الحقّ (G3) يرفضها.
 */
let dir: string
let chain: string[]
let leafKey: string
let rootFp: string
let strangerChain: string[]

function ossl(...args: string[]) {
  execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' })
}

function makeChain(prefix: string, leafOid: boolean) {
  const ext = join(dir, `${prefix}.ext`)
  writeFileSync(
    ext,
    [
      '[mid]',
      'basicConstraints=critical,CA:true',
      '1.2.840.113635.100.6.2.1=ASN1:NULL',
      '[leaf]',
      'basicConstraints=critical,CA:false',
      ...(leafOid ? ['1.2.840.113635.100.6.11.1=ASN1:NULL'] : []),
    ].join('\n'),
  )
  for (const n of ['root', 'mid', 'leaf']) {
    ossl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${prefix}-${n}.key`)
  }
  ossl(
    'req',
    '-x509',
    '-new',
    '-key',
    `${prefix}-root.key`,
    '-subj',
    '/CN=root',
    '-days',
    '30',
    '-out',
    `${prefix}-root.pem`,
  )
  for (const [n, issuer, section] of [
    ['mid', 'root', 'mid'],
    ['leaf', 'mid', 'leaf'],
  ]) {
    ossl('req', '-new', '-key', `${prefix}-${n}.key`, '-subj', `/CN=${n}`, '-out', `${prefix}-${n}.csr`)
    ossl(
      'x509',
      '-req',
      '-in',
      `${prefix}-${n}.csr`,
      '-CA',
      `${prefix}-${issuer}.pem`,
      '-CAkey',
      `${prefix}-${issuer}.key`,
      '-CAcreateserial',
      '-days',
      '30',
      '-extfile',
      ext,
      '-extensions',
      section,
      '-out',
      `${prefix}-${n}.pem`,
    )
  }
  const der = (n: string) =>
    new X509Certificate(readFileSync(join(dir, `${prefix}-${n}.pem`))).raw.toString('base64')
  return [der('leaf'), der('mid'), der('root')]
}

function makeJws(payload: object, opts: { x5c?: string[]; key?: string; alg?: string } = {}) {
  const h = Buffer.from(JSON.stringify({ alg: opts.alg ?? 'ES256', x5c: opts.x5c ?? chain })).toString(
    'base64url',
  )
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = sign('sha256', Buffer.from(`${h}.${p}`), {
    key: createPrivateKey(opts.key ?? leafKey),
    dsaEncoding: 'ieee-p1363',
  })
  return `${h}.${p}.${sig.toString('base64url')}`
}

const PAYLOAD = {
  transactionId: '2000000123',
  productId: 'com.f6een.app.games5',
  bundleId: 'com.f6een.app',
  type: 'Consumable',
  /* تُضبط في beforeAll بعد صنع الشهادات لا هنا: openssl يكتب `notBefore`
     بدقّة الثانية، فإن حُمّل الملفّ في ثانيةٍ وصُنعت الشهادات في التالية
     صار التوقيعُ «قبل» الشهادة فرُفض بـexpired — ثلاثُ إخفاقاتٍ في نحو
     ثلث التشغيلات (٢٩ نوفمبر ٢٠٢٦). */
  signedDate: 0,
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'f6een-jws-'))
  chain = makeChain('a', true)
  strangerChain = makeChain('b', false)
  leafKey = readFileSync(join(dir, 'a-leaf.key'), 'utf8')
  rootFp = new X509Certificate(Buffer.from(chain[2], 'base64')).fingerprint256
  PAYLOAD.signedDate = Date.now()
})

describe('verifyAppleJws', () => {
  it('يقبل معاملةً موقَّعةً بسلسلةٍ تنتهي عند الجذر المثبَّت', () => {
    expect(verifyAppleJws(makeJws(PAYLOAD), { rootFingerprint: rootFp })).toEqual(PAYLOAD)
  })

  it('يرفض السلسلة نفسها أمام جذر آبل الحقّ', () => {
    expect(() => verifyAppleJws(makeJws(PAYLOAD))).toThrow(/root/)
    expect(APPLE_ROOT_G3_SHA256).toMatch(/^63:34:3A/)
  })

  it('يرفض حمولةً عُدّلت بعد التوقيع', () => {
    const [h, , s] = makeJws(PAYLOAD).split('.')
    const forged = Buffer.from(JSON.stringify({ ...PAYLOAD, productId: 'com.f6een.app.games10' })).toString(
      'base64url',
    )
    expect(() => verifyAppleJws(`${h}.${forged}.${s}`, { rootFingerprint: rootFp })).toThrow(/signature/)
  })

  it('يرفض توقيعاً بمفتاحٍ غير مفتاح الورقة', () => {
    const other = readFileSync(join(dir, 'a-mid.key'), 'utf8')
    expect(() => verifyAppleJws(makeJws(PAYLOAD, { key: other }), { rootFingerprint: rootFp })).toThrow(
      /signature/,
    )
  })

  it('يرفض ورقةً بلا وسم توقيع آبل', () => {
    const fp = new X509Certificate(Buffer.from(strangerChain[2], 'base64')).fingerprint256
    const key = readFileSync(join(dir, 'b-leaf.key'), 'utf8')
    expect(() =>
      verifyAppleJws(makeJws(PAYLOAD, { x5c: strangerChain, key }), { rootFingerprint: fp }),
    ).toThrow(/leaf_oid/)
  })

  it('يرفض سلسلةً مخلوطة: ورقةٌ من سلسلةٍ ووسطى من أخرى', () => {
    const mixed = [strangerChain[0], chain[1], chain[2]]
    const key = readFileSync(join(dir, 'b-leaf.key'), 'utf8')
    expect(() => verifyAppleJws(makeJws(PAYLOAD, { x5c: mixed, key }), { rootFingerprint: rootFp })).toThrow(
      /chain/,
    )
  })

  it('يرفض خوارزميّةً غير ES256 وشكلاً ناقصاً', () => {
    expect(() => verifyAppleJws(makeJws(PAYLOAD, { alg: 'none' }), { rootFingerprint: rootFp })).toThrow(
      /alg/,
    )
    expect(() => verifyAppleJws('a.b', { rootFingerprint: rootFp })).toThrow(/shape/)
    expect(() => verifyAppleJws(42, { rootFingerprint: rootFp })).toThrow(/shape/)
  })

  it('يرفض معاملةً وُقّعت خارج صلاحيّة الشهادات', () => {
    const old = { ...PAYLOAD, signedDate: Date.parse('2001-01-01') }
    expect(() => verifyAppleJws(makeJws(old), { rootFingerprint: rootFp })).toThrow(/expired/)
  })
})
