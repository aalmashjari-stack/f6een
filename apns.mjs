/**
 * إرسال الإشعارات إلى أجهزة آبل (APNs) — بلا تبعيّة: HTTP/2 وES256 كلاهما في Node.
 *
 * الموثوقيّة بمفتاح «.p8» من حساب المطوّر (Keys ← Apple Push Notifications service)،
 * يوقّع به الخادم JWT قصيراً (`apnsJwt`) يُعاد استعماله ساعةً على الأكثر كما تطلب آبل
 * (لا أكثر من ساعة، ولا أقلّ من عشرين دقيقة بين التجديدات).
 *
 * والبيئتان: رمزُ جهازٍ من تطبيقٍ موقَّع للتطوير (بناؤنا على جوال علي) لا يُقبل إلّا
 * في `api.sandbox.push.apple.com`، ورمزُ TestFlight والمتجر في `api.push.apple.com`.
 * لا يعرف العميل أيّهما هو، فالمرسِل يجرّب الإنتاج أوّلاً ثمّ التطوير إن ردّت آبل
 * `BadDeviceToken` — الرمزُ مرفوضٌ فعلاً حين يرفضه الاثنان.
 */
import { createPrivateKey, sign } from 'node:crypto'
import { connect } from 'node:http2'

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')

/** JWT مزوّد الإشعارات: ES256، `iss` الفريق و`kid` رقم المفتاح. */
export function apnsJwt({ teamId, keyId, privateKey, now = Date.now() }) {
  const head = b64url({ alg: 'ES256', kid: keyId })
  const body = b64url({ iss: teamId, iat: Math.floor(now / 1000) })
  const sig = sign('sha256', Buffer.from(`${head}.${body}`), {
    key: createPrivateKey(privateKey),
    dsaEncoding: 'ieee-p1363',
  })
  return `${head}.${body}.${sig.toString('base64url')}`
}

/** حمولة الإعلان: عنوانٌ ونصّ وصوتُ النظام. */
export function alertPayload(title, body) {
  return JSON.stringify({ aps: { alert: { title, body }, sound: 'default' } })
}

export const APNS_HOSTS = {
  production: 'https://api.push.apple.com',
  sandbox: 'https://api.sandbox.push.apple.com',
}

/**
 * يرسل الحمولة نفسها إلى رموزٍ كثيرة على اتّصالٍ واحد لكلّ بيئة.
 * @returns {Promise<{ delivered: string[], dead: string[], failed: { token: string, reason: string }[] }>}
 *   `dead`: رموزٌ لم تعد صالحة (410 أو رفضتها البيئتان) — تُحذف من القاعدة.
 */
export async function sendToAll({ tokens, payload, topic, jwt, connectImpl = connect, concurrency = 20 }) {
  const sessions = {}
  const session = (env) => {
    if (!sessions[env] || sessions[env].closed || sessions[env].destroyed) {
      sessions[env] = connectImpl(APNS_HOSTS[env])
      sessions[env].on('error', () => {})
    }
    return sessions[env]
  }
  const post = (env, token) =>
    new Promise((resolve) => {
      let req
      try {
        req = session(env).request({
          ':method': 'POST',
          ':path': `/3/device/${token}`,
          authorization: `bearer ${jwt}`,
          'apns-topic': topic,
          'apns-push-type': 'alert',
          'apns-priority': '10',
          'content-type': 'application/json',
        })
      } catch (e) {
        resolve({ status: 0, reason: e instanceof Error ? e.message : 'connect' })
        return
      }
      let status = 0
      let data = ''
      req.setTimeout(15_000, () => req.close())
      req.on('response', (h) => (status = Number(h[':status'])))
      req.on('data', (c) => (data += c))
      req.on('end', () => {
        let reason = ''
        try {
          reason = data ? String(JSON.parse(data).reason ?? '') : ''
        } catch {
          /* ليس JSON */
        }
        resolve({ status, reason })
      })
      req.on('error', (e) => resolve({ status: 0, reason: e instanceof Error ? e.message : 'error' }))
      req.end(payload)
    })

  const delivered = []
  const dead = []
  const failed = []
  const one = async (token) => {
    let r = await post('production', token)
    if (r.status === 400 && r.reason === 'BadDeviceToken') r = await post('sandbox', token)
    if (r.status === 200) delivered.push(token)
    else if (r.status === 410 || (r.status === 400 && r.reason === 'BadDeviceToken')) dead.push(token)
    else failed.push({ token, reason: `${r.status} ${r.reason}`.trim() })
  }
  const queue = [...tokens]
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (queue.length) await one(queue.shift())
    }),
  )
  for (const s of Object.values(sessions)) s.close()
  return { delivered, dead, failed }
}
