import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
// @ts-expect-error — وحدة JS بلا أنواع، يستوردها server.js
import { PLAY_PUBLIC_KEY, verifyPlayPurchase } from '../../googlePlay.mjs'

/**
 * محقّق شراء Google Play بمفتاحٍ نملكه: Google توقّع `originalJson` بـSHA1withRSA
 * بمفتاح التطبيق، ونحن نحمل علنيَّه. فما وقّعه غيرُ هذا المفتاح، أو عُدِّل بعد
 * التوقيع، يُرفض.
 */
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey

const purchase = JSON.stringify({
  orderId: 'GPA.1234-5678-9012-34567',
  packageName: 'com.f6een.app',
  productId: 'com.f6een.app.games5',
  purchaseTime: 1765180800000,
  purchaseState: 0,
  purchaseToken: 'token-abc',
  obfuscatedAccountId: '00000000-0000-4000-8000-000000000001',
  quantity: 1,
  acknowledged: false,
})
const sigOf = (data: string, key = privateKey) => sign('RSA-SHA1', Buffer.from(data), key).toString('base64')

describe('تحقّق شراء Google Play', () => {
  it('يقبل ما وقّعه مفتاح التطبيق ويُرجع حمولته', () => {
    const p = verifyPlayPurchase(purchase, sigOf(purchase), pub)
    expect(p.productId).toBe('com.f6een.app.games5')
    expect(p.obfuscatedAccountId).toBe('00000000-0000-4000-8000-000000000001')
  })

  it('يرفض حمولةً عُدّلت بعد التوقيع', () => {
    const forged = purchase.replace('games5', 'games10')
    expect(() => verifyPlayPurchase(forged, sigOf(purchase), pub)).toThrow('bad_signature')
  })

  it('يرفض توقيع مفتاحٍ آخر', () => {
    expect(() => verifyPlayPurchase(purchase, sigOf(purchase, stranger), pub)).toThrow('bad_signature')
  })

  it('يرفض الناقص', () => {
    expect(() => verifyPlayPurchase('', 'x', pub)).toThrow('missing')
    expect(() => verifyPlayPurchase(purchase, undefined, pub)).toThrow('missing')
  })

  it('بلا مفتاح Play لا يُثبت شيئاً', () => {
    expect(() => verifyPlayPurchase(purchase, sigOf(purchase), '')).toThrow('not_configured')
    if (!PLAY_PUBLIC_KEY)
      expect(() => verifyPlayPurchase(purchase, sigOf(purchase))).toThrow('not_configured')
  })
})
