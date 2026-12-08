import { createPublicKey, verify } from 'node:crypto'

/**
 * تحقّقُ توقيع شراء Google Play — نظيرُ `appleJws.mjs`.
 *
 * مكتبة Play Billing تسلّم كلّ شراءٍ نصّاً (`originalJson`) وتوقيعَه
 * (SHA1withRSA) بمفتاح التطبيق في Google Play. والمفتاح العلنيّ من Play Console
 * (Monetize ← Monetization setup ← Licensing): علنيٌّ لا سرّ، فمكانه هنا في
 * الشيفرة. لا يُرجع المحقّق إلّا ما وقّعته Google فعلاً، ولا يقرّر شيئاً —
 * الحساب والسلعة والحالة تفحصها القاعدة (`play_redeem`).
 *
 * فارغٌ حتى يُنشأ التطبيق في Play Console ويُنسخ المفتاح منه؛ وما دام فارغاً
 * يردّ المحقّق `not_configured` فلا يُضاف رصيدٌ لأيّ شراء.
 */
export const PLAY_PUBLIC_KEY = ''

/**
 * @param {unknown} data   originalJson كما هو
 * @param {unknown} sig    التوقيع بـbase64
 * @param {string} [key]   المفتاح العلنيّ بـbase64 (DER) — للاختبار
 * @returns {Record<string, unknown>} حمولة الشراء
 */
export function verifyPlayPurchase(data, sig, key = PLAY_PUBLIC_KEY) {
  if (!key) throw new Error('not_configured')
  if (typeof data !== 'string' || typeof sig !== 'string' || !data || !sig) throw new Error('missing')
  if (data.length > 8000 || sig.length > 2000) throw new Error('too_large')
  const pub = createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' })
  const ok = verify('RSA-SHA1', Buffer.from(data, 'utf8'), pub, Buffer.from(sig, 'base64'))
  if (!ok) throw new Error('bad_signature')
  let payload
  try {
    payload = JSON.parse(data)
  } catch {
    throw new Error('json')
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('json')
  return payload
}
