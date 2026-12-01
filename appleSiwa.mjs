/**
 * «تسجيل الدخول عبر آبل» — إلغاءُ ربط الحساب عند حذفه.
 *
 * شرطُ آبل (Guideline 5.1.1(v)): من يحذف حسابه وقد دخل عبر آبل يُلغى رمزُه عند
 * آبل نفسها، لا يُمحى من قاعدتنا فقط. وذلك بواجهة آبل REST، وهي تطلب
 * `client_secret` — JWT موقَّعاً (ES256) بمفتاح «Sign in with Apple» من حساب
 * المطوّر. المفتاح على الخادم وحده (متغيّرات Railway)، لا في التطبيق.
 *
 * لا نخزّن رموز آبل في أيّ مكان: عند الحذف يطلب التطبيق من آبل رمزَ تفويضٍ
 * جديداً (تأكيدٌ بـFace ID)، ويرسله إلى هنا، فيُبادَل ويُلغى فوراً. رمزُ
 * التفويض صالحٌ مرّةً واحدة ولخمس دقائق ولتطبيقنا وحده، فلا ضرر في نقطةٍ
 * علنيّة تقبله: أقصى ما يفعله حاملُه إلغاءُ ربطٍ هو صاحبه.
 */
import { createPrivateKey, sign } from 'node:crypto'

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')

/**
 * `client_secret` لواجهة آبل: JWT بـES256، صالحٌ عشر دقائق (الحدّ ستّة أشهر).
 * @param {{ teamId: string, keyId: string, clientId: string, privateKey: string, now?: number }} o
 */
export function appleClientSecret({ teamId, keyId, clientId, privateKey, now = Date.now() }) {
  const iat = Math.floor(now / 1000)
  const head = b64url({ alg: 'ES256', kid: keyId, typ: 'JWT' })
  const body = b64url({ iss: teamId, iat, exp: iat + 600, aud: 'https://appleid.apple.com', sub: clientId })
  /* ieee-p1363: التوقيع r||s بطول 64 كما يشترط JWS، لا DER الذي يُخرجه Node افتراضاً. */
  const sig = sign('sha256', Buffer.from(`${head}.${body}`), {
    key: createPrivateKey(privateKey),
    dsaEncoding: 'ieee-p1363',
  })
  return `${head}.${body}.${sig.toString('base64url')}`
}

/**
 * المفتاح من متغيّر بيئة: يُلصق في Railway إمّا ملفَّ ‎.p8‎ كما هو (بأسطره)، وإمّا
 * سطراً واحداً بـ`\n` حرفيّة — والثانية شائعة حين لا تقبل الواجهة أسطراً.
 */
export function pemFromEnv(v) {
  if (!v) return null
  return v.includes('\\n') ? v.replace(/\\n/g, '\n') : v
}

/**
 * يبادل رمز التفويض ثمّ يُلغي ما خرج منه. يُرجع `true` حين تقبل آبل الإلغاء.
 * @param {{ code: string, clientId: string, clientSecret: string, fetchImpl?: typeof fetch }} o
 */
export async function revokeWithCode({ code, clientId, clientSecret, fetchImpl = fetch }) {
  const form = (o) => new URLSearchParams(o).toString()
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' }
  const t = await fetchImpl('https://appleid.apple.com/auth/token', {
    method: 'POST',
    headers,
    body: form({ client_id: clientId, client_secret: clientSecret, code, grant_type: 'authorization_code' }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!t.ok) {
    /* رمزُ آبل في الخطأ يفرّق بين العطلين: invalid_client = المفتاح أو رقمه
       خطأ، وinvalid_grant = المفتاح سليم والرمز نفسه مرفوض (منتهٍ أو مزيّف). */
    const text = await t.text()
    let code = 'unknown'
    try {
      code = String(JSON.parse(text).error ?? 'unknown')
    } catch {
      /* ليس JSON */
    }
    const err = new Error(`apple_token_${t.status}: ${text.slice(0, 120)}`)
    err.appleError = code
    throw err
  }
  const tok = await t.json()
  /* الأوّل refresh_token: إلغاؤه يقطع الربط كلّه. وإن لم يأتِ (نادر) فالـaccess_token. */
  const [token, hint] = tok.refresh_token
    ? [tok.refresh_token, 'refresh_token']
    : [tok.access_token, 'access_token']
  if (!token) throw new Error('apple_token_empty')
  const r = await fetchImpl('https://appleid.apple.com/auth/revoke', {
    method: 'POST',
    headers,
    body: form({ client_id: clientId, client_secret: clientSecret, token, token_type_hint: hint }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!r.ok) throw new Error(`apple_revoke_${r.status}`)
  return true
}
