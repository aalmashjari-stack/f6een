#!/usr/bin/env node
/**
 * **يحفظ رمز البوت في Vault لتنبيهات الشراء، بلا أن يُطبع.**
 *
 * والبوت @F6een_Purchases_bot، منفصلٌ عن بوت النسخ الاحتياطيّة @F6een_backup_bot.
 *
 *   node scripts/telegram-vault.mjs          — يقرأ الرمز من الحافظة ويحفظه
 *   node scripts/telegram-vault.mjs --test   — يرسل رسالة تجربة من القاعدة نفسها
 *
 * قبل الأوّل: انسخ الرمز الحاليّ من BotFather: /mybots ← البوت ← API Token.
 * وإن أُلغي الرمز يوماً (Revoke) فأعد التشغيل بالجديد — يحلّ محلّ القديم. ورمزُ
 * بوت النسخ لا يُلغى: هو في سرّ GitHub `TELEGRAM_BOT_TOKEN`.
 *
 * الرابط من `.env.db` كما في `db.mjs`؛ وإن كان الملفّ في نسخةٍ أخرى من المشروع
 * فمرّر مساره: `F6EEN_ENV_DB=<المسار>`.
 *
 * والرمز لا يمرّ في وسائط أمرٍ ولا في نصّ استعلام (يمرّ معاملاً $1)، ولا
 * تُطبع رسائلُ خطأٍ قد تحمل الرابط الذي فيه الرمز.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import pg from 'pg'

const fail = (msg) => {
  console.error(`✗ ${msg}`)
  process.exit(1)
}

function dbUrl() {
  if (process.env.SUPABASE_DB_URL) return process.env.SUPABASE_DB_URL
  const path = process.env.F6EEN_ENV_DB ?? resolve(import.meta.dirname, '..', '.env.db')
  let raw = ''
  try {
    raw = readFileSync(path, 'utf8')
  } catch {
    fail(`لم أجد ${path}`)
  }
  const m = /^\s*SUPABASE_DB_URL\s*=\s*["']?([^"'\r\n]+)/m.exec(raw)
  return m ? m[1].trim() : fail(`لا SUPABASE_DB_URL في ${path}`)
}

async function withDb(fn) {
  const db = new pg.Client({ connectionString: dbUrl(), ssl: { rejectUnauthorized: false } })
  try {
    await db.connect()
    return await fn(db)
  } catch (e) {
    fail(`القاعدة: ${e.code ?? 'تعذّر الاتّصال'}`)
  } finally {
    await db.end().catch(() => {})
  }
}

async function save() {
  const token = execFileSync('pbpaste', { encoding: 'utf8' }).trim()
  if (!/^\d+:[A-Za-z0-9_-]{30,}$/.test(token))
    fail(`الحافظة ليست رمز بوت تيليغرام (طولها ${token.length}). انسخ الرمز من رسالة BotFather.`)

  const call = async (method) => {
    try {
      return await (await fetch(`https://api.telegram.org/bot${token}/${method}`)).json()
    } catch {
      return fail('تعذّر الوصول إلى تيليغرام.')
    }
  }
  const me = await call('getMe')
  if (!me.ok) fail('تيليغرام لم يقبل الرمز. انسخه من جديد من BotFather.')
  /* بوتٌ قائم: تيليغرام يحفظ الرسائل 24 ساعة فقط، فـ/start القديم لا يظهر —
     تُطلب رسالةٌ جديدة ويُنتظر وصولها دقيقتين. */
  const findChat = async () => {
    const updates = await call('getUpdates')
    if (!updates.ok) fail(`تيليغرام رفض قراءة رسائل البوت (${updates.error_code}).`)
    return updates.result.map((u) => u.message?.chat).findLast((c) => c?.type === 'private')
  }
  let chat = await findChat()
  if (!chat) {
    console.log(`أرسل الآن أيّ رسالة إلى @${me.result.username} في تيليغرام — أنتظرها دقيقتين…`)
    const until = Date.now() + 120_000
    while (!chat && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 3000))
      chat = await findChat()
    }
  }
  if (!chat) fail('لم تصل رسالة. أعد التشغيل ثمّ أرسلها للبوت.')

  /* أيُّ أحدٍ يستطيع أن يراسل البوت، فآخرُ محادثةٍ قد لا تكون محادثتك. */
  const name = [chat.first_name, chat.last_name].filter(Boolean).join(' ')
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(
    `البوت @${me.result.username} سيرسل تنبيهات الشراء إلى «${name}». صحيح؟ (y/n) `,
  )
  rl.close()
  if (answer.trim().toLowerCase() !== 'y') fail('أُلغي — لم يُحفظ شيء.')

  await withDb(async (db) => {
    await db.query('begin')
    for (const [key, value] of [
      ['telegram_sales_token', token],
      ['telegram_sales_chat', String(chat.id)],
    ]) {
      const { rows } = await db.query('select id from vault.secrets where name = $1', [key])
      if (rows.length) await db.query('select vault.update_secret($1::uuid, $2)', [rows[0].id, value])
      else await db.query('select vault.create_secret($1, $2)', [value, key])
    }
    await db.query('commit')
  })
  console.log('✓ حُفظ الرمز ورقم المحادثة في Vault')
}

async function test() {
  await withDb(async (db) => {
    const sent = await db.query('select public.telegram_send($1) as id', ['✓ تجربة: تنبيهات شراء فطين تعمل'])
    const id = sent.rows[0].id
    if (id === null) fail('السرّان غير محفوظين في Vault. شغّل السكربت بلا --test أوّلاً.')
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => setTimeout(r, 500))
      const { rows } = await db.query('select status_code from net._http_response where id = $1', [id])
      if (!rows.length) continue
      if (rows[0].status_code === 200) return console.log('✓ وصلت رسالة التجربة — تفقّد تيليغرام')
      fail(`تيليغرام ردّ بـ${rows[0].status_code ?? 'انتهاء المهلة'}`)
    }
    fail('لم يصل ردٌّ خلال 12 ثانية.')
  })
}

await (process.argv.includes('--test') ? test() : save())
