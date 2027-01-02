/**
 * خادمُ النسخة المنشورة.
 *
 * كان النشر يعتمد على خادمٍ يكتشفه Railway بنفسه، فلا نملك رؤوسَه: كان
 * يخدم `.html` **بلا `Cache-Control` إطلاقاً**، فتخمّن المتصفّحاتُ المدّة
 * من `Last-Modified` (heuristic caching) — وسفاري من أشرسها فيه، فبقي
 * يعرض نسخةً قديمة بعد النشر (بلاغ علي، ٢ سبتمبر ٢٠٢٦). وضبطُ الرؤوس في
 * `vite.config.ts` لم يغيّر شيئاً لأنّ `vite preview` ليس هو ما يُشغَّل.
 *
 * فصار الخادمُ ملكَنا: عشرات الأسطر بلا تبعية، وسلوكُه مكتوبٌ لا مُكتشَف.
 */
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, readdir, stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { verifyAppleJws } from './appleJws.mjs'
import { verifyPlayPurchase } from './googlePlay.mjs'
import { appleClientSecret, pemFromEnv, revokeWithCode } from './appleSiwa.mjs'
import { alertPayload, apnsJwt, sendToAll } from './apns.mjs'
import { appLinkReply } from './appLink.mjs'

const ROOT = resolve(import.meta.dirname, 'dist')
const PORT = Number(process.env.PORT) || 4173

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

/* الأصلُ المبصوم اسمُه يحمل بصمةَ محتواه، فتغيُّرُ المحتوى يغيّر الاسم —
   ولا معنى لإعادة التحقّق من ملفٍّ لا يتغيّر أبداً. */
const HASHED = /\/assets\/.+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/

/** `no-cache` لا تعني «لا تخزّن» بل «خزّن وتحقّق قبل الاستعمال». */
const cacheFor = (path) =>
  HASHED.test(path)
    ? 'public, max-age=31536000, immutable'
    : MEDIA.test(path)
      ? 'public, max-age=86400'
      : 'no-cache'

/* الفيديو (فيديو الشرح، 12MB) يُخزَّن يوماً: بـ`no-cache` كانت كلّ مشاهدةٍ
   تسحبه كاملاً من هنا — الخادم لا يرسل ETag فلا يُعاد التحقّق بلا جسم.
   فمن استبدل الفيديو بدّل اسمه، وإلّا بقي القديم عند Cloudflare يوماً. */
const MEDIA = /\.mp4$/i

/**
 * طلبُ مدى (`Range: bytes=a-b`) — سفاري لا يشغّل فيديو إلّا من خادمٍ يجيب
 * عنه بـ206، ويطلب منه القطعة بعد القطعة. مدىً واحد يكفي (المتصفّحات لا
 * تطلب غيره للوسائط)، وما لا يُفهم يُتجاهَل فيُرسَل الملفّ كاملاً.
 */
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!m || (m[1] === '' && m[2] === '')) return null
  let start, end
  if (m[1] === '') {
    start = Math.max(0, size - Number(m[2]))
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  return start <= end && start < size ? { start, end } : 'unsatisfiable'
}

/**
 * يمنع الخروجَ من `dist` عبر `..` في المسار.
 *
 * والمقارنة بالفاصل لا بالبادئة وحدها: `startsWith(ROOT)` كانت تقبل
 * `dist-x/…` جاراً لـ`dist`. و`decodeURIComponent` يرمي على `%` ناقصة
 * (`/%E0%A4`)، فيُمسك هنا ويُردّ المسارُ باطلاً بدل أن يصعد الخطأ رفضاً
 * غير مُمسَك يُسقط العمليّة كلّها — طلبٌ واحد مشوَّه كان يطفئ الخادم.
 */
function safeDecode(urlPath) {
  try {
    return decodeURIComponent(urlPath)
  } catch {
    return urlPath
  }
}

