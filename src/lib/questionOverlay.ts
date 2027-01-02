import { supabase } from './supabase'
import {
  setDerbyCategories,
  setDerbyEasyOnly,
  setExtraCategories,
  setQuestionOverlay,
  setHiddenCategories,
} from '../game/bank'
import { setCategoryArt } from '../components/categoryArt'
import { setCategoryInfo } from '../components/categoryInfo'
import { setCategoryGroups, setCategoryOrder } from '../components/categoryGroups'
import { LEVELS } from '../game/levels'
import { rowImage } from '../game/clips'
import type { Level, Question } from '../game/types'

/**
 * طبقة الأسئلة — ما عدّلته اللوحة أو أضافته فوق البنك المشحون.
 *
 * **نفس عقد قائمة المحجوز:** تُقرأ من التخزين المحلّي فوراً عند الإقلاع،
 * ثمّ تُحدَّث من الخادم في الخلفية. اللعبة تعمل بلا إنترنت (SPEC ٦)، فلا
 * ينتظر سحبُ سؤالٍ شبكةً — وأسوأ ما يقع بلا اتّصال أن يتأخّر تعديلُ سؤالٍ
 * جلسةً واحدة.
 */

const KEY = 'f6een.questionOverlay'
const CATS_KEY = 'f6een.extraCategories'

interface Row {
  question_id: string
  category: string
  level: string
  topic: string | null
  question: string
  answer: string
  image: string | null
  /** صورةٌ تظهر مع الإجابة لا مع السؤال. قد تغيب — قاعدةٌ لم تُرقَّ بعد. */
  answer_image?: string | null
  /** رابط مقطع السؤال. قد يغيب — قاعدةٌ لم تُرقَّ بعد. */
  clip?: string | null
  /** رابط فيديو الإجابة. قد يغيب كذلك. */
  answer_clip?: string | null
  /** الموضوع المصرَّح به — يمنع سؤالين جوابهما واحد في جلسة. قد يغيب. */
  family?: string | null
}

/** ما تُرجعه `question_bank()`: الوضع وصفوفه في نداءٍ واحد. */
interface BankPayload {
  mode: 'db' | 'overlay'
  rows: Row[]
  /** توقيعُ ما نُزّل — به يُعرف أنّ ما في التخزين لا يزال هو الأحدث. */
  sig?: string
}

/**
 * صفٌّ من القاعدة إلى سؤال. الصفّ الفاسد — ومنه مستوىً ليس في `levels.ts` —
 * يُطرح ولا يُسقط الطبقة كلّها.
 */
function toQuestion(r: Row): Question | null {
  if (!r?.question_id || !r.question || !r.answer) return null
  if (!LEVELS.includes(r.level as Level)) return null
  const image = rowImage(r)
  return {
    id: r.question_id,
    category: r.category,
    level: r.level as Level,
    topic: r.topic ?? '',
    question: r.question,
    answer: r.answer,
    ...(image ? { image } : {}),
    ...(r.answer_image ? { answerImage: r.answer_image } : {}),
    ...(r.clip ? { clip: r.clip } : {}),
    ...(r.answer_clip ? { answerClip: r.answer_clip } : {}),
    ...(r.family ? { family: r.family } : {}),
  }
}

/**
 * المخزون المحلّي شكلان: مصفوفةُ صفوفٍ (ما قبل ٥ سبتمبر ٢٠٢٦) وكائنٌ يحمل
 * الوضع معها. الشكل القديم يُقرأ ولا يُسقط الطبقة — من حدّث التطبيق ولم
 * يتّصل بعدُ يبقى لاعباً بما كان عنده.
 */
function loadLocal(): BankPayload {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { mode: 'overlay', rows: [] }
    const parsed = JSON.parse(raw) as Row[] | BankPayload
    if (Array.isArray(parsed)) return { mode: 'overlay', rows: parsed }
    return {
      mode: parsed.mode === 'db' ? 'db' : 'overlay',
      rows: parsed.rows ?? [],
      sig: parsed.sig,
    }
  } catch {
    return { mode: 'overlay', rows: [] }
  }
}

