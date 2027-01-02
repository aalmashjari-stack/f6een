import { supabase } from './supabase'
import { currentUserId } from './auth'
import type { StoredState } from '../game/session'
import { readScoped, removeScoped, writeScoped } from '../game/session'

/**
 * الرصيد والجلسات — SPEC القسمان ٣ و٩.
 *
 * **الخصم عند إنشاء الجلسة لا عند إتمامها.** والقاعدة كلّها مفروضة في
 * `start_session` داخل القاعدة لا هنا: هذا الملفّ ينادي ويترجم، ولا يقرّر.
 * لو وُضع الفحص هنا لكفى تعديلُ نداءٍ في المتصفّح لتخطّيه — ولهذا لا سياسة
 * كتابة على `profiles` أصلاً، ولا سياسة إضافة على `sessions`.
 */

/** الرصيد الحالي. `null` لا تعني صفراً بل «لم يُقرأ بعد» — والفرق يقرّر هل يُمنع البدء. */
export async function fetchBalance(): Promise<number> {
  const { data, error } = await supabase
    .from('profiles')
    .select('games_balance')
    .eq('id', await currentUserId())
    .single()
  if (error) throw error
  return data.games_balance as number
}

export interface ServerSession {
  id: string
  state: StoredState
}

/**
 * الجلسة المفتوحة إن وُجدت — نافذة الاستكمال عبر الأجهزة.
 *
 * الحفظ المحلّي يكفي على الجهاز نفسه، وهذه للحالة التي لا يغطّيها: جهاز آخر،
 * أو متصفّح مُسِح تخزينه. بدونها يجد اللاعب لعبةً مخصومة لا يصل إليها،
 * وجلستُه المفتوحة تمنعه من بدء غيرها (فهرس «مفتوحة واحدة لكل حساب»).
 */
export async function fetchOpenSession(): Promise<ServerSession | null> {
  const { data, error } = await supabase
    .from('sessions')
    .select('id, state')
    .eq('user_id', await currentUserId())
    .eq('status', 'open')
    .maybeSingle()
  if (error) throw error
  return data ? { id: data.id as string, state: data.state as StoredState } : null
}

/** يُرفع حين يردّ `start_session` بـ`no_balance` — ليفرزه النداء عن أعطال الشبكة. */
export class NoBalanceError extends Error {
  constructor() {
    super('no_balance')
    this.name = 'NoBalanceError'
  }
}

/**
 * بدء جلسة: استئنافٌ بلا خصم إن كانت هناك مفتوحة، وإلّا خصمُ لعبةٍ وإنشاء.
 *
 * القرار كلّه في القاعدة، والحالة المعادة قد لا تكون التي أُرسلت — فمن بدأ
 * جلسةً على جهاز ونسيها يستأنفها هنا بدل أن يُخصم مرّتين.
 */
export async function startSession(state: StoredState): Promise<ServerSession> {
  const { data, error } = await supabase.rpc('start_session', { initial_state: state })
  if (error) {
    if (error.message.includes('no_balance')) throw new NoBalanceError()
    throw error
  }
  return { id: data.id as string, state: data.state as StoredState }
}

/**
 * حفظ لقطة الحالة على الخادم.
 *
 * الحفظ المحلّي هو الأساس وهذا فوقه، فالفشل هنا يُبتلع عند النداء: لعبةٌ
 * قائمة لا تتوقّف لأنّ الشبكة انقطعت.
 */
