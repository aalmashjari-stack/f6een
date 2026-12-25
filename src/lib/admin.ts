import { supabase } from './supabase'
import type { ImportRow } from './importQuestions'
import type { Level } from '../game/types'

/**
 * لوحة الإدارة — نداءات القاعدة.
 *
 * **كل صلاحية هنا مفروضة في القاعدة لا في هذا الملفّ.** المفتاح العلنيّ
 * نفسه في يد كل لاعب، فلو كان الحارس شرطاً في جافاسكربت لفُتحت اللوحة
 * بتعديل سطرٍ في المتصفّح. الحارس صفٌّ في `public.admins` تقرؤه `is_admin()`،
 * ودوالّ الإدارة كلّها تشترطه: من ليس مديراً يرى صفر صفوف أو `not_admin`.
 *
 * ولهذا لا يضرّ أن تُشحن هذه الشاشة في نفس الحزمة العلنيّة.
 */

/** هل الحساب الحاليّ مدير (بأيّ دور)؟ سؤال القاعدة لا سؤال الرمز. */
export async function isAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin')
  if (error) throw error
  return data === true
}

/**
 * هل هو **مدير عامّ**؟ عليه تتوقّف ألسنةُ الحسابات والجلسات والأكواد
 * والرسائل — ومنحُ الأدوار.
 *
 * والإخفاء في الواجهة زينةٌ لا حماية: الحارس الحقيقيّ `is_super()` داخل كلّ
 * دالّة (انظر `20260904090000_admin_roles.sql`). فمن عدّل سطراً في المتصفّح
 * ليُظهر اللسان، وجد الدالّة تردّه بـ`not_super`.
 */
export async function isSuper(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_super')
  if (error) throw error
  return data === true
}

/** دور الإدارة: `super` كلّ شيء · `editor` الأسئلة وحدها · `null` ليس مديراً. */
export type AdminRole = 'super' | 'editor'

/** منحُ الدور أو سحبُه (`null`). للمدير العامّ وحده، ولا يغيّر دورَ نفسه. */
export async function setAdminRole(id: string, role: AdminRole | null): Promise<string> {
  const { data, error } = await supabase.rpc('admin_set_admin', { p_user: id, p_role: role })
  if (error) throw new Error(translate(error.message))
  return data as string
}

export interface AdminUser {
  id: string
  email: string | null
  name: string | null
  phone: string | null
  birth_date: string | null
  joined_at: string
  balance: number | null
  games: number
  last_game: string | null
  questions_seen: number
  role: AdminRole | null
}

export async function listUsers(): Promise<AdminUser[]> {
  const { data, error } = await supabase.rpc('admin_users')
  if (error) throw error
  return (data ?? []) as AdminUser[]
}

/** الرصيد يُكتب كاملاً لا فرقاً — انظر تعليل الدالّة في الهجرة. */
export async function setBalance(userId: string, balance: number): Promise<number> {
  const { data, error } = await supabase.rpc('admin_set_balance', {
    p_user: userId,
    p_balance: balance,
  })
  if (error) throw new Error(translate(error.message))
  return data as number
}

export interface AdminSession {
  id: string
  user_id: string
  email: string | null
  status: 'open' | 'finished' | 'abandoned'
  created_at: string
  updated_at: string
  teams: { name: string; score: number }[] | null
}

export async function listSessions(limit = 200): Promise<AdminSession[]> {
  const { data, error } = await supabase.rpc('admin_sessions', { p_limit: limit })
  if (error) throw error
  return (data ?? []) as AdminSession[]
}

/** شراءٌ على الموقع (ماي فاتورة) — `admin_purchases`، للمدير العامّ وحده. */
export interface AdminPurchase {
  id: string
  email: string | null
  games: number
  /** بالدينار، نصّاً بثلاث خانات كما تعيده القاعدة (numeric) — لا يُقرّب. */
  amount: string | number
  status: 'pending' | 'paid' | 'canceled'
  invoice_id: string | null
  created_at: string
  paid_at: string | null
  /** رقم الإيصال المتسلسل (F6-000001)، ووقت إرساله، أو سبب فشله. */
  receipt_no: number | null
  receipt_sent_at: string | null
  receipt_error: string | null
}

export async function listPurchases(limit = 300): Promise<AdminPurchase[]> {
  const { data, error } = await supabase.rpc('admin_purchases', { p_limit: limit })
  if (error) throw error
  return (data ?? []) as AdminPurchase[]
}

/** يرسل إيصال الشراء إلى بريد المشتري الآن (أوّلَ مرّة أو إعادةً). يُرجع 'sent' أو سبب الفشل. */
export async function sendReceipt(id: string): Promise<string> {
  const { data, error } = await supabase.rpc('admin_send_receipt', { p_purchase: id })
  if (error) throw error
  return String(data)
}

/** يسأل ماي فاتورة الآن عن شراءٍ معلّق، ويضيف الرصيد إن دُفع. */
export async function settlePurchase(id: string): Promise<AdminPurchase['status']> {
  const { data, error } = await supabase.rpc('admin_pay_settle', { p_purchase: id })
  if (error) throw error
  return data as AdminPurchase['status']
}