function apply(p: BankPayload) {
  setQuestionOverlay(
    p.rows.map(toQuestion).filter((q): q is Question => q !== null),
    p.mode,
  )
}

/** تُنادى عند الإقلاع قبل أي سحب — بلا شبكة. */
export function applyCachedOverlay() {
  apply(loadLocal())
}

/**
 * تُنادى بعد توفّر الجلسة.
 *
 * `question_bank()` تُرجع الوضع والصفوف معاً — لا نداءان قد يصل أحدهما
 * دون الآخر فيُقلب الوضعُ على صفوفٍ قديمة. وإن لم تكن الدالّة موجودة بعد
 * (قاعدةٌ لم تُرقَّ) نسقط إلى `question_overlay()` القديمة، وهي الوضع
 * `overlay` بطبعها.
 */
export async function syncOverlay(): Promise<void> {
  const cached = loadLocal()

  /**
   * التوقيع **قبل** الصفوف لا بعدها.
   *
   * لو قُرئ بعدها ثمّ عُدّل سؤالٌ بينهما، لخُتمت حمولةٌ قديمة بتوقيعٍ جديد —
   * فيطابق توقيعَ الخادم في كل إقلاعٍ بعده، ويتجمّد الجهاز على نسخةٍ قديمة
   * إلى الأبد. وقراءتُه أوّلاً تقلب الخطأ إلى جهته الآمنة: توقيعٌ أقدم من
   * صفوفه يعني تنزيلاً زائداً مرّةً واحدة، لا تجمّداً.
   *
   * وفشلُه لا يوقف شيئاً: نمضي إلى التنزيل الكامل بلا توقيع.
   */
  const sign = await supabase.rpc('bank_signature')
  const sig = !sign.error && sign.data ? JSON.stringify(sign.data) : undefined

  if (sig !== undefined && sig === cached.sig) {
    apply(cached)
    return
  }

  const bank = await supabase.rpc('question_bank')
  let payload: BankPayload

  if (bank.error) {
    /* السقوطُ إلى الدالّة القديمة **لغيابها وحده** (`PGRST202`: لا دالّة بهذا
       الاسم). أمّا مهلةٌ أو 5xx على حمولة الستّمئة كيلوبايت فتُرمى، ويبقى
       المخزّن: `question_overlay()` جدولٌ يقصّه PostgREST عند ألف صفّ وتفرض
       وضع `overlay` — ولو خُتمت بالتوقيع الصحيح لتجمّد الجهاز على ألف سؤالٍ
       عشوائيّ فوق الملفّ حتى يُعدَّل البنك. */
    if (bank.error.code !== 'PGRST202') throw bank.error
    const legacy = await supabase.rpc('question_overlay')
    if (legacy.error) throw legacy.error
    payload = { mode: 'overlay', rows: (legacy.data ?? []) as Row[] }
  } else {
    const d = bank.data as BankPayload | null
    payload = { mode: d?.mode === 'db' ? 'db' : 'overlay', rows: d?.rows ?? [] }
    /* التوقيعُ يُختم على حمولة `question_bank` وحدها — فالقديمة لا تُعفي
       الإقلاعَ التالي من المحاولة. */
    payload.sig = sig
  }

  try {
    localStorage.setItem(KEY, JSON.stringify(payload))
  } catch {
    /* تجاهل — الطبقة تُطبَّق في هذه الجلسة على أي حال. */
  }
  apply(payload)
}

/* ========================= الفئات المضافة ========================= */
/**
 * فئة أضافها المدير من اللوحة. لا تدخل العجلة إلّا حين تكتمل صفوف اللوح
 * كلُّها (`BOARD_LEVELS`) — الشرط في `playableCategories`، وهو الذي يمنع
 * لعبةً تسقط عند أوّل سؤالٍ «صعب» في فئةٍ ليس فيها صعب.
 */
