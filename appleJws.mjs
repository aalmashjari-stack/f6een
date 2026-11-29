/**
 * التحقّق من معاملةٍ موقَّعة من آبل (StoreKit 2 — `jwsRepresentation`).
 *
 * شراءُ آبل داخل التطبيق يُرجع للتطبيق JWS موقَّعاً بسلسلة شهاداتٍ تنتهي عند
 * «Apple Root CA - G3». والقاعدةُ هي التي تضيف الرصيد (العميل لا يكتب رصيداً)،
 * لكنّ Postgres لا يتحقّق من توقيع ECDSA — فهذا الملفّ يفعل ذلك وحده، بلا
 * تبعيّة، ويُنادى من القاعدة (`iap_redeem`) عبر `server.js`.
 *
 * دالّةٌ صرفة: تأخذ JWS وتُرجع حمولته إن صحّ توقيعه، وإلّا ترمي. لا أسرار
 * فيها ولا كتابة — فلا حاجة إلى حمايتها: من يناديها لا يحصل إلّا على ما في
 * يده مُثبَتاً. والقرارُ (أيّ منتج، لأيّ حساب، مرّةً واحدة) في القاعدة.
 */
import { X509Certificate, verify } from 'node:crypto'

/** بصمةُ «Apple Root CA - G3» (SHA-256) — من سلسلة جذور macOS، صالحةٌ إلى 2039. */
export const APPLE_ROOT_G3_SHA256 =
  '63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79'

/* وسما آبل في الشهادتين (DER لمعرّف الكائن): الورقةُ شهادةُ توقيع «Mac App Store
   Receipt»، والوسطى «Apple Worldwide Developer Relations». بلاهما تُقبل أيُّ
   شهادةٍ أصدرتها آبل تحت الجذر نفسه لغرضٍ آخر. */
const LEAF_OID = Buffer.from('060a2a864886f76364060b01', 'hex') // 1.2.840.113635.100.6.11.1
const INTERMEDIATE_OID = Buffer.from('060a2a864886f76364060201', 'hex') // 1.2.840.113635.100.6.2.1

const b64url = (s) => Buffer.from(s, 'base64url')

function fail(reason) {
  throw new Error(`invalid_jws: ${reason}`)
}

/**
 * @param {string} jws
 * @param {{ rootFingerprint?: string }} [opts] — للاختبار وحده: جذرٌ آخر.
 * @returns {Record<string, unknown>} الحمولة بعد التحقّق.
 */
export function verifyAppleJws(jws, { rootFingerprint = APPLE_ROOT_G3_SHA256 } = {}) {
  /* 32 ألفاً: إشعارُ App Store Server أكبر من المعاملة (يحمل توقيعَي المعاملة والتجديد). */
  if (typeof jws !== 'string' || jws.length > 32_000) fail('shape')
  const parts = jws.split('.')
  if (parts.length !== 3) fail('shape')
  const [h, p, s] = parts

  let header, payload
  try {
    header = JSON.parse(b64url(h).toString('utf8'))
    payload = JSON.parse(b64url(p).toString('utf8'))
  } catch {
    fail('json')
  }
  if (header?.alg !== 'ES256') fail('alg')
  if (!Array.isArray(header.x5c) || header.x5c.length !== 3) fail('x5c')

  let leaf, mid, root
  try {
    ;[leaf, mid, root] = header.x5c.map((c) => new X509Certificate(Buffer.from(c, 'base64')))
  } catch {
    fail('cert')
  }

  /* الجذرُ مثبَّتٌ ببصمته لا بما يقوله عن نفسه. */
  if (root.fingerprint256 !== rootFingerprint) fail('root')
  if (!mid.checkIssued(root) || !mid.verify(root.publicKey)) fail('chain')
  if (!leaf.checkIssued(mid) || !leaf.verify(mid.publicKey)) fail('chain')
  if (!leaf.raw.includes(LEAF_OID)) fail('leaf_oid')
  if (!mid.raw.includes(INTERMEDIATE_OID)) fail('intermediate_oid')

  /* الصلاحيّة عند لحظة التوقيع (توصية آبل): المعاملةُ القديمة تبقى صحيحةً
     بعد انتهاء شهادة الورقة، فهي وُقّعت وهي سارية. */
  const at = typeof payload.signedDate === 'number' ? payload.signedDate : Date.now()
  for (const c of [leaf, mid, root]) {
    if (at < Date.parse(c.validFrom) || at > Date.parse(c.validTo)) fail('expired')
  }

  const ok = verify(
    'sha256',
    Buffer.from(`${h}.${p}`),
    { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' },
    b64url(s),
  )
  if (!ok) fail('signature')
  return payload
}