export interface AdminCode {
  code: string
  /** كود هدية: ألعاب. وكود خصم: percent — واحدٌ منهما (قرار علي ١٣ ديسمبر ٢٠٢٦). */
  games: number | null
  percent: number | null
  max_redemptions: number | null
  expires_at: string | null
  owner: string | null
  created_at: string
  redeemed: number
  /** مشترياتٌ دُفعت بهذا الكود، ومجموع ما دُفع فيها بالدينار. */
  paid_count: number
  paid_amount: number
}

export async function listCodes(): Promise<AdminCode[]> {
  const { data, error } = await supabase.rpc('admin_gift_codes')
  if (error) throw error
  return (data ?? []) as AdminCode[]
}

export interface NewCode {
  code: string
  games: number | null
  percent: number | null
  max: number | null
  expires: string | null
  owner: string | null
}

/** آخر لحظة في اليوم بتوقيت الكويت. بلا المنطقة تقرؤها القاعدة UTC فتعرض اللوحة اليوم التالي. */
const endOfDay = (d: string) => `${d}T23:59:59+03:00`

export async function createCode(c: NewCode): Promise<string> {
  const { data, error } = await supabase.rpc('admin_create_gift_code', {
    p_code: c.code,
    p_games: c.games,
    p_max: c.max,
    /* التاريخ يصل يوماً (YYYY-MM-DD) ويُقرأ في القاعدة لحظةً — فبلا نهاية
       اليوم ينتهي الكود فجراً، وصاحبه يظنّه صالحاً طوال اليوم الأخير. */
    p_expires: c.expires ? endOfDay(c.expires) : null,
    p_owner: c.owner,
    p_percent: c.percent,
  })
  if (error) throw new Error(translate(error.message))
  return data as string
}

export async function deleteCode(code: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_gift_code', { p_code: code })
  if (error) throw new Error(translate(error.message))
}

/** دفعة أكواد لمشروعٍ متعاون: كلُّ كودٍ لحسابٍ واحد (طلب علي ١٩ ديسمبر ٢٠٢٦). */
export interface AdminBatch {
  id: string
  owner: string
  /** ألعاب أو نسبة خصم — واحدٌ منهما، كالكود المفرد. */
  games: number | null
  percent: number | null
  expires_at: string | null
  stopped_at: string | null
  created_at: string
  total: number
  redeemed: number
  paid_count: number
  paid_amount: number
  /** بداية أكوادها، ووسمُها في رابط QR، وشعار الشركة المحفوظ ببدايتها. */
  prefix: string
  tag: string
  logo: string | null
}

export async function listBatches(): Promise<AdminBatch[]> {
  const { data, error } = await supabase.rpc('admin_gift_batches')
  if (error) throw new Error(translate(error.message))
  return (data ?? []) as AdminBatch[]
}

export async function createBatch(b: {
  prefix: string
  count: number
  games: number | null
  percent: number | null
  expires: string | null
  owner: string
}): Promise<void> {
  const { error } = await supabase.rpc('admin_create_gift_batch', {
    p_prefix: b.prefix,
    p_count: b.count,
    p_games: b.games,
    p_percent: b.percent,
    /* نهاية اليوم لا فجره — كما في createCode. */
    p_expires: b.expires ? endOfDay(b.expires) : null,
    p_owner: b.owner,
  })
  if (error) throw new Error(translate(error.message))
}

/** اسم الشركة وشعارها في `f6een.com/gift`. بلا شعار يبقى المحفوظ. */
export async function setGiftPartner(prefix: string, name: string, logo: string | null): Promise<void> {
  const { error } = await supabase.rpc('admin_set_gift_partner', {
    p_prefix: prefix,
    p_name: name,
    p_logo: logo,
  })
  if (error) throw new Error(translate(error.message))
}

export async function listBatchCodes(id: string): Promise<{ code: string; used: boolean }[]> {
  const { data, error } = await supabase.rpc('admin_gift_batch_codes', { p_batch: id })
  if (error) throw new Error(translate(error.message))
  return (data ?? []) as { code: string; used: boolean }[]
}

/** الإيقاف ينهي صلاحية ما لم يُستخدم، والتشغيل يعيد تاريخها الأصليّ. */
export async function stopBatch(id: string, stop: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_stop_gift_batch', { p_batch: id, p_stop: stop })
  if (error) throw new Error(translate(error.message))
}

export type FlagStatus = 'pending' | 'ok' | 'disabled'

export interface AdminFlag {
  question_id: string
  status: FlagStatus
  reports: number
  first_at: string
  last_at: string
  note: string | null
  reviewed_at: string | null
}

/** طابور المراجعة — المحجوز أوّلاً، ثمّ الأحدث بلاغاً. */
export async function listFlags(): Promise<AdminFlag[]> {
  const { data, error } = await supabase.rpc('admin_flags')
  if (error) throw error
  return (data ?? []) as AdminFlag[]
}

/**
 * قرار المراجعة. `ok` يعيد السؤال إلى السحب، و`disabled` يلغيه نهائياً،
 * و`pending` يعيد حجزه.
 *
 * ولا يُعدَّل نصّ السؤال من هنا: البنك ملفٌّ يُشحن مع التطبيق، فالتصحيح يقع
 * فيه ويصل الأجهزة مع التحديث — والقرار المسجَّل بعده `ok`.
 */