export async function saveSessionState(id: string, state: StoredState): Promise<void> {
  const { error } = await supabase
    .from('sessions')
    .update({ state, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}

/**
 * إغلاق الجلسة — وهو ما يُطلق الحساب ليبدأ التالية.
 *
 * بدونه تبقى الجلسة مفتوحة أبداً، فيردّ `start_session` نفسَها في كل مرّة
 * ولا يبدأ اللاعب لعبةً جديدة ولو دفع. ولقطة الحالة تُكتب مع الإغلاق في
 * طلبٍ واحد كي لا تضيع نتيجة الختام في مؤقّت الحفظ المؤجَّل.
 *
 * و`abandoned` لا تُعيد الرصيد: «الخصم عند الإنشاء لا عند الإتمام» (SPEC ٣).
 */
export async function closeSession(
  id: string,
  status: 'finished' | 'abandoned',
  state?: StoredState,
): Promise<void> {
  const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() }
  if (state) patch.state = state
  const { error } = await supabase.from('sessions').update(patch).eq('id', id)
  if (error) throw error
}

/* ======================= الإغلاق المعلَّق ======================= */
const PENDING_CLOSE_KEY = 'f6een.pendingClose'

export interface PendingClose {
  id: string
  status: 'finished' | 'abandoned'
  state?: StoredState
}

/**
 * إغلاقٌ لا يضيع بانقطاع الشبكة.
 *
 * كان الختام يمحو معرّف الجلسة قبل أن يردّ الخادم، ويبتلع الفشل بحجّة أنّ
 * الرصيد لا يُمسّ. والرصيد فعلاً لا يُمسّ، لكنّ الخادم يبقى على لقطةٍ
 * **سابقة للختام** — آخر حفظٍ مؤجَّل — فيستأنفها التشغيلُ التالي ويعيد
 * المجلس إلى الجولة الأخيرة من لعبةٍ انتهت (تدقيق ٦ سبتمبر ٢٠٢٦).
 *
 * فتُكتب نيّة الإغلاق محلّياً **قبل** الطلب وتُمحى بعد نجاحه: ما بينهما
 * انقطاعٌ تعالجه `flushPendingClose` عند الإقلاع التالي، وحتى تُعالَج
 * يعرف التطبيق أنّ تلك الجلسة منتهية فلا يستأنفها (انظر `pendingClose`).
 */
export async function closeSessionDurably(
  id: string,
  status: 'finished' | 'abandoned',
  state?: StoredState,
): Promise<void> {
  const pending: PendingClose = { id, status, state }
  writeScoped(PENDING_CLOSE_KEY, JSON.stringify(pending))
  await closeSession(id, status, state)
  clearPendingClose(id)
}

/* الخانة واحدة: إغلاقٌ بطيء لجلسةٍ سابقة يصل بعد أن كُتب فيها إغلاقُ جلسةٍ
   أحدث — فلا يمحو إلّا ما كتبه هو، وإلّا ضاع الأحدث وبقيت جلسته مفتوحة
   على الخادم تُستأنف في البدء التالي (مراجعة ٢٥ سبتمبر ٢٠٢٦). */
function clearPendingClose(id: string): void {
  if (pendingClose()?.id === id) removeScoped(PENDING_CLOSE_KEY)
}

/** الإغلاق الذي لم يبلغ الخادم بعد، إن وُجد. */
export function pendingClose(): PendingClose | null {
  try {
    const raw = readScoped(PENDING_CLOSE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as PendingClose
    return typeof p.id === 'string' && (p.status === 'finished' || p.status === 'abandoned') ? p : null
  } catch {
    return null
  }
}

/** يعيد محاولة الإغلاق المعلَّق. الفشل يبقيه معلَّقاً إلى المرّة القادمة. */
export async function flushPendingClose(): Promise<void> {
  const p = pendingClose()
  if (!p) return
  await closeSession(p.id, p.status, p.state)
  clearPendingClose(p.id)
}

/* رسائل أخطاء `redeem_gift_code` — تُترجَم هنا لا تُعرض خاماً: اللاعب لا
   يفهم `code_exhausted`، ونصُّ القاعدة إنجليزيّ بطبعه. */
const GIFT_ERRORS: Record<string, string> = {
  code_not_found: 'هذا الكود غير موجود',
  code_expired: 'انتهت صلاحية هذا الكود',
  code_exhausted: 'اكتمل عدد إضافات هذا الكود',
  code_already_used: 'أضفت هذا الكود من قبل',
  too_many_attempts: 'محاولات كثيرة اليوم — جرّب غداً',
  discount_better: 'عندك خصم أكبر أو مثله — يبقى لشرائك القادم',
  not_authenticated: 'ادخل بحسابك أوّلاً',
}

/**
 * إضافة كود هدية — يُرجع عدد الألعاب الممنوحة.
 *
 * الخادم يعيد `{games}` أو `{error}` لا استثناءً (منذ ٢٥ سبتمبر ٢٠٢٦): الفشل
 * بـ`raise` كان يردّ معه تسجيلَ المحاولة، والحدّ اليوميّ (خمس) يحتاجه.
 */
export async function redeemGiftCode(code: string): Promise<{ games: number } | { percent: number }> {
  const { data, error } = await supabase.rpc('redeem_gift_code', { p_code: code.trim() })
  if (error) throw error
  const r = (data ?? {}) as { games?: number; percent?: number; error?: string }
  if (r.error) throw new Error(GIFT_ERRORS[r.error] ?? 'تعذّرت الإضافة')
  /* كودُ خصمٍ في الخانة نفسها (قرار علي ١٣ ديسمبر ٢٠٢٦): يُحفظ للشراء القادم. */
  if (typeof r.percent === 'number') return { percent: r.percent }
  if (typeof r.games !== 'number') throw new Error('تعذّرت الإضافة')
  return { games: r.games }
}

/**
 * «لعبة» و«لعبتان» و«ألعاب» — العربية تُثنّي وتَجمع جمع قلّة، و«2 لعبة» ركيك
 * في شاشةٍ كلُّ نصّها عربيّ. والرقم يبقى لاتينياً كبقيّة أرقام الواجهة.
 */
export function gamesLabel(n: number): string {
  if (n <= 0) return 'لا شيء'
  if (n === 1) return 'لعبة واحدة'
  if (n === 2) return 'لعبتان'
  if (n >= 3 && n <= 10) return `${n} ألعاب`
  return `${n} لعبة`
}

/* ======================= صفحة الحساب — البيانات والألعاب ======================= */

/** بيانات صفّ الحساب. `createdAt` هو «عضو منذ» — تاريخ إنشاء الحساب لا أوّل لعبة. */
export interface Profile {
  balance: number
  createdAt: string
}

export async function fetchProfile(): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('games_balance, created_at')
    .eq('id', await currentUserId())
    .single()
  if (error) throw error
  return { balance: data.games_balance as number, createdAt: data.created_at as string }
}

export interface GameSummary {
  id: string
  status: 'open' | 'finished' | 'abandoned'
  createdAt: string
  /** بدأت برصيدٍ مشترى — وحدها تُعاد (قرار علي ١ ديسمبر ٢٠٢٦: «المجّانيّة لا تُعاد»). */
  paid: boolean
  /** أسماء الفريقين ونتيجتهما. `null` لجلسةٍ حُفظت بشكل حالةٍ لا يحمل الفرق. */
  teams: { name: string; score: number }[] | null
}

/**
 * ألعاب الحساب المشتراة المكتملة — الأحدث أوّلاً. وهي ما يُعاد (`replayable`)،
 * والمجّانيّة لا تُعرض ولا نتيجتها (قرار علي ٢٨ ديسمبر ٢٠٢٦).
 *
 * **لا يُقرأ عمود `state` كاملاً.** فيه طابور المرحلة الثالثة (أربعون سؤالاً
 * بنصوصها) وذاكرة الأسئلة (مئات المعرّفات)، فقراءته لثلاثين جلسة تنقل
 * ميغابايتات لعرض سطرٍ فيه اسمان ورقمان. المسار `state->teams` يقتطع في
 * القاعدة ما يُعرض وحده.
 *
 * **والاختيار في القاعدة لا بعد القراءة:** كان السقف يقصّ آخر خمسين لعبةً من
 * كلّ نوع ثمّ تُختار المشتراة منها، فتختفي مشتراةٌ سبقتها خمسون مجّانيّة أو
 * منسحبة. فصار السقف على المشتراة المكتملة وحدها.
 */
export async function fetchMyGames(limit = 50): Promise<GameSummary[]> {
  const { data, error } = await supabase
    .from('sessions')
    .select('id, status, created_at, paid, teams:state->teams')
    .eq('user_id', await currentUserId())
    /* الإعادات ليست ألعاباً: تُلعب من أصلها، ولا تُعرض صفّاً ثانياً له. */
    .is('replay_of', null)
    .eq('paid', true)
    .eq('status', 'finished')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []).map((r) => ({
    id: r.id as string,
    status: r.status as GameSummary['status'],
    createdAt: r.created_at as string,
    paid: r.paid === true,
    teams: Array.isArray(r.teams)
      ? (r.teams as { name: string; score: number }[]).map((t) => ({
          name: String(t?.name ?? ''),
          score: Number(t?.score ?? 0),
        }))
      : null,
  }))
}

