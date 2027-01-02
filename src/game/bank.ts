import raw from '../../data/questions-bank-v5.json'
import extraRaw from '../../data/questions-extra.json'
import type { Level, Question } from './types'
import { LEVELS } from './levels'
import { shippedImage } from './shippedImage'
import { isImageUrl } from './celebs'

interface Bank {
  categories: string[]
  total: number
  levels: Record<Level, number>
  questions: Question[]
}

const bank = raw as Bank
// بنكٌ مكمّل منفصل — بنك v5 معتمد للقراءة فقط، فالفئات الجديدة (مشاهير، صور…)
// تُضاف هنا وتُدمج. ترتيب الفئات: القديمة أولاً ثم الجديدة.
const extra = extraRaw as { categories: string[]; questions: Question[] }

/**
 * شخصيات سياسية مستبعدة من فئة «مشاهير» بقرار علي في ٢٠ أغسطس ٢٠٢٦.
 * يبقى الاستبعاد هنا، لا في بنك v5 المحمي ولا في ملف الصور، حتى لا تعيدها
 * أدوات توليد بنك المشاهير إلى اللعب في تحديث لاحق.
 */
export const EXCLUDED_POLITICAL_CELEBRITY_IDS = new Set([
  'X001',
  'X002',
  'X003',
  'X004',
  'X005',
  'X006',
  'X007',
  'X008',
  'X009',
  'X010',
  'X011',
  'X012',
  'X013',
  'X014',
  'X015',
  'X016',
  'X017',
  'X018',
  'X019',
  'X020',
  'X021',
  'X022',
  'X023',
  'X024',
  'X025',
  'X026',
  'X027',
  'X028',
  'X029',
  'X030',
  'X031',
  'X032',
  'X033',
  'X034',
  'X035',
  'X036',
  'X037',
  'X038',
  'X039',
  'X040',
  'X041',
  'X042',
  'X043',
  'X047',
  'X048',
  'X049',
  'X050',
  // سياسيون وردوا داخل أقسام الأعمال والاقتصاد والعلوم في المصدر.
  'X081',
  'X098',
  'X100',
  'X102',
  'X108',
  'X126',
])

/** أسماء شديدة الغموض على جمهور اللعبة العربي والخليجي، فلا تصلح لسؤال صورة ممتع. */
export const EXCLUDED_OBSCURE_CELEBRITY_IDS = new Set([
  'X060',
  'X064',
  'X065',
  'X066',
  'X067',
  'X068',
  'X069',
  'X070',
  'X072',
  'X073',
  'X074',
  'X075',
  'X079',
  'X080',
  'X083',
  'X086',
  'X087',
  'X088',
  'X091',
  'X092',
  'X093',
  'X099',
  'X101',
  'X103',
  'X105',
  'X106',
  'X107',
  'X109',
  'X110',
  'X111',
  'X112',
  'X113',
  'X117',
  'X118',
  'X119',
  'X121',
  'X122',
  'X127',
  'X128',
  'X130',
  'X131',
  'X132',
  'X135',
  'X136',
  'X138',
  'X146',
])

export const CATEGORIES: string[] = [...bank.categories, ...extra.categories]

/**
 * البنك المشحون مع التطبيق — الأساس الذي لا يتغيّر إلّا بإصدار جديد.
 * تحرسه `bank.test.ts`، ويبقى مرجعاً لِما كان عليه سؤالٌ قبل تعديله.
 */
export const ALL_QUESTIONS: Question[] = [
  ...bank.questions,
  ...extra.questions.filter(
    (q) => !EXCLUDED_POLITICAL_CELEBRITY_IDS.has(q.id) && !EXCLUDED_OBSCURE_CELEBRITY_IDS.has(q.id),
  ),
]

/* ================= طبقة اللوحة — التعديل والإضافة فوق البنك ================= */
/**
 * ما عدّلته لوحة الإدارة أو أضافته (`question_overrides` في القاعدة).
 *
 * صفٌّ بمعرّفٍ من البنك **يحلّ محلّه**، وصفٌّ بمعرّفٍ جديد يُضاف. والبنك
 * المشحون لا يُمسّ، فحذف الصفّ يعيد الأصل — التعديل قابل للتراجع دائماً.
 *
 * والفهارس والعائلات تُعاد بناءً كلّما تغيّرت الطبقة: عائلةُ سؤالٍ مشتقّة
 * من أوّل أربع كلمات من نصّه، فتعديل النصّ ينقله من عائلة إلى أخرى.
 */