export async function setFlag(questionId: string, status: FlagStatus, note?: string) {
  const { error } = await supabase.rpc('admin_set_flag', {
    p_question_id: questionId,
    p_status: status,
    p_note: note ?? null,
  })
  if (error) throw new Error(translate(error.message))
}

export interface AdminStats {
  users: number
  balance: number
  sessions: number
  open: number
  finished: number
  abandoned: number
  codes: number
  redemptions: number
  played_today: number
}

export async function fetchStats(): Promise<AdminStats | null> {
  const { data, error } = await supabase.rpc('admin_stats')
  if (error) throw error
  return (data ?? null) as AdminStats | null
}

/* ============================= الإحصائيات ============================= */
/**
 * لسانُ «الإحصائيات» (طلب علي ٢٣ سبتمبر ٢٠٢٦). يُحسب كلُّه في القاعدة
 * (`admin_insights`) ويصل قيمةً واحدة — انظر تعليق الهجرة `20260923200000`.
 * المصدر الجلسات على الخادم وحدها، والأيّام والساعات بتوقيت الكويت.
 */
export interface Insights {
  generated_at: string
  exclude_admins: boolean
  overview: {
    accounts: number
    accounts_7d: number
    accounts_30d: number
    players: number
    returning: number
    sessions: number
    finished: number
    abandoned: number
    open: number
    sessions_7d: number
    sessions_30d: number
    median_minutes: number | null
    questions_shown: number
    avg_questions: number | null
    reports: number
    redemptions: number
  }
  categories: { name: string; group: string | null; picks: number; finished: number }[]
  groups: { name: string; picks: number }[]
  never_picked: string[]
  shown_by_category: { name: string; n: number }[]
  shown_by_level: Record<string, number>
  by_day: { day: string; n: number; finished: number }[]
  /** 24 عدداً، من منتصف الليل. */
  by_hour: number[]
  /** 7 أعداد، من الأحد. */
  by_weekday: number[]
  games: {
    measured: number
    avg_players: number | null
    team_sizes: { size: string; n: number }[]
    avg_winner: number | null
    avg_loser: number | null
    avg_margin: number | null
    starter_wins: number
    decided: number
    tiebreaks: number
    stage_avg: { s1: number | null; s2: number | null; s3: number | null } | null
    s3_correct: number
    s3_wrong: number
  }
  abandoned_at: { phase: string; n: number }[]
  /** نتيجةُ كلّ سؤال — منذ ٢٣ سبتمبر ٢٠٢٦ (`state.results`)؛ الجلسات قبله بلا نتائج. */
  results?: {
    measured: number
    sessions: number
    /** ‏n = ما حُكم عليه، ‏c أُصيب، ‏w أخطأ؛ والباقي «لم يُصبه أحد». */
    by_stage: { st: 1 | 2 | 3 | 4; n: number; c: number; w: number }[]
    by_level: { level: string; n: number; c: number }[]
    by_category: { name: string; n: number; c: number }[]
    hardest: ResultQuestion[]
    too_hard: ResultQuestion[]
    too_easy: ResultQuestion[]
  }
  top_accounts: { email: string | null; sessions: number; finished: number; last: string }[]
}

export interface ResultQuestion {
  id: string
  category: string
  level: string
  question: string
  answer: string
  /** في المراحل كلّها (`hardest`)، أو في الجولة الجماعية وحدها (`n1`/`c1`). */
  n?: number
  c?: number
  n1?: number
  c1?: number
}

export async function fetchInsights(excludeAdmins: boolean): Promise<Insights> {
  const { data, error } = await supabase.rpc('admin_insights', { p_exclude_admins: excludeAdmins })
  if (error) throw new Error(translate(error.message))
  return data as Insights
}

/** قسم «اللاعبون والشراء» — `admin_players`، والتعريفات في هجرته `20261225230000`. */
export interface PlayersInsights {
  /** كلُّ رقمٍ عددُ حسابات. */
  funnel: { accounts: number; played: number; finished: number; again: number; tried: number; paid: number }
  /** ماي فاتورة وحدها؛ ‏kwd ما دُفع فعلاً. */
  packs: { games: number; tries: number; paid: number; kwd: number }[]
  stuck_total: number
  /** حاولوا ولم يدفعوا بعدها، الأحدث أوّلاً (50 على الأكثر)؛ الباقة والمبلغ لآخر محاولة. */
  stuck: { email: string | null; tries: number; games: number; amount: number; last: string }[]
  balance: { out_unpaid: number; never_played: number; idle: number; active: number }
  /** آخر ثمانية أسابيع تسجيل، الأحدث أوّلاً. */
  weeks: { week: string; accounts: number; played: number; back: number; paid: number }[]
}

export async function fetchPlayersInsights(excludeAdmins: boolean): Promise<PlayersInsights> {
  const { data, error } = await supabase.rpc('admin_players', { p_exclude_admins: excludeAdmins })
  if (error) throw new Error(translate(error.message))
  return data as PlayersInsights
}

/** سطرٌ من `backup.runs` — تكتبه المهمّة الليليّة بعد كلّ تشغيل. */
export interface BackupRun {
  id: number
  at: string
  ok: boolean
  file: string | null
  size_bytes: number | null
  tables: Record<string, number> | null
  images_total: number | null
  images_new: number | null
  run_url: string | null
}

