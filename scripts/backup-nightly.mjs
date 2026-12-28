#!/usr/bin/env node
/**
 * نصفُ النسخة الليليّة الذي يكلّم Supabase — يشغّله `.github/workflows/backup.yml`
 * ولا يُشغَّل يدويّاً (للنسخة اليدويّة على الجهاز: `npm run db:backup`).
 *
 * ١) يستدعي `backup.snapshot()` بمستخدم `backup_reader` (لا يملك غيرها)، ويكتب
 *    ملفَّ JSON لكلّ جدول في `$OUT_DIR` — الصيغةُ نفسها التي ينتجها db:backup.
 * ٢) يقارن صور دلو art ومقاطع دلو clips بما في R2 (`$R2_ART_LISTING`
 *    و`$R2_CLIPS_LISTING`، من `aws s3api`)، وينزّل إلى `$ART_DIR` و`$CLIPS_DIR` الجديدَ والمتغيّرَ حجمُه وحده — فلا يُستهلك حدُّ
 *    الخروج المجّانيّ في Supabase (5 غ.ب) بإعادة تنزيل 200 م.ب كلّ ليلة.
 *
 * ملفٌّ يتعذّر تنزيله لا يُسقط النسخة (٢٧ ديسمبر ٢٠٢٦: صورةٌ واحدة ردّت 503 فلم
 * تُرفع القاعدة أصلاً): يُعاد طلبه، فإن بقي متعذّراً تُرفع القاعدة وما نزل،
 * ويُكتب عدد الناقص في `$MISSING` فيصير تنبيهاً في تيليغرام. والناقص ليس في R2
 * فتأخذه النسخة التالية من نفسها. أمّا فشلُ اللقطة نفسها فيُسقط المهمّة.
 *
 * التشفيرُ والرفع في سير العمل نفسه (age وaws). وهذا السكربت لا يطبع إلّا
 * أعداداً: سجلّاتُ Actions في مستودعٍ عامّ يقرؤها أيّ أحد.
 */
import { createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import pg from 'pg'

const { BACKUP_DB_URL, SUPABASE_URL, OUT_DIR, REPORT, RUN_JSON, MISSING } = process.env
const { ART_DIR, R2_ART_LISTING, CLIPS_DIR, R2_CLIPS_LISTING } = process.env
const required = {
  BACKUP_DB_URL,
  SUPABASE_URL,
  OUT_DIR,
  ART_DIR,
  R2_ART_LISTING,
  CLIPS_DIR,
  R2_CLIPS_LISTING,
}
for (const [k, v] of Object.entries(required)) {
  if (!v) {
    console.error(`ينقص ${k}`)
    process.exit(1)
  }
}

/** يُخفي كلمة السرّ من أيّ نصٍّ قبل طباعته. */
const hide = (s) => String(s ?? '').replace(/:\/\/[^@]*@/g, '://***@')

const client = new pg.Client({ connectionString: BACKUP_DB_URL, ssl: { rejectUnauthorized: false } })
let snap
try {
  await client.connect()
  const { rows } = await client.query('select backup.snapshot()::text as s')
  snap = JSON.parse(rows[0].s)
} catch (e) {
  console.error(`فشلت اللقطة: ${hide(e?.message ?? e)}`)
  process.exit(1)
} finally {
  await client.end().catch(() => {})
}

mkdirSync(OUT_DIR, { recursive: true })
const summary = {}
for (const [table, rows] of Object.entries(snap)) {
  writeFileSync(resolve(OUT_DIR, `${table}.json`), JSON.stringify(rows))
  summary[table] = rows.length
  console.log(`  ${table.padEnd(32)} ${rows.length}`)
}
writeFileSync(
  resolve(OUT_DIR, '_summary.json'),
  JSON.stringify({ at: new Date().toISOString(), tables: summary }, null, 2),
)

const base = SUPABASE_URL.replace(/\/$/, '')

/** فواصل الإعادة: أربع محاولات للملفّ الواحد. */
const WAITS = [1000, 4000, 15000]
const ATTEMPT_MS = 60_000
/* سقفٌ للتنزيل كلّه: لو تعطّل التخزين طويلاً توقّفنا وبقي للقاعدة وقتٌ لتُرفع
   قبل `timeout-minutes` في سير العمل. */
const deadline = Date.now() + Number(process.env.DOWNLOAD_BUDGET_MS || 25 * 60_000)

/** ينزّل ملفّاً واحداً، ويعيد المحاولة عند عطلٍ عابر. يعيد null إن نجح، وإلّا سببَ الفشل. */
async function download(url, dest) {
  for (let i = 0; ; i++) {
    const left = deadline - Date.now()
    if (left <= 0) return 'انتهى الوقت'
    let why
    let transient = true
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(Math.min(ATTEMPT_MS, left)) })
      if (res.ok && res.body) {
        mkdirSync(dirname(dest), { recursive: true })
        await pipeline(Readable.fromWeb(res.body), createWriteStream(dest))
        return null
      }
      why = res.status
      transient = res.status >= 500 || res.status === 429 || res.status === 408
      await res.body?.cancel()
    } catch (e) {
      why = e?.name === 'TimeoutError' ? 'مهلة' : 'انقطاع'
    }
    // نصفُ ملفٍّ لا يبقى على القرص، وإلّا رُفع إلى R2 مبتوراً.
    rmSync(dest, { force: true })
    if (!transient || i >= WAITS.length) return why
    await sleep(Math.min(WAITS[i], Math.max(0, deadline - Date.now())))
  }
}