/* ======================= إعادة اللعبة ======================= */

/** هل تُعاد هذه اللعبة؟ المشتراة المكتملة وحدها (علي ٢ ديسمبر ٢٠٢٦: «لاتظهر الالعاب
 *  المنسحبة فقط المكتملة التي يستطيع اللاعب ان يعيد لعبها»؛ كانت المنسحبة تُعاد قبله). */
export function replayable(g: GameSummary): boolean {
  return g.paid && g.status === 'finished'
}

/**
 * لقطات اللعبة وإعاداتها — الأصل أوّلاً ثمّ إعاداته بترتيب الزمن.
 *
 * الإعادة تُبنى منها كلّها لا من الأصل وحده (`mergePlayed`): ما سُحب جديداً
 * في إعادة منسحبةٍ يثبت مع اللعبة، فتأخذه الإعادة التالية نفسه.
 */
export async function fetchReplaySources(id: string): Promise<StoredState[]> {
  /* المعرّف يدخل نصَّ المرشّح: uuid وحده، فلا يُحقن فيه شرطٌ آخر. */
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('not_replayable')
  const { data, error } = await supabase
    .from('sessions')
    .select('id, state, replay_of, created_at')
    .eq('user_id', await currentUserId())
    .or(`id.eq.${id},replay_of.eq.${id}`)
    .order('created_at', { ascending: true })
  if (error) throw error
  const rows = data ?? []
  const origin = rows.find((r) => r.id === id)
  if (!origin) throw new Error('not_replayable')
  return [origin, ...rows.filter((r) => r.id !== id)].map((r) => r.state as StoredState)
}

/**
 * بدء الإعادة — بلا خصم. والقاعدة تتحقّق أنّ الأصل لصاحبه ومشترى ومنتهٍ،
 * وتردّ الجلسة المفتوحة إن وُجدت كما يفعل `start_session`.
 */
export async function startReplay(sourceId: string, state: StoredState): Promise<ServerSession> {
  const { data, error } = await supabase.rpc('start_replay', { p_source: sourceId, initial_state: state })
  if (error) {
    if (error.message.includes('not_replayable')) throw new Error('هذه اللعبة لا تُعاد')
    throw error
  }
  return { id: data.id as string, state: data.state as StoredState }
}