export async function fetchBackups(): Promise<BackupRun[]> {
  const { data, error } = await supabase.rpc('admin_backups')
  if (error) throw new Error(translate(error.message))
  return (data ?? []) as BackupRun[]
}

/* أخطاء القاعدة إنجليزيّة بطبعها، واللوحة عربيّة كبقيّة التطبيق. */
const ERRORS: Record<string, string> = {
  draft_decided: 'هذه المسوّدة بُتّ فيها — أعد فتح الدفعة',
  same_level: 'السؤال على هذا المستوى أصلاً — استبعده إن لم ترد نقله',
  not_admin: 'هذا الحساب ليس مديراً',
  not_super: 'هذا الفعل للمدير العامّ وحده',
  cannot_change_self: 'لا تغيّر دورَ نفسك — اطلبه من مديرٍ عامّ آخر',
  bad_role: 'الدور: مدير عامّ أو محرّر أسئلة',
  bad_balance: 'الرصيد رقم صحيح لا يقلّ عن صفر',
  no_such_user: 'لا حساب بهذا المعرّف',
  code_too_short: 'الكود ثلاثة أحرف فأكثر',
  bad_games: 'عدد الألعاب واحد فأكثر',
  bad_percent: 'نسبة الخصم من 1 إلى 90',
  code_exists: 'هذا الكود موجود',
  bad_prefix: 'بداية الكود: من 2 إلى 12 حرفاً إنجليزيّاً أو رقماً',
  no_batch_owner: 'اكتب اسم الشركة',
  bad_partner_name: 'اسم الشركة: حتى 60 حرفاً',
  bad_logo: 'رابط الشعار غير صالح — ارفعه من جديد',
  bad_batch_count: 'عدد الأكواد من 1 إلى 2000',
  no_such_batch: 'هذه الدفعة غير موجودة',
  code_not_found: 'هذا الكود غير موجود',
  bad_status: 'حالة غير معروفة',
  empty_question: 'السؤال والإجابة لا يكونان فارغين',
  no_category: 'اختر تصنيفاً',
  bad_level: 'المستوى: سهل أو متوسط أو صعب',
  no_such_question: 'لا تعديل محفوظاً لهذا السؤال',
  name_too_short: 'الاسم حرفان فأكثر',
  category_exists: 'هذه الفئة موجودة',
  category_in_use: 'الفئة تحمل أسئلة — انقلها أو احذفها أوّلاً',
  no_such_category: 'لا فئة بهذا الاسم',
  shipped_category: 'فئة مشحونة مع التطبيق — اسمها في الحزمة، فتسميتها بإصدارٍ لا من هنا',
  group_exists: 'هذا التصنيف موجود',
  no_such_group: 'لا تصنيف بهذا الاسم',
  bad_payload: 'صيغة الدفعة غير صالحة',
  too_many_rows: 'الرزمة فوق ألف صفّ',
  unknown_category: 'فئة الدفعة غير موجودة — أنشئها أوّلاً',
  bad_key: 'مفتاح الطريق غير صالح أو منتهٍ',
  daily_limit: 'تجاوزت الدفعة سقف اليوم لهذا المفتاح',
  bank_incomplete: 'البنك في القاعدة ناقص — خليّة تحت الحدّ. أكمل الزرع أوّلاً',
  cell_floor: 'لا يمكن — تبقى الخليّة تحت عشرين سؤالاً. أفرِغها كلَّها أو أبقِ عشرين',
}

function translate(msg: string): string {
  for (const [key, ar] of Object.entries(ERRORS)) if (msg.includes(key)) return ar
  return msg
}

/* ===================== الأسئلة — التعديل والإضافة ===================== */

export interface AdminQuestionEdit {
  question_id: string
  category: string
  level: string
  topic: string | null
  question: string
  answer: string
  image: string | null
  /** صورةُ الإجابة — تظهر في الكشف لا في السؤال. */
  answer_image: string | null
  /** رابط مقطع السؤال — قد يغيب: قاعدةٌ لم تُرقَّ بعد. */
  clip?: string | null
  /** رابط فيديو الإجابة — قد يغيب كذلك. */
  answer_clip?: string | null
  family: string | null
  origin: 'bank' | 'override' | 'new'
  updated_at: string
}

/**
 * صفوفُ الأسئلة في القاعدة.
 *
 * **قيمةٌ واحدة لا صفوف.** الدالّة كانت تُرجع صفوفاً، وPostgREST يقصّها
 * عند ألف — فبعد نقل البنك رأت اللوحة ١٠٠٠ من ٢٢١١ وبدا الزرعُ ناقصاً
 * (`20260905180000_admin_questions_jsonb.sql`). ولا حدَّ على حجم قيمة jsonb.
 */
export async function listQuestionEdits(): Promise<AdminQuestionEdit[]> {
  const { data, error } = await supabase.rpc('admin_questions')
  if (error) throw error
  return (data ?? []) as AdminQuestionEdit[]
}

