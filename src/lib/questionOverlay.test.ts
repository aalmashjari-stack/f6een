import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * صفوفُ القاعدة تصل بمستوياتها كلّها.
 *
 * كان `toQuestion` يرشّح بقائمة مستوياتٍ مكتوبةٍ بيدها، فلمّا زاد مستوىً في ٩
 * سبتمبر ٢٠٢٦ طُرحت صفوفُه هنا صامتاً، وفي وضع `db` القاعدةُ هي البنك كلُّه
 * — فرجعت `playableCategories` فارغة: **لا فئة تظهر في الإعداد** (بلاغ علي).
 *
 * فالفحص يقيس ما يراه اللاعب: تصنيفٌ كامل الصفوف يأتي من القاعدة، فيجب أن
 * يظهر في `playableCategories` — والصفُّ الفاسد وحده يُطرح.
 */

const rows: Record<string, unknown>[] = []
/** خطأٌ يُحقن في `question_bank` لاختبارٍ واحد، ثمّ يُصفَّر. */
let bankError: { code: string; message: string } | null = null
let sigData: unknown = null

vi.mock('./supabase', () => ({
  supabase: {
    rpc: vi.fn(async (name: string) => {
      if (name === 'bank_signature')
        return sigData ? { data: sigData, error: null } : { data: null, error: { message: 'no' } }
      if (name === 'question_bank')
        return bankError ? { data: null, error: bankError } : { data: { mode: 'db', rows }, error: null }
      return { data: [], error: null }
    }),
  },
}))

const store = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
})

const { syncOverlay } = await import('./questionOverlay')
const { playableCategories, poolByCatLevel, allQuestions } = await import('../game/bank')
const { LEVELS } = await import('../game/levels')

/* تصنيفٌ مشحون: في وضع `db` لا يُقرأ من الملفّ شيء، فصفوفُه هنا من القاعدة
   وحدها — وهو في `allCategories` فيصحّ قياسُ `playableCategories` عليه. */
const CAT = 'الكويت'

/** بنكٌ كاملُ الصفوف لتصنيفٍ واحد — سؤالان في كلّ صفّ. */
function fullRows() {
  return LEVELS.flatMap((level, i) =>
    [0, 1].map((n) => ({
      question_id: `DB${i}${n}`,
      category: CAT,
      level,
      topic: null,
      question: `سؤال ${level} ${n}`,
      answer: `جواب ${level} ${n}`,
      image: null,
    })),
  )
}

beforeEach(() => {
  store.clear()
  rows.length = 0
  bankError = null
  sigData = null
})

describe('طبقة الأسئلة من القاعدة', () => {
  it('تقبل صفوف اللوح كلّها، فيظهر التصنيف في الإعداد', async () => {
    rows.push(...fullRows())
    await syncOverlay()

    for (const level of LEVELS) {
      expect(poolByCatLevel(CAT, level).length, `الصفّ «${level}» فارغ`).toBeGreaterThan(0)
    }
    expect(playableCategories()).toContain(CAT)
  })

  it('التصنيف ينقصه صفٌّ فلا يدخل الاختيار — والباقي يبقى', async () => {
    const short = LEVELS[LEVELS.length - 1]
    rows.push(...fullRows().filter((r) => r.level !== short))
    await syncOverlay()

    expect(playableCategories()).not.toContain(CAT)
    expect(allQuestions().length).toBeGreaterThan(0)
  })

  /* `answer_image` عمودٌ جديد (٩ سبتمبر ٢٠٢٦): وجهٌ يظهر في الكشف إلى جانب
     الإجابة، والسؤالُ يبقى نصّاً. صمتُ `toQuestion` عنه كان يعني عموداً
     يُملأ في اللوحة ولا يصل الشاشة أبداً. */
  it('صورة الإجابة تصل من القاعدة، وغيابها لا يضرّ', async () => {
    const withFace: Record<string, unknown>[] = fullRows()
    withFace[0].answer_image = 'celeb-002-q6892571'
    rows.push(...withFace)
    await syncOverlay()

    const q = allQuestions().find((x) => x.id === withFace[0].question_id)
    expect(q?.answerImage).toBe('celeb-002-q6892571')
    expect(q?.image).toBeUndefined()
    const plain = allQuestions().find((x) => x.id === withFace[1].question_id)
    expect(plain?.answerImage).toBeUndefined()
  })

  it('الصفّ الفاسد وحده يُطرح ولا يُسقط الطبقة', async () => {
    rows.push(...fullRows(), {
      question_id: '',
      category: CAT,
      level: LEVELS[0],
      topic: null,
      question: '',
      answer: '',
      image: null,
    })
    await syncOverlay()

    expect(playableCategories()).toContain(CAT)
    expect(allQuestions().some((q) => q.id === '')).toBe(false)
  })

  /* مهلةٌ واحدة على `question_bank` كانت تسقط إلى `question_overlay()`
     المقصوصة عند ألف صفّ وتختمها بتوقيع الخادم — فيتجمّد الجهاز عليها. */
  it('فشلُ التنزيل العابر لا يستبدل المخزّن ولا يختم توقيعاً', async () => {
    sigData = { n: 1 }
    rows.push(...fullRows())
    await syncOverlay()
    const saved = [...store.values()].find((v) => v.includes('"mode":"db"'))
    expect(saved).toBeDefined()

    sigData = { n: 2 }
    bankError = { code: '57014', message: 'canceling statement due to statement timeout' }
    await expect(syncOverlay()).rejects.toBeTruthy()
    expect([...store.values()]).toContain(saved)
    expect(playableCategories()).toContain(CAT)
  })
})

describe('فيديو الإجابة', () => {
  it('يصل من القاعدة إلى السؤال، وغيابُه لا يضيف حقلاً', async () => {
    const url = 'https://x/clips/a.mp4'
    rows.push(...fullRows())
    rows[0].answer_clip = url
    await syncOverlay()
    const by = new Map(allQuestions().map((q) => [q.id, q]))
    expect(by.get('DB00')?.answerClip).toBe(url)
    expect(by.get('DB01')).not.toHaveProperty('answerClip')
  })
})