/** ينزّل من الدلو ما ليس في R2 بالحجم نفسه، ويعيد الأعداد. */
async function pull(bucket, objects, listingFile, outDir) {
  const listing = JSON.parse(readFileSync(listingFile, 'utf8') || '[]') ?? []
  const inR2 = new Map(listing.map(([key, size]) => [key.slice(bucket.length + 1), Number(size)]))
  const root = resolve(outDir)
  mkdirSync(root, { recursive: true })

  let fetched = 0
  let failed = 0
  for (const { name, size } of objects) {
    if (inR2.get(name) === Number(size)) continue
    const dest = resolve(root, name)
    if (!dest.startsWith(root + '/')) continue
    const why = await download(
      `${base}/storage/v1/object/public/${bucket}/${name.split('/').map(encodeURIComponent).join('/')}`,
      dest,
    )
    if (why !== null) {
      failed++
      console.error(`  ✗ ملفّ من ${bucket} (${why})`)
      continue
    }
    fetched++
  }
  return { total: objects.length, fetched, failed }
}

const line = (label, r) =>
  `${label}: ${r.total} في الدلو، ${r.fetched} جديدة${r.failed ? `، وفشل ${r.failed}` : ''}`
const images = await pull('art', snap['storage.objects'] ?? [], R2_ART_LISTING, ART_DIR)
const clips = await pull('clips', snap['storage.clips'] ?? [], R2_CLIPS_LISTING, CLIPS_DIR)
const imagesLine = line('الصور', images)
const clipsLine = line('المقاطع', clips)
console.log(imagesLine)
console.log(clipsLine)

/* ما يكتبه `backup-record.mjs` في سجلّ اللوحة. */
if (RUN_JSON) {
  writeFileSync(
    RUN_JSON,
    JSON.stringify({
      tables: summary,
      images_total: images.total,
      images_new: images.fetched,
    }),
  )
}

/* سطور رسالة تيليغرام — أعدادٌ فقط، كسجلّ المهمّة. */
if (REPORT) {
  const n = (t) => (summary[t] ?? 0).toLocaleString('en-US')
  writeFileSync(
    REPORT,
    [
      `الحسابات: ${n('auth.users')}`,
      `البنك: ${n('public.question_overrides')} سؤال`,
      `المسوّدات: ${n('public.question_drafts')}`,
      `الجلسات: ${n('public.sessions')}`,
      imagesLine,
      clipsLine,
      '',
    ].join('\n'),
  )
}

const missing = images.failed + clips.failed
if (missing && MISSING) writeFileSync(MISSING, String(missing))