/**
 * رؤوسُ الأمان على كلّ ردّ.
 *
 * - `frame-ancestors 'none'` و`X-Frame-Options`: لا يُضمَّن الموقع في إطار
 *   موقعٍ آخر — اللوحة تعمل بجلسة المدير المحفوظة، فإطارٌ شفّاف فوقها يسرق
 *   نقرةً على «حذف» أو «رصيد» (clickjacking).
 * - `object-src`/`base-uri`/`form-action`: لا إضافات، ولا `<base>` يحرّف
 *   الروابط النسبيّة، ولا نموذج يُرسَل إلى غير الموقع.
 * - HSTS: بعد أوّل زيارة لا يُفتح الموقع بـhttp ولو على شبكةٍ معادية.
 *   بلا includeSubDomains — لا نعرف كلَّ نطاقٍ فرعيّ عند المسجِّل.
 * - لا كاميرا ولا ميكروفون ولا موقع: اللعبة لا تطلبها، فلا يطلبها شيءٌ باسمها.
 *   وقفلُ الشاشة (Wake Lock) يبقى مسموحاً — «إبقاء الشاشة مستيقظة» يحتاجه.
 */
/**
 * `script-src`: لا يجري في الصفحة إلّا سكربتٌ من الموقع نفسه — فنصٌّ محقون
 * (`<script>` أو `<img onerror>` في سؤالٍ أو رسالة) لا يُنفَّذ ولو أفلت من
 * React. والسكربت المضمَّن في `index.html` (سمة ما قبل الإقلاع) يُجاز ببصمته،
 * تُحسب من `dist` عند الإقلاع لا بيد: تعديلُه لا يكسر الصفحة بصمت.
 * الويب لا يحمّل سكربتاً من الخارج (غوغل يُفتح بإعادة توجيه، لا بسكربت)،
 * إلّا مِقياسَ Cloudflare Web Analytics يحقنه Cloudflare نفسه في الصفحة —
 * حُجب أوّلَ نشر (١٠ أكتوبر) فأُجيز باسمه.
 */