export interface QuestionInput {
  id?: string | null
  category: string
  level: string
  topic?: string | null
  question: string
  answer: string
  image?: string | null
  answerImage?: string | null
  clip?: string | null
  /** بلا ذكرٍ = يبقى القائم؛ و`null` = إزالة. */
  answerClip?: string | null
}

/** معرّف فارغ = سؤال جديد يُولَّد له `ADM####`. يُرجع المعرّف. */
export async function saveQuestion(q: QuestionInput): Promise<string> {
  const { data, error } = await supabase.rpc('admin_save_question', {
    p_id: q.id ?? null,
    p_category: q.category,
    p_level: q.level,
    p_topic: q.topic ?? null,
    p_question: q.question,
    p_answer: q.answer,
    p_image: q.image ?? null,
    p_answer_image: q.answerImage ?? null,
    /* بلا مقطع لا يُذكر الوسيط: فالحفظ يعمل على قاعدةٍ لم تُرقَّ بعد. */
    ...(q.clip ? { p_clip: q.clip } : {}),
    /* القاعدة تقرأ الفارغ إزالةً، وغيابَ الوسيط إبقاءً. */
    ...(q.answerClip === undefined ? {} : { p_answer_clip: q.answerClip ?? '' }),
  })
  if (error) throw new Error(translate(error.message))
  return data as string
}

/**
 * حذف صفّ الطبقة.
 *
 * قبل نقل البنك: تراجعٌ إلى الأصل المشحون لسؤال البنك، ومحوٌ للمضاف.
 * بعده: محوٌ حقيقيّ للجميع — وتردّه القاعدة إن أنزل خليّةً تحت الحدّ.
 */
export async function deleteQuestionEdit(id: string): Promise<'bank' | 'override' | 'new'> {
  const { data, error } = await supabase.rpc('admin_delete_question', { p_id: id })
  if (error) throw new Error(translate(error.message))
  return data as 'bank' | 'override' | 'new'
}

/* ============================== الفئات ============================== */

export interface CategoryRow {
  name: string
  art_url: string | null
  /** false = صفٌّ لا يحمل إلّا صورةً بديلة لفئةٍ مشحونة، فلا يزيد في القائمة. */
  is_extra: boolean
  /** التصنيف الذي تنتمي إليه — `null` = بلا مظلّة. قد يغيب: قاعدةٌ لم تُرقَّ بعد. */
  group_name?: string | null
  group_sort?: number | null
  /** مستبعَدة من اللوح مؤقّتاً — أسئلتها باقية. قد يغيب: قاعدةٌ لم تُرقَّ بعد. */
  hidden?: boolean
  /** موضعها داخل تصنيفها (من 1)؛ `null` = لم تُرتَّب. قد يغيب: قاعدةٌ لم تُرقَّ بعد. */
  sort?: number | null
  /** نبذة (i) وسؤالها المثال وجوابه — `null` = لا علامة. قد تغيب: قاعدةٌ لم تُرقَّ بعد. */
  info_brief?: string | null
  info_q?: string | null
  info_a?: string | null
}

/* ============================= التصنيفات ============================= */
/**
 * التصنيف مظلّةٌ فوق الفئة — «رياضة» يضمّ «كأس العالم» و«الدوري الإنجليزي»
 * (قرار علي ١٠ سبتمبر ٢٠٢٦). لا يُلعب ولا يُسحب منه، وأثرُه في شاشة الإعداد
 * وحدها: عناوينُ فوق شبكةٍ صارت أربعين بطاقة.
 *
 * **ويُعاد تسميته بخلاف الفئة**: اسمُ الفئة مكتوبٌ في كل سؤال، واسمُ
 * التصنيف في عمودٍ واحد ينقله المفتاحُ الأجنبيّ معه.
 */
export interface GroupRow {
  name: string
  sort: number
  /** عدد الفئات تحته — يُحسب في اللوحة من صفوف الفئات لا من القاعدة. */
  count?: number
}

/**
 * قائمة التصنيفات كلّها — **بما فيها الفارغ الذي لم تدخله فئةٌ بعد**، ولذلك
 * تُقرأ من الجدول لا من `extra_categories`: تلك تعرف التصنيف من فئةٍ تحمله،
 * فتصنيفٌ أُنشئ للتوّ لا أثر له فيها.
 *
 * وقراءةٌ مباشرة لا دالّة: الحارس سياسةُ RLS («يقرأ المديرُ الكلّ»)، وهذا
 * الجدولُ الوحيد الذي لا يقرؤه إلّا اللوحة.
 */
export async function listGroups(): Promise<GroupRow[]> {
  const { data, error } = await supabase
    .from('category_groups')
    .select('name, sort')
    .order('sort')
    .order('name')
  if (error) throw new Error(translate(error.message))
  return (data ?? []) as GroupRow[]
}

export async function addGroup(name: string): Promise<string> {
  const { data, error } = await supabase.rpc('admin_add_group', { p_name: name })
  if (error) throw new Error(translate(error.message))
  return data as string
}

export async function renameGroup(oldName: string, newName: string): Promise<string> {
  const { data, error } = await supabase.rpc('admin_rename_group', {
    p_old: oldName,
    p_new: newName,
  })
  if (error) throw new Error(translate(error.message))
  return data as string
}