let overlay: Question[] = []
/**
 * `db` = القاعدة تحمل الأسئلة كلّها فهي المرجع، والملفّ بذرةٌ لا تُقرأ.
 * `overlay` = الوضع الأصليّ: الملفّ أساسٌ والقاعدة فرقٌ يُركَّب فوقه.
 *
 * يأتي من `question_bank()` (مفتاح `bank_in_db` في القاعدة)، ولا يُقلب من
 * هنا: قلبُه بصفوفٍ ناقصة يعني بنكاً منقوصاً في كل جهاز.
 */
type BankMode = 'db' | 'overlay'
let mode: BankMode = 'overlay'
let effective: Question[] = ALL_QUESTIONS

/** فهرسة: تصنيف × مستوى ← أسئلة. جوهر السحب في القسم ٨. */
const byCatLevel = new Map<string, Question[]>()
/** فهرسة بالمستوى فقط — لسحب الحق ما تلحق (بلا تصنيف). */
const byLevel = new Map<Level, Question[]>()
/** فهرسة بالمعرّف — لإعادة لعبةٍ سابقة بأسئلتها نفسها (`replay.ts`). */
const playable = new Map<string, Question>()

const key = (category: string, level: Level) => `${category}|${level}`

const notExcluded = (q: Question) =>
  !EXCLUDED_POLITICAL_CELEBRITY_IDS.has(q.id) && !EXCLUDED_OBSCURE_CELEBRITY_IDS.has(q.id)

function rebuild() {
  /* **الوضع `db` بصفوفٍ فارغة لا يُصدَّق.** مزامنةٌ ردّت لا شيء — انقطاعٌ
     أو خللٌ في القاعدة — كانت ستمحو البنك من الجهاز. فيبقى الملفّ عاملاً
     حتى تصل صفوفٌ فعلية. */
  if (mode === 'db' && overlay.length > 0) {
    /* الاستبعادُ يبقى مطبَّقاً هنا أيضاً: البذرة لا تحمل المستبعدين، لكنّ
       ملفّ رفعٍ قد يعيدهم — والقرار قرارُ علي لا قرارُ الجدول. */
    effective = overlay.filter(notExcluded)
  } else {
    const byId = new Map(overlay.map((q) => [q.id, q]))
    /* ترتيب البنك محفوظ والمضاف في آخره: الترتيب لا يؤثّر في السحب (عشوائيّ)
       لكنّه يجعل اللوحة تعرض قائمة ثابتة بين تحديث وآخر. */
    effective = ALL_QUESTIONS.map((q) => byId.get(q.id) ?? q)
    const seen = new Set(ALL_QUESTIONS.map((q) => q.id))
    /* والمستبعدون لا يدخلون من هذا الباب أيضاً: ليسوا في البذرة فلا يراهم `seen`. */
    for (const q of overlay) if (!seen.has(q.id) && notExcluded(q)) effective.push(q)
  }

  byCatLevel.clear()
  byLevel.clear()
  playable.clear()
  for (const q of effective) {
    if (!imageInThisBuild(q)) continue
    playable.set(q.id, q)
    const k = key(q.category, q.level)
    if (!byCatLevel.has(k)) byCatLevel.set(k, [])
    byCatLevel.get(k)!.push(q)
    if (!byLevel.has(q.level)) byLevel.set(q.level, [])
    byLevel.get(q.level)!.push(q)
  }
  rebuildFamilies()
}