async function inlineScriptHashes() {
  const hashes = new Set()
  for (const name of await readdir(ROOT).catch(() => [])) {
    if (!name.endsWith('.html')) continue
    const html = await readFile(join(ROOT, name), 'utf8')
    for (const [, code] of html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      hashes.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`)
    }
  }
  return [...hashes].join(' ')
}

const SCRIPT_SRC =
  `script-src 'self' https://static.cloudflareinsights.com ${await inlineScriptHashes()}`.trim()

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': `${SCRIPT_SRC}; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`,
  'Strict-Transport-Security': 'max-age=31536000',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

/** إطار «معاينة السؤال» في اللوحة: وحده يُعرض في إطار، ومن الموقع نفسه لا غيره.
    لا جلسة فيه ولا زرّ يكتب شيئاً، فلا نقرةَ تُسرق منه. */
const FRAMED_PAGE = join(ROOT, 'question-preview.html')
const FRAMED_HEADERS = {
  ...SECURITY_HEADERS,
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': SECURITY_HEADERS['Content-Security-Policy'].replace(
    "frame-ancestors 'none'",
    "frame-ancestors 'self'",
  ),
}

function safeJoin(urlPath) {
  let decoded
  try {
    decoded = decodeURIComponent(urlPath)
  } catch {
    return null
  }
  const clean = normalize(decoded).replace(/^(\.\.[/\\])+/, '')
  const full = join(ROOT, clean)
  return full === ROOT || full.startsWith(ROOT + sep) ? full : null
}

/** حجمُ الملفّ، أو null إن لم يكن ملفّاً. الجسم لا يُقرأ هنا: كان الملفّ كلُّه
    يُحمَّل في الذاكرة لكلّ طلب ولو طلب بايتاً واحداً، ومئةُ طلبٍ على فيديو الشرح
    (12MB) ترفعها فوق غيغابايت (فحص ٢ يناير ٢٠٢٧). */
async function fileSize(path) {
  try {
    const s = await stat(path)
    return s.isFile() ? s.size : null
  } catch {
    return null
  }
}

/* أقصى جسمٍ يُقرأ لنداء التحقّق: JWS المعاملة بضعة آلاف بايت. */
const MAX_JWS_BODY = 64_000

/**
 * `POST /api/apple/verify` — تحقّقُ توقيع معاملة آبل (`appleJws.mjs`).
 * تناديه القاعدة (`iap_redeem`) لا المتصفّح: يأخذ `{ jws }` ويُرجع الحمولة
 * المُثبَتة أو 400. لا يكتب شيئاً ولا يقرّر شيئاً.
 */
async function appleVerify(req, res) {
  const json = (code, body) =>
    res
      .writeHead(code, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' })
      .end(JSON.stringify(body))
  let size = 0
  const chunks = []
  for await (const c of req) {
    size += c.length
    if (size > MAX_JWS_BODY) return json(413, { error: 'too_large' })
    chunks.push(c)
  }
  let jws
  try {
    jws = JSON.parse(Buffer.concat(chunks).toString('utf8')).jws
  } catch {
    return json(400, { error: 'bad_json' })
  }
  try {
    return json(200, { payload: verifyAppleJws(jws) })
  } catch (e) {
    return json(400, { error: e instanceof Error ? e.message : 'invalid_jws' })
  }
}

/** يقرأ جسم JSON بحدّ — أو null إن تجاوزه أو لم يكن JSON. */
async function readJson(req) {
  let size = 0
  const chunks = []
  for await (const c of req) {
    size += c.length
    if (size > MAX_JWS_BODY) return null
    chunks.push(c)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
}

/**
 * `POST /api/google/verify` — تحقّقُ توقيع شراء Google Play (`googlePlay.mjs`).
 * تناديه القاعدة (`play_redeem`) لا التطبيق: يأخذ `{ data, sig }` ويُرجع
 * الحمولة المُثبَتة أو 400 (و503 ما دام مفتاح Play لم يوضع). لا يكتب شيئاً.
 */
async function googleVerify(req, res) {
  const json = (code, body) =>
    res
      .writeHead(code, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' })
      .end(JSON.stringify(body))
  const body = await readJson(req)
  if (!body) return json(400, { error: 'bad_json' })
  try {
    return json(200, { payload: verifyPlayPurchase(body.data, body.sig) })
  } catch (e) {
    const m = e instanceof Error ? e.message : 'invalid'
    return json(m === 'not_configured' ? 503 : 400, { error: m })
  }
}

/* عنوانُ القاعدة ومفتاحُها العلنيّ — متغيّرا البناء نفساهما في Railway. */
const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY

/**
 * `POST /api/apple/notifications` — إشعارات App Store Server (V2): رابطُه يُضبط
 * في App Store Connect. لا يتحقّق هنا ولا يقرّر: يمرّر `signedPayload` كما هو
 * إلى `iap_refund` في القاعدة، وهي تتحقّق من توقيعه (عبر `/api/apple/verify`)
 * وتسحب ألعاب المعاملة المستردّة. والردّ 200 حين تقبل القاعدة الإشعار (ولو
 * تجاهلته لنوعه)، وإلّا 500 فتعيد آبل المحاولة لاحقاً.
 */
async function appleNotification(req, res) {
  const reply = (code) => res.writeHead(code, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' }).end()
  const body = await readJson(req)
  if (!body || typeof body.signedPayload !== 'string') return reply(400)
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('apple notification: SUPABASE_URL/KEY غير مضبوطين')
    return reply(503)
  }
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/iap_refund`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_signed_payload: body.signedPayload }),
      signal: AbortSignal.timeout(20_000),
    })
    const text = await r.text()
    console.log('apple notification:', r.status, text.slice(0, 200))
    /* توقيعٌ مرفوض (iap_invalid) لا تنفعه إعادةُ آبل: 400. غيره من الأعطال 500. */
    if (r.ok) return reply(200)
    return reply(/iap_invalid/.test(text) ? 400 : 500)
  } catch (e) {
    console.error('apple notification:', e instanceof Error ? e.message : e)
    return reply(500)
  }
}

/* «تسجيل الدخول عبر آبل»: معرّف الخدمة هو حزمة التطبيق (الدخول من iOS وحده)،
   ومفتاح «Sign in with Apple» من حساب المطوّر في متغيّرات Railway. */
const SIWA_CLIENT_ID = process.env.APPLE_SIWA_CLIENT_ID ?? 'com.f6een.app'
const SIWA_TEAM_ID = process.env.APPLE_TEAM_ID ?? '8P4B62L4C6'
const SIWA_KEY_ID = process.env.APPLE_SIWA_KEY_ID
const SIWA_PRIVATE_KEY = pemFromEnv(process.env.APPLE_SIWA_PRIVATE_KEY)

/**
 * `POST /api/apple/siwa/revoke` — يُلغي ربط آبل عند حذف الحساب (`appleSiwa.mjs`).
 * يناديه التطبيق نفسه (أصلُه `capacitor://localhost`) بجسمٍ نصّيّ `{ code }` —
 * نصٌّ لا JSON كي يبقى طلباً «بسيطاً» بلا استئذان CORS مسبق.
 */
async function appleSiwaRevoke(req, res) {
  const reply = (code, body) =>
    res
      .writeHead(code, {
        ...SECURITY_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      })
      .end(JSON.stringify(body))
  const body = await readJson(req)
  if (!body || typeof body.code !== 'string' || body.code.length > 2000)
    return reply(400, { error: 'bad_request' })
  if (!SIWA_KEY_ID || !SIWA_PRIVATE_KEY) {
    console.error('siwa revoke: APPLE_SIWA_KEY_ID/APPLE_SIWA_PRIVATE_KEY غير مضبوطين')
    return reply(503, { error: 'not_configured' })
  }
  let clientSecret
  try {
    clientSecret = appleClientSecret({
      teamId: SIWA_TEAM_ID,
      keyId: SIWA_KEY_ID,
      clientId: SIWA_CLIENT_ID,
      privateKey: SIWA_PRIVATE_KEY,
    })
  } catch (e) {
    /* المفتاح في Railway لا يُقرأ مفتاحاً (لُصق ناقصاً أو بغير سطوره). */
    console.error('siwa revoke: bad key:', e instanceof Error ? e.message : e)
    return reply(500, { error: 'bad_key' })
  }
  try {
    await revokeWithCode({ code: body.code, clientId: SIWA_CLIENT_ID, clientSecret })
    return reply(200, { revoked: true })
  } catch (e) {
    console.error('siwa revoke:', e instanceof Error ? e.message : e)
    /* رمزُ آبل وحده (invalid_client / invalid_grant) يكفي للتشخيص ولا يكشف شيئاً. */
    const apple = e && typeof e === 'object' && 'appleError' in e ? String(e.appleError) : undefined
    /* 422 لا 502: Cloudflare يستبدل ردّ 502 من الأصل بصفحته («error code: 502»)
       فيضيع رمز آبل الذي يفرّق بين العطلين. */
    return reply(422, { error: 'revoke_failed', apple })
  }
}

/* الإشعارات: مفتاح APNs من حساب المطوّر في Railway، والموضوع حزمةُ التطبيق. */
const APNS_KEY_ID = process.env.APNS_KEY_ID
const APNS_PRIVATE_KEY = pemFromEnv(process.env.APNS_PRIVATE_KEY)
const APNS_TOPIC = process.env.APNS_TOPIC ?? 'com.f6een.app'
let apnsToken = { jwt: '', at: 0 }
/* آبل تقبل الرمز ساعةً وترفض تجديده أسرع من عشرين دقيقة: يُجدَّد كلّ أربعين. */
function currentApnsJwt() {
  if (!apnsToken.jwt || Date.now() - apnsToken.at > 40 * 60_000) {
    apnsToken = {
      jwt: apnsJwt({ teamId: SIWA_TEAM_ID, keyId: APNS_KEY_ID, privateKey: APNS_PRIVATE_KEY }),
      at: Date.now(),
    }
  }
  return apnsToken.jwt
}

/** نداءُ دالّةٍ في القاعدة **بجلسة المدير نفسه** — `is_super()` هي الحارس. */
async function rpcAs(bearer, fn, args) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: bearer,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args ?? {}),
    signal: AbortSignal.timeout(20_000),
  })
  const text = await r.text()
  if (!r.ok) throw Object.assign(new Error(text.slice(0, 200)), { status: r.status })
  return text ? JSON.parse(text) : null
}

/**
 * `POST /api/push` — إعلانٌ من المدير العامّ إلى كلّ الأجهزة (المرحلة الأولى).
 * تناديه لوحة الإدارة على f6een.com بجلستها في `Authorization`؛ لا مفتاح خدمة:
 * `push_targets` ترفض من ليس مديراً عامّاً. الجسم `{ title, body }`.
 */
async function pushAnnounce(req, res) {
  const reply = (code, body) =>
    res
      .writeHead(code, {
        ...SECURITY_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        ...(req.headers.origin === 'capacitor://localhost'
          ? { 'Access-Control-Allow-Origin': 'capacitor://localhost' }
          : {}),
      })
      .end(JSON.stringify(body))
  const bearer = req.headers.authorization
  if (!bearer || !/^Bearer [\w.-]+$/.test(bearer)) return reply(401, { error: 'no_session' })
  const body = await readJson(req)
  const title = typeof body?.title === 'string' ? body.title.trim() : ''
  const text = typeof body?.body === 'string' ? body.body.trim() : ''
  if (!title || !text || title.length > 120 || text.length > 500) return reply(400, { error: 'bad_message' })
  if (!SUPABASE_URL || !SUPABASE_KEY) return reply(503, { error: 'no_database' })
  if (!APNS_KEY_ID || !APNS_PRIVATE_KEY) return reply(503, { error: 'not_configured' })
  let targets
  try {
    targets = await rpcAs(bearer, 'push_targets')
  } catch (e) {
    /* لا 502: Cloudflare يستبدل أيّ 502 من الأصل بصفحته فيضيع السبب. جلسةٌ لا
       تقبلها القاعدة (منتهية أو مزوّرة) 401، ومن ليس مديراً عامّاً 403. */
    if (/not_super/.test(e.message)) return reply(403, { error: 'not_super' })
    if (e.status === 401 || /jwt/i.test(e.message)) return reply(401, { error: 'no_session' })
    console.error('push targets:', e.message)
    return reply(503, { error: 'db' })
  }
  let jwt
  try {
    jwt = currentApnsJwt()
  } catch (e) {
    console.error('push: bad key:', e instanceof Error ? e.message : e)
    return reply(500, { error: 'bad_key' })
  }
  const ios = targets.filter((t) => t.platform === 'ios').map((t) => t.token)
  const r = await sendToAll({ tokens: ios, payload: alertPayload(title, text), topic: APNS_TOPIC, jwt })
  if (r.failed.length) console.error('push failed:', r.failed.slice(0, 5))
  try {
    if (r.dead.length) await rpcAs(bearer, 'push_drop_tokens', { p_tokens: r.dead })
    await rpcAs(bearer, 'push_log_add', {
      p_title: title,
      p_body: text,
      p_targets: ios.length,
      p_delivered: r.delivered.length,
      p_failed: r.failed.length + r.dead.length,
    })
  } catch (e) {
    console.error('push log:', e instanceof Error ? e.message : e)
  }
  return reply(200, {
    targets: ios.length,
    delivered: r.delivered.length,
    dead: r.dead.length,
    failed: r.failed.length,
    reasons: [...new Set(r.failed.map((f) => f.reason))].slice(0, 5),
  })
}

async function handle(req, res) {
  const route = (req.url ?? '').split('?')[0]
  if (req.method === 'POST' && route === '/api/apple/verify') {
    await appleVerify(req, res)
    return
  }
  if (req.method === 'POST' && route === '/api/google/verify') {
    await googleVerify(req, res)
    return
  }
  if (req.method === 'POST' && route === '/api/apple/notifications') {
    await appleNotification(req, res)
    return
  }
  if (req.method === 'POST' && route === '/api/apple/siwa/revoke') {
    await appleSiwaRevoke(req, res)
    return
  }
  /* اللوحة داخل التطبيق أصلُها capacitor://localhost: استئذانُ CORS لترويسة Authorization. */
  if (req.method === 'OPTIONS' && route === '/api/push') {
    res
      .writeHead(204, {
        'Access-Control-Allow-Origin': 'capacitor://localhost',
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'authorization, content-type',
        'Access-Control-Max-Age': '600',
      })
      .end()
    return
  }
  if (req.method === 'POST' && route === '/api/push') {
    await pushAnnounce(req, res)
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' }).end()
    return
  }
  const link = appLinkReply({
    host: req.headers.host,
    url: req.url,
    userAgent: req.headers['user-agent'],
  })
  if (link) {
    res.writeHead(link.status, { ...SECURITY_HEADERS, ...link.headers }).end(link.body)
    return
  }
  const urlPath = (req.url ?? '/').split('?')[0]
  /* مقطعٌ يبدأ بنقطة (`/.env`، `/.git/config`) لا يُخدَم ولا يرتدّ إلى
     الصفحة: لا شيء منها في `dist`، وردُّ 200 عليها يُقرأ في الفاحصات
     الأمنيّة تسريباً، ويخفي يوماً ملفّاً نُسخ إلى `dist` بالخطأ. */
  if (/(^|\/)\./.test(urlPath) || /(^|\/)\./.test(safeDecode(urlPath))) {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }).end('غير موجود')
    return
  }
  const target = safeJoin(urlPath === '/' ? '/index.html' : urlPath)
  if (!target) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('bad path')
    return
  }

  let path = target
  let total = await fileSize(path)

  /* المسارُ النظيف قبل الارتداد: `/k` يفتح `k.html` — رابطُ رمز «ولا
     كلمة» يُرسَم على تلفزيونٍ ويُمسح من بعيد، وكلُّ حرفٍ فيه يصغّر وحدات
     الرمز؛ فاللاحقةُ تسقط منه. وينطبق على `/privacy` وأمثاله بلا قائمة. */
  if (total === null && !extname(urlPath)) {
    /* يُقرأ المسارُ الذي أجازه `safeJoin` نفسه لا المسارُ الخام: `safeJoin`
       يطبّع `/../x` إلى `/x`، فالفحصُ على نسخةٍ والقراءةُ من أخرى كانا يفتحان
       أيَّ ملفّ ‎.html‎ خارج `dist` (`curl --path-as-is /../secret`). */
    const page = safeJoin(`${urlPath.replace(/\/$/, '')}.html`)
    if (page) total = await fileSize((path = page))
  }

  /* ارتدادُ الـSPA للمسارات وحدها: الأصلُ المفقود يبقى 404 صريحاً، فلا
     يُخدَع طلبُ ملفٍّ ناقص بصفحةٍ ترجع له بنوع HTML. */
  if (total === null && !extname(urlPath)) {
    path = join(ROOT, 'index.html')
    total = await fileSize(path)
  }

  if (total === null) {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }).end('غير موجود')
    return
  }

  const headers = {
    ...(path === FRAMED_PAGE ? FRAMED_HEADERS : SECURITY_HEADERS),
    'Content-Type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': cacheFor(urlPath),
    'Accept-Ranges': 'bytes',
  }
  const range = parseRange(req.headers.range, total)
  if (range === 'unsatisfiable') {
    res.writeHead(416, { ...headers, 'Content-Range': `bytes */${total}` }).end()
    return
  }
  res.writeHead(range ? 206 : 200, {
    ...headers,
    'Content-Length': range ? range.end - range.start + 1 : total,
    ...(range && { 'Content-Range': `bytes ${range.start}-${range.end}/${total}` }),
  })
  /* HEAD يأخذ الرؤوس وحدها — بلا هذا يُرسَل الجسم كاملاً لمن لم يطلبه. */
  if (req.method === 'HEAD' || total === 0) {
    res.end()
    return
  }
  /* قطعةً قطعة من القرص. ومن أغلق الصفحة في منتصف الفيديو ليس خطأً يُسجَّل. */
  await pipeline(createReadStream(path, range || undefined), res).catch((err) => {
    if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw err
  })
}

/* أيّ خطأٍ غير متوقَّع في معالجة طلبٍ يُردّ 500 على ذلك الطلب وحده —
   لا رفضاً غير مُمسَك يُخرج Node من العمليّة ويقطع كلّ من في المجلس. */
createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error(err)
    if (res.destroyed) return
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('خطأ في الخادم')
  })
}).listen(PORT, () => {
  console.log(`f6een على المنفذ ${PORT}`)
})