interface CatRow {
  name: string
  art_url: string | null
  is_extra: boolean
  /** التصنيف الذي تنتمي إليه الفئة — مظلّةُ عرضٍ في الإعداد، انظر `categoryGroups`. */
  group_name?: string | null
  group_sort?: number | null
  /** تدخل مخزون الديربي (SPEC ٥) — من `categories.derby`. قد يغيب: قاعدةٌ لم تُرقَّ بعد. */
  derby?: boolean
  /** تدخله بسهلها وحده — من `categories.derby_easy_only`. قد يغيب كذلك. */
  derby_easy_only?: boolean
  /** مستبعَدة من اللوح مؤقّتاً — من `categories.hidden`. قد يغيب كذلك. */
  hidden?: boolean
  /** موضعها داخل تصنيفها — من `categories.sort`. null = لم تُرتَّب. قد يغيب كذلك. */
  sort?: number | null
  /** نبذة الفئة وسؤالها المثال — من `categories.info_*`. قد تغيب كذلك. */
  info_brief?: string | null
  info_q?: string | null
  info_a?: string | null
  info_image?: string | null
  info_answer_image?: string | null
}

function loadCats(): CatRow[] {
  try {
    const raw = localStorage.getItem(CATS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    /* الشكل القديم كان مصفوفة أسماء — تُقرأ ولا تُسقط الفئات بتحديث. */
    return Array.isArray(parsed)
      ? parsed.map((r) =>
          typeof r === 'string' ? { name: r, art_url: null, is_extra: true } : (r as CatRow),
        )
      : []
  } catch {
    return []
  }
}

function applyCats(rows: CatRow[]) {
  /* التصنيفات قبل الفئات: `setExtraCategories` هي التي تُخطر المشتركين
     (`notifyBank`)، فما وُضع بعدها لا تراه الشاشة إلّا في الإخطار التالي. */
  setCategoryGroups(
    Object.fromEntries(
      rows
        .filter((r) => r.group_name)
        .map((r) => [r.name, { name: r.group_name as string, sort: r.group_sort ?? 0 }]),
    ),
  )
  /* والترتيب داخل التصنيف قبل الفئات كذلك — للسبب نفسه. */
  setCategoryOrder(
    Object.fromEntries(rows.filter((r) => typeof r.sort === 'number').map((r) => [r.name, r.sort as number])),
  )
  /* فئات الديربي قبل الفئات كذلك — للسبب نفسه. */
  setDerbyCategories(rows.filter((r) => r.derby).map((r) => r.name))
  setDerbyEasyOnly(rows.filter((r) => r.derby_easy_only).map((r) => r.name))
  /* والمستبعَدة قبل الفئات كذلك. */
  setHiddenCategories(rows.filter((r) => r.hidden).map((r) => r.name))
  /* والنبذة قبل الفئات كذلك: علامة (i) تظهر بإخطار `setExtraCategories`. */
  setCategoryInfo(
    Object.fromEntries(
      rows
        .filter((r) => r.info_brief)
        .map((r) => [
          r.name,
          {
            brief: r.info_brief as string,
            question: r.info_q ?? null,
            answer: r.info_a ?? null,
            image: r.info_image ?? null,
            answerImage: r.info_answer_image ?? null,
          },
        ]),
    ),
  )
  /* الصفّ الذي لا يحمل إلّا صورةً بديلة لفئةٍ مشحونة لا يدخل قائمة الفئات —
     وإلّا ظهرت الفئة مرّتين. */
  setExtraCategories(rows.filter((r) => r.is_extra !== false).map((r) => r.name))
  setCategoryArt(Object.fromEntries(rows.filter((r) => r.art_url).map((r) => [r.name, r.art_url as string])))
}

export function applyCachedCategories() {
  applyCats(loadCats())
}

export async function syncCategories(): Promise<void> {
  const { data, error } = await supabase.rpc('extra_categories')
  if (error) throw error
  const rows = (data ?? []) as CatRow[]
  try {
    localStorage.setItem(CATS_KEY, JSON.stringify(rows))
  } catch {
    /* تجاهل */
  }
  applyCats(rows)
}