/**
 * **سؤالٌ صورتُه ليست في هذا الإصدار لا يُسحب** (قرار علي ٢٢ سبتمبر ٢٠٢٦).
 *
 * الصور مشحونةٌ في الحزمة والأسئلة تأتي من القاعدة الحيّة — فتطبيقٌ مثبَّتٌ
 * قبل فئةٍ مصوّرة يستلم أسئلتها بلا ملفّاتها. وقع ذلك في «شعارات أندية»:
 * بناءُ الآيفون من ٢٠ سبتمبر والفئة من ٢١، فظهر كلُّ شعارٍ صورةً مؤقّتة.
 *
 * فالسؤال يخرج من فهارس السحب وحدها لا من `allQuestions` (اللوحة والختام
 * تريانه كما هو). وفئةٌ فرغ مستوىً منها بهذا تخرج من `playableCategories`
 * بالشرط القائم — فيرى التطبيق القديم فئةً أقلّ لا فئةً معطوبة. والرابطُ
 * المرفوع من اللوحة يمرّ: يُجلب من الشبكة لا من الحزمة.
 */
function imageInThisBuild(q: Question): boolean {
  return !q.image || isImageUrl(q.image) || shippedImage(q.image) !== null
}

/** الأسئلة كما يراها اللعب الآن: البنك بعد تركيب الطبقة عليه. */
export function allQuestions(): Question[] {
  return effective
}

export function setQuestionOverlay(rows: Question[], nextMode: BankMode = 'overlay') {
  overlay = rows
  mode = nextMode
  rebuild()
  notifyBank()
}

/** مرجعُ الأسئلة الآن: القاعدة أم ملفّ التطبيق. للتشخيص واللوحة. */
export function bankMode(): BankMode {
  return mode === 'db' && overlay.length > 0 ? 'db' : 'overlay'
}

/* ===================== الإخطار عند تبدّل البنك =====================
/**
 * تُنبَّه الشاشاتُ حين تصل طبقةُ التعديلات أو الفئاتُ أو قائمةُ المحجوز من
 * الخادم — فالمزامنة غير متزامنة وقد تصل **بعد** أن تكون الشاشة قد قرأت
 * قائمتها.
 *
 * ولم يكن يلزم قبل ٣ سبتمبر ٢٠٢٦: الفئات كانت تُقرأ في شاشة العجلة وحدها،
 * وهي تُفتح بعد الإعداد بدقائق فتصل المزامنةُ قبلها دائماً. ثمّ صارت شبكةُ
 * اختيار الفئات في الإعداد نفسه — تُقرأ في أوّل لحظة، والمزامنةُ تبدأ معها.
 * فالفئةُ التي أُضيفت من اللوحة لم تكن تظهر إلّا في التشغيل التالي (حين
 * تقرأها `applyCachedCategories` من التخزين قبل الرسم).
 */
const listeners = new Set<() => void>()

export function subscribeBank(cb: () => void): () => void {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}

function notifyBank() {
  for (const cb of listeners) cb()
}

/* ===================== الفئات المضافة من اللوحة ===================== */
let extra_: string[] = []

export function setExtraCategories(names: string[]) {
  extra_ = names
  notifyBank()
}

/** فئات البنك المشحون ثمّ المضافة — بلا تكرار، وبترتيب ثابت. */
export function allCategories(): string[] {
  return [...CATEGORIES, ...extra_.filter((c) => !CATEGORIES.includes(c))]
}

/* ===================== فئات الديربي ===================== */
/**
 * الفئات التي يُسحب منها الديربي — من القاعدة (`categories.derby`) لا من
 * قائمةٍ في الشيفرة (قرار علي ١٥ سبتمبر ٢٠٢٦: بالتصنيف مع استثناءات، وهي
 * تتغيّر بلا إصدار متجر). تصل مع الفئات في `syncCategories` وتُخزَّن معها.
 *
 * وبلا قائمة — جهازٌ لم يزامن قطّ — يبقى الديربي على قانونه القديم
 * (`poolShippedByLevels`)، فلا يفتح البابَ كلَّه بالسهو: هو نجمة اللعبة.
 */
let derby_: Set<string> = new Set()

export function setDerbyCategories(names: Iterable<string>) {
  derby_ = new Set(names)
  notifyBank()
}

export function derbyCategories(): Set<string> {
  return derby_
}

/**
 * فئاتٌ تدخل الديربي والحق ما تلحق بسهلها وحده (`categories.derby_easy_only`،
 * قرار علي ٢ يناير ٢٠٢٧). العضويّة نفسها تبقى من `derby_`، واللوح لا يُمسّ.
 */