/** الفئات تحته تخرج من مظلّتها ولا تُحذف — ولذلك لا يشترط أن يكون فارغاً. */
export async function deleteGroup(name: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_group', { p_name: name })
  if (error) throw new Error(translate(error.message))
}

/** الترتيب يُرسَل كاملاً — انظر `admin_reorder_groups`. */
export async function reorderGroups(names: string[]): Promise<void> {
  const { error } = await supabase.rpc('admin_reorder_groups', { p_names: names })
  if (error) throw new Error(translate(error.message))
}

/**
 * ترتيب فئات تصنيفٍ واحد — يُرسَل كاملاً كـ`reorderGroups` (انظر
 * `admin_reorder_categories`). والمشحونة التي لا صفّ لها يُنشأ صفُّها هناك.
 */
export async function reorderCategories(names: string[]): Promise<void> {
  const { error } = await supabase.rpc('admin_reorder_categories', { p_names: names })
  if (error) throw new Error(translate(error.message))
}

/** `null` يُخرج الفئة من مظلّتها فتقع في قسم «بلا تصنيف» آخرَ الإعداد. */
export async function setCategoryGroup(cat: string, group: string | null): Promise<void> {
  const { error } = await supabase.rpc('admin_set_category_group', {
    p_name: cat,
    p_group: group,
  })
  if (error) throw new Error(translate(error.message))
}

/**
 * استبعادُ فئةٍ من اللوح مؤقّتاً أو إعادتُها — علمٌ لا حذف: أسئلتُها في
 * مكانها، وتغيب عن اختيار الإعداد وعن الديربي والحق ما تلحق حتى يُرفع العلم.
 */
export async function setCategoryHidden(cat: string, hidden: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_set_category_hidden', {
    p_name: cat,
    p_hidden: hidden,
  })
  if (error) throw new Error(translate(error.message))
}

/**
 * إعادة تسمية فئةٍ مضافة — تمسّ أسئلتها ومسوّداتها معاً في القاعدة. الفئة
 * المشحونة تُردّ بسببها (`shipped_category`): اسمها في الحزمة.
 */
export async function renameCategory(oldName: string, newName: string): Promise<string> {
  const { data, error } = await supabase.rpc('admin_rename_category', {
    p_old: oldName,
    p_new: newName,
  })
  if (error) throw new Error(translate(error.message))
  return data as string
}

/** صفوف جدول الفئات: المضافة، وصفوف الصور البديلة لفئات البنك. */
export async function listCategoryRows(): Promise<CategoryRow[]> {
  const { data, error } = await supabase.rpc('extra_categories')
  if (error) throw error
  return (data ?? []) as CategoryRow[]
}

/** أسماء الفئات المضافة وحدها — لقائمة التصنيف في نموذج السؤال. */
export async function listExtraCategories(): Promise<string[]> {
  return (await listCategoryRows()).filter((r) => r.is_extra !== false).map((r) => r.name)
}

/** نبذة الفئة وسؤالها المثال — النصّ الفارغ يُحفظ `null` فتسقط علامة (i). */
export async function saveCategoryInfo(name: string, brief: string, q: string, a: string): Promise<void> {
  const { error } = await supabase.rpc('admin_set_category_info', {
    p_name: name,
    p_brief: brief,
    p_q: q,
    p_a: a,
  })
  if (error) throw new Error(translate(error.message))
}

/* ===================== نافذة «فئة جديدة» ===================== */

/** الصفّ كما يقرؤه التطبيق، ومعه `art_url` الخاصّة (null = صورة الفئة). */
export type AdminNews = import('../components/NewCategoryNews').News & { art_url: string | null }

export async function loadAdminNews(): Promise<AdminNews | null> {
  const { data, error } = await supabase.rpc('current_news')
  if (error) throw new Error(translate(error.message))
  return data as AdminNews | null
}

export async function saveNews(n: {
  active: boolean
  category: string
  art: string | null
  name: string
  logo: string | null
  url: string
}): Promise<string> {
  const { data, error } = await supabase.rpc('admin_set_news', {
    p_active: n.active,
    p_category: n.category,
    p_art_url: n.art,
    p_sponsor_name: n.name,
    p_sponsor_logo: n.logo,
    p_sponsor_url: n.url,
  })
  if (error) throw new Error(error.hint || translate(error.message))
  return data as string
}

/** تعيين صورة فئة — `null` يعيدها إلى صورتها المشحونة. */
export async function saveCategoryArt(name: string, url: string | null): Promise<void> {
  const { error } = await supabase.rpc('admin_set_category_art', { p_name: name, p_url: url })
  if (error) throw new Error(translate(error.message))
}

export async function addCategory(name: string): Promise<string> {
  const { data, error } = await supabase.rpc('admin_add_category', { p_name: name })
  if (error) throw new Error(translate(error.message))
  return data as string
}

/** يُرفض ما دامت الفئة تحمل أسئلة — وإلّا ضاعت أسئلتها بلا عجلةٍ تصل إليها. */
export async function deleteCategory(name: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_category', { p_name: name })
  if (error) throw new Error(translate(error.message))
}