let derbyEasyOnly_: Set<string> = new Set()

export function setDerbyEasyOnly(names: Iterable<string>) {
  derbyEasyOnly_ = new Set(names)
  notifyBank()
}

/* ===================== الفئات المستبعَدة من اللوح ===================== */
/**
 * فئاتٌ استبعدها المدير من اللوح **مؤقّتاً** (`categories.hidden`، طلب علي
 * ١٩ سبتمبر ٢٠٢٦: «استبعاد مؤقّت وليس حذف»). أسئلتُها باقية ولا تُحجب،
 * لكنّ الفئة لا تدخل قائمة الاختيار في الإعداد ولا فاصل التعادل، **ولا
 * مخزونَ الديربي والحق ما تلحق** (`poolDerby`، قرار ٢٠ سبتمبر). تصل مع
 * الفئات في `syncCategories` وتُخزَّن معها، ورفعُ العلم من اللوحة يعيدها.
 */
let hidden_: Set<string> = new Set()

export function setHiddenCategories(names: Iterable<string>) {
  hidden_ = new Set(names)
  notifyBank()
}

export function hiddenCategories(): Set<string> {
  return hidden_
}

/* صفوف اللوح من موضعها الواحد — انظر `levels.ts`. */

/**
 * الفئات الصالحة للّعب — **ما اكتملت صفوف لوحها كلُّها وحده**
 * (`BOARD_LEVELS`). تدخل عجلةَ الديربي وقائمةَ اختيار لوح الجولة الجماعية معاً.
 *
 * السحب يقع على (فئة، مستوى). ففئةٌ بلا سؤال «صعب» تُسقط اللعبة عند خليّتها
 * الصعبة في لوح الجولة الجماعية: `drawOne` يعود من مجموعة فارغة بلا سؤال.
 * وهي كذلك قائمةُ الاختيار في الإعداد — اللوح يأخذ من كل فئةٍ صفوفَه كلَّها.
 *
 * وهذا يحرس فئةً أُضيفت من اللوحة قبل أن تُملأ، ويحرس أيضاً فئةً مشحونة
 * حُجز آخرُ أسئلتها في مستوى ببلاغات — الخطر نفسه من بابين.
 *
 * **والمستبعَدة مؤقّتاً تخرج من هنا أيضاً** — الشرط الثالث بعد الاكتمال.
 */
export function playableCategories(): string[] {
  return allCategories().filter(
    (c) => !hidden_.has(c) && LEVELS.every((l) => poolByCatLevel(c, l).length > 0),
  )
}

/* ===================== الأسئلة المحجوزة — بلاغات اللاعبين ===================== */
/**
 * معرّفات لا تُسحب: سؤال بُلّغ عنه محجوز حتى يراجعه المدير، أو ملغى نهائياً
 * (`question_flags` في القاعدة).
 *
 * **الترشيح هنا لا في `drawOne`** لأنّ هذه هي المنابع كلّها: السحب العاديّ،
 * وطابور الحق ما تلحق، وحتى «الأقدم استخداماً» حين ينفد المستوى. لو رُشّح
 * في السحب وحده لعاد السؤال المعطوب من باب التنازل الأخير.
 *
 * ومجموعة في الذاكرة لا نداء شبكة: القائمة تُقرأ مرّة عند الإقلاع وتُخزَّن
 * محلّياً (`src/lib/questionFlags.ts`) — واللعبة تعمل بلا إنترنت (SPEC ٦).
 */
let blocked: Set<string> = new Set()

export function setBlockedQuestionIds(ids: Iterable<string>) {
  blocked = new Set(ids)
  /* المحجوز يمسّ صلاحية الفئة كما تمسّها الأسئلةُ المضافة: فئةٌ حُجز آخرُ
     أسئلتها في مستوىً تخرج من `playableCategories`. */
  notifyBank()
}

export function blockedQuestionIds(): Set<string> {
  return blocked
}

const allowed = (list: Question[]): Question[] =>
  blocked.size === 0 ? list : list.filter((q) => !blocked.has(q.id))

/**
 * السؤال كما يُلعب **الآن** بمعرّفه — لإعادة لعبةٍ سابقة (قرار علي ١ ديسمبر
 * ٢٠٢٦: المعدَّل بنسخته الجديدة). `null` لما حُذف أو حُجب أو لا صورةَ له في
 * هذا الإصدار — فيُسحب بدله.
 */
export function playableById(id: string): Question | null {
  if (blocked.has(id)) return null
  return playable.get(id) ?? null
}

export function poolByCatLevel(category: string, level: Level): Question[] {
  return allowed(byCatLevel.get(key(category, level)) ?? [])
}

export function poolByLevels(levels: Level[]): Question[] {
  return allowed(levels.flatMap((l) => byLevel.get(l) ?? []))
}

/** معرّفات البنك المشحون — تُحسب مرّة، فالبنك ملفٌّ لا يتغيّر إلّا بإصدار. */
const SHIPPED_IDS = new Set(ALL_QUESTIONS.map((q) => q.id))

/**
 * مخزون **البنك المشحون** بمستوياتٍ مطلوبة — بلا ما أُضيف من اللوحة (`ADM####`).
 *
 * للديربي والحق ما تلحق (SPEC ٥ و٦، قرارا علي ٤ سبتمبر ٢٠٢٦). والتعديلاتُ
 * تبقى مركَّبة: سؤالُ بنكٍ صحّحه المدير يبقى سؤالَ بنك بنصّه الجديد —
 * المستبعَد هو **الجديد** لا **المصحَّح**.
 */
export function poolShippedByLevels(levels: Level[]): Question[] {
  return allowed(levels.flatMap((l) => (byLevel.get(l) ?? []).filter((q) => SHIPPED_IDS.has(q.id))))
}

/** مستويا الديربي — سهل ومتوسط، لا صعب (SPEC ٥). */
export const DERBY_LEVELS: Level[] = ['سهل', 'متوسط']

/**
 * مخزون الديربي والحق ما تلحق: سهل ومتوسط من فئات الديربي وحدها (SPEC ٥ و٦،
 * قرارا علي ١٥ سبتمبر ٢٠٢٦) — مشحونةً كانت أو مضافة: فئات إسلاميات الخمس
 * كلُّها مضافة، فقيدُ «المشحون وحده» لم يعد له معنى في المرحلتين.
 * وما في `derbyEasyOnly_` يدخل بسهله وحده.
 *
 * وبلا قائمة فئات (لم تُزامَن قطّ) يعود كلٌّ إلى قانونه القديم من المشحون:
 * الديربي متوسط، والحق ما تلحق سهل ومتوسط — `fallbackLevels` يقولها المنادي.
 *
 * `clips`: أسئلة المقاطع للديربي وحده (قرار علي ٢٥ ديسمبر ٢٠٢٦) — ساعةُ الحق
 * ما تلحق لا تقف لمقطع، وشاشةُ الحسم بلا مشغّل.
 */
export function poolDerby(fallbackLevels: Level[] = ['متوسط'], clips = false): Question[] {
  /* المستبعَدة مؤقّتاً تخرج من الديربي والحق ما تلحق أيضاً (قرار علي ٢٠
     سبتمبر ٢٠٢٦: «الفئات اللي أستبعدها ما راح تكون من فئات الديربي والحق
     ما تلحق» — يستبعد فئةً حتى تكتمل). الملاذ الأخير في `drawDerby` يبقى
     على البنك كلّه: سؤالٌ من فئةٍ مستبعَدة أهون من شاشةٍ بيضاء. */
  if (derby_.size === 0)
    return poolShippedByLevels(fallbackLevels).filter((q) => !hidden_.has(q.category) && !q.clip)
  return allowed(
    DERBY_LEVELS.flatMap((l) =>
      (byLevel.get(l) ?? []).filter(
        (q) =>
          derby_.has(q.category) &&
          (l === 'سهل' || !derbyEasyOnly_.has(q.category)) &&
          !hidden_.has(q.category) &&
          (clips || !q.clip),
      ),
    ),
  )
}