/**
 * رفع دفعة أسئلة — تُقسَّم إلى رزم.
 *
 * كل رزمة معاملةٌ واحدة في القاعدة، ورزمةٌ من ثلاثمئة صفٍّ حمولةُ طلبٍ
 * معقولة. والألف حدُّ الدالّة نفسها، فالتقسيم هنا يحفظ الحدّ ويجعل شريط
 * التقدّم يتحرّك بدل أن يقف على ملفّ من ألفٍ وخمسمئة.
 */
export async function importQuestions(
  rows: ImportRow[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ added: number; updated: number; skipped: number }> {
  const CHUNK = 300
  let added = 0
  let updated = 0
  /* ما تخطّاه الخادم لأنّ نصّه موجود أصلاً — رزمةٌ نجحت ثمّ أُعيد الملفّ
     كلّه بعد انقطاع، فلا تُضاف أسئلتها ثانيةً. */
  let skipped = 0

  for (let i = 0; i < rows.length; i += CHUNK) {
    /* اسمُ الحقل على السلك اسمُ العمود (`answer_image`) لا اسمُه في الشيفرة:
       الدالّة تقرأ `r ->> 'answer_image'`، وصمتُ jsonb عن مفتاحٍ لا يعرفه
       كان سيمحو وجهَ الإجابة في كلّ صفٍّ يمرّ برفع ملفّ. */
    const slice = rows.slice(i, i + CHUNK).map(({ answerImage, ...r }) => ({
      ...r,
      answer_image: answerImage,
    }))
    const { data, error } = await supabase.rpc('admin_import_questions', { p_rows: slice })
    if (error) throw new Error(translate(error.message))
    const res = data as { added: number; updated: number; skipped?: number }
    added += res.added
    updated += res.updated
    skipped += res.skipped ?? 0
    onProgress?.(Math.min(i + CHUNK, rows.length), rows.length)
  }

  return { added, updated, skipped }
}

/**
 * حذفُ جملةٍ في معاملةٍ واحدة — إمّا كلُّها أو لا شيء.
 *
 * كان الحكم يحذف صفّاً صفّاً، فيقيس حارسُ الخليّة كلَّ حذفٍ وحده ولا يرى
 * أنّ الحكم يفرغ الخليّة كلّها: يقف عند عشرين ويردّ ما بعده. وحذفُ فئة
 * «سيارات» توقّف فعلاً عند ستّين — عشرين في كل مستوى.
 *
 * وهنا تُقاس الخلايا على حالتها النهائية بعد الحذف كلِّه، فالإفراغ يمرّ
 * (الفئة تخرج من اللعب ولا تُكسر) والنحافةُ تُردّ. ومئة نداءٍ متتابع صارت
 * نداءً واحداً.
 */
export async function deleteQuestions(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0
  const { data, error } = await supabase.rpc('admin_delete_questions', { p_ids: ids })
  if (error) throw new Error(translate(error.message))
  return (data as { deleted: number }).deleted
}

/* ===================== نقل البنك إلى القاعدة ===================== */
/**
 * البنك كان ملفّاً في التطبيق، فصار صفوفاً في القاعدة (قرار علي ٥ سبتمبر
 * ٢٠٢٦). والنقل من هنا لا من محرّر SQL: اللوحة تحمل البنك في المتصفّح
 * أصلاً وهي مسجَّلةُ الدخول مديراً — فلا يُنسخ ستّمئة كيلوبايت بيدٍ، ولا
 * يُطلب مفتاحٌ يتجاوز حرّاس القاعدة.
 *
 * وخطوتان لا واحدة: `seedBank` تزرع، و`setBankMode` تقلب المفتاح — ولا
 * تقلبه القاعدة إلّا بعد أن تتأكّد أنّ كل خليّة بلغت حدّها.
 */

export interface SeedRow {
  id: string
  category: string
  level: string
  topic: string
  question: string
  answer: string
  image: string | null
  answer_image: string | null
  family: string | null
}

/** هل القاعدة هي مرجع الأسئلة الآن؟ */
export async function bankMode(): Promise<boolean> {
  const { data, error } = await supabase.rpc('bank_mode')
  if (error) throw new Error(translate(error.message))
  return data === true
}

/** الخلايا التي لم تبلغ حدّها — سببُ رفض قلب المفتاح، معروضاً لا مخفيّاً. */
export async function bankFloorBreaches(): Promise<
  { category: string; level: string; n: number; floor: number }[]
> {
  const { data, error } = await supabase.rpc('bank_floor_breaches')
  if (error) throw new Error(translate(error.message))
  return (data ?? []) as { category: string; level: string; n: number; floor: number }[]
}

/**
 * زرعُ البنك — **لا يمسّ صفّاً قائماً**. فما عدّلتَه من اللوحة قبل النقل
 * يبقى كما عدّلته، وتشغيلُ الزرع مرّتين يُكمل ما نقص ولا يكرّر.
 */
export async function seedBank(
  rows: SeedRow[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ inserted: number; total: number }> {
  const CHUNK = 300
  let inserted = 0
  let total = 0

  for (let i = 0; i < rows.length; i += CHUNK) {
    const { data, error } = await supabase.rpc('admin_seed_bank', {
      p_rows: rows.slice(i, i + CHUNK),
    })
    if (error) throw new Error(translate(error.message))
    const res = data as { inserted: number; total: number }
    inserted += res.inserted
    total = res.total
    onProgress?.(Math.min(i + CHUNK, rows.length), rows.length)
  }

  return { inserted, total }
}

/**
 * قلبُ المرجع.
 *
 * `expect` = عدد أسئلة ملفّ التطبيق. القاعدة تعدّ صفوفها وتردّ القلبَ إن
 * كانت أقلّ — فزرعٌ انقطع في منتصفه لا يصير مرجعاً. والإطفاء رجوعٌ آمن
 * فلا يُفحص.
 */
export async function setBankMode(on: boolean, expect = 0): Promise<number> {
  const { data, error } = await supabase.rpc('admin_set_bank_mode', {
    p_on: on,
    p_expect: expect,
  })
  if (error) throw new Error(translate(error.message))
  return (data as { total: number }).total
}

/* ============================ المسوّدات ============================ */
/**
 * اقتراحات أسئلة كتبها طريقٌ خارجيّ بمفتاحه، تنتظر اعتماد المدير.
 *
 * **لا تمسّ البنك حتى تُعتمد.** الطريق يكتب هنا وحده — لا حذف ولا تعديل
 * سؤالٍ قائم — والاعتماد بيد المدير هو ما ينقلها إلى `question_overrides`.
 * فخطأٌ في المسوّدة يراه المدير قبل أن يراه المجلس.
 */
export interface DraftBatch {
  batch: string
  source: string
  status: 'pending' | 'approved' | 'rejected'
  n: number
  categories: string
  created_at: string
  easy: number
  medium: number
  hard: number
  /** ما لم يُبتّ فيه بعدُ، وما استُبعد منه — يظهران معاً فيُعرف ما سيُعتمد. */
  pending?: number
  rejected?: number
  /** فئةٌ من فئات الدفعة لم تُنشأ بعد — الاعتماد يُردّ حتى تُنشأ. */
  missing_category: boolean
  /** كم في الدفعة من «نقل مستوى» (١٨ أكتوبر ٢٠٢٦). قد يغيب: قاعدةٌ لم تُرقَّ. */
  moves?: number
}

export interface DraftRow {
  id: number
  category: string
  level: Level
  topic: string | null
  question: string
  answer: string
  /* صورةُ السؤال وصورةُ الإجابة — تُعرضان في اللسان كي يُقرَّر بهما لا بالنصّ
     وحده (بوسترات «ولا كلمة»، ٢٠ سبتمبر ٢٠٢٦). */
  image?: string | null
  answer_image?: string | null
  status: string
  question_id: string | null
  /** **نقلُ مستوى** لا سؤالٌ جديد: معرّف السؤال القائم، ومستواه لحظةَ الإرسال.
      الاعتماد يغيّر المستوى وحده، ولا ينقل إن تغيّر المستوى بعد الإرسال. */
  move_of?: string | null
  from_level?: Level | null
  /** سطرٌ يشرح الاقتراح — لا يدخل البنك. */
  note?: string | null
}

export async function listDraftBatches(): Promise<DraftBatch[]> {
  const { data, error } = await supabase.rpc('admin_draft_batches')
  if (error) throw new Error(translate(error.message))
  return (data ?? []) as DraftBatch[]
}

export async function listDraftRows(batch: string): Promise<DraftRow[]> {
  const { data, error } = await supabase.rpc('admin_draft_rows', { p_batch: batch })
  if (error) throw new Error(translate(error.message))
  return (data ?? []) as DraftRow[]
}

/** يعتمد الدفعة كلّها: الجديد يُضاف إلى البنك وما تكرّر نصُّه يُتخطّى، ونقلُ
    المستوى يُطبَّق ما بقي السؤال على مستواه وإلّا تُخطّي. */
export async function approveDrafts(
  batch: string,
): Promise<{ added: number; moved: number; skipped: number }> {
  const { data, error } = await supabase.rpc('admin_approve_drafts', { p_batch: batch })
  if (error) throw new Error(translate(error.message))
  const r = data as { added: number; moved?: number; skipped: number }
  return { ...r, moved: r.moved ?? 0 }
}

/**
 * **استبعادُ مسوّداتٍ بعينها قبل اعتماد الدفعة** (طلب علي ١١ سبتمبر ٢٠٢٦).
 *
 * لا فعلٌ ثالث: المستبعَد **مرفوضٌ** كغيره، و`admin_approve_drafts` تمرّ
 * على المعلَّق وحده — فيخرج من طريقها بطبعه، ويُعتمد ما بقي.
 */
export async function rejectDraftRows(ids: number[]): Promise<number> {
  const { data, error } = await supabase.rpc('admin_reject_draft_rows', { p_ids: ids })
  if (error) throw new Error(translate(error.message))
  return data as number
}

/** يغيّر مستوى مسوّدةٍ معلَّقة قبل اعتمادها (طلب علي ١٩ ديسمبر ٢٠٢٦). */
export async function setDraftLevel(id: number, level: Level): Promise<void> {
  const { error } = await supabase.rpc('admin_set_draft_level', { p_id: id, p_level: level })
  if (error) throw new Error(translate(error.message))
}

export async function rejectDrafts(batch: string): Promise<number> {
  const { data, error } = await supabase.rpc('admin_reject_drafts', { p_batch: batch })
  if (error) throw new Error(translate(error.message))
  return data as number
}