/* ========================= عائلات القوالب ========================= */
/**
 * البنك فيه أسئلة تتشارك صيغة واحدة وتختلف إجاباتها — «ما العنصر الذي رمزه الكيميائي…؟»
 * أربع عشرة مرة، «في أي دولة تقع…؟» عشر مرات. سؤالان من عائلة واحدة في جلسة واحدة
 * يجعل اللعبة تُحسّ مكرّرة وإن لم يتكرّر سؤال. فنمنع أكثر من واحد من كل عائلة (القسم ٨).
 *
 * العائلة = أول أربع كلمات من نص السؤال بعد تجريد التشكيل وتوحيد الهمزة والتاء والألف
 * المقصورة. أربع كلمات لأن ثلاثاً تجمع أسئلة لا صلة بينها (٣٤١ سؤالاً بدل ١٠٣).
 * وتُعتبر عائلة فقط إن ضمّت ثلاثة أسئلة فأكثر — ما دون ذلك تشابه عابر لا قالب.
 */
const FAMILY_PREFIX_WORDS = 4
const FAMILY_MIN_SIZE = 3

const normalizeAr = (s: string) =>
  s
    .replace(/[ً-ْـ]/g, '') // تشكيل وتطويل
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')

const prefixKey = (q: Question) =>
  normalizeAr(q.question).split(/\s+/).slice(0, FAMILY_PREFIX_WORDS).join(' ')

const familyById = new Map<string, string>()
/** ما صُرِّح به في البيانات (`Question.family`) — مفصولٌ عن المستنتَج. */
const declaredById = new Map<string, string>()

function rebuildFamilies() {
  familyById.clear()
  declaredById.clear()
  /* التصريح يسري على أسئلة الصور أيضاً، وبلا حدٍّ أدنى للحجم: اثنان يكفيان
     لأنّ التصريح قصدٌ لا إحصاء. ويُوسَم بسابقةٍ فلا يصادف مفتاحَ قالبٍ. */
  for (const q of effective) if (q.family) declaredById.set(q.id, 'موضوع:' + q.family)
  const counts = new Map<string, number>()
  // أسئلة الصور («من صاحب الصورة؟») نصّها واحد فتتجمّع كلّها في عائلة واحدة
  // فيُسمح بواحدة في الجلسة — وهو خطأ: العبرة بالصورة لا بالنصّ. تُستثنى فلا
  // عائلة لها، وتمييزها بالصورة يحرسه المحرك (لا صورة تتكرّر عبر عدم التكرار).
  const textual = effective.filter((q) => !q.image && !q.clip)
  for (const q of textual) {
    const k = prefixKey(q)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  for (const q of textual) {
    const k = prefixKey(q)
    if ((counts.get(k) ?? 0) >= FAMILY_MIN_SIZE) familyById.set(q.id, k)
  }
}

/* البناء الأوّل بالبنك وحده — الطبقة تصل من القاعدة بعد الإقلاع. */
rebuild()

/** مفتاح **القالب** المستنتَج من نصّ السؤال، أو null إن لم ينتمِ إلى قالب متكرّر. */
export function familyOf(q: Question): string | null {
  return familyById.get(q.id) ?? null
}

/**
 * عائلات السؤال كلّها: قالبُه المستنتَج وموضوعُه المصرَّح به. هذه ما يحرسه
 * السحب — لا `familyOf` وحدها — فسؤالان يجمعهما أيٌّ من الاثنين لا يجتمعان
 * في جلسة.
 */
export function familiesOf(q: Question): string[] {
  const out: string[] = []
  const fam = familyById.get(q.id)
  if (fam !== undefined) out.push(fam)
  const dec = declaredById.get(q.id)
  if (dec !== undefined) out.push(dec)
  return out
}

/* ========================= أسماء عرض مختصرة ========================= */
const DISPLAY_NAMES: Record<string, string> = {
  'جغرافيا ومعالم': 'جغرافيا',
  'تاريخ وحضارات': 'تاريخ',
  'علوم واختراعات': 'علوم',
  'طب وصحة': 'صحة',
  'أدب وفنون': 'أدب',
  'تقنية ومنوعات': 'تقنية',
  'سينما ودراما': 'سينما',
}

export function displayName(cat: string): string {
  return DISPLAY_NAMES[cat] ?? cat
}
