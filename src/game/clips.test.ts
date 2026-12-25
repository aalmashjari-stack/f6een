import { afterEach, describe, expect, it } from 'vitest'
import { ALL_QUESTIONS, familyOf, playableById, setDerbyCategories, setQuestionOverlay } from './bank'
import { CLIP_IMAGE_KEY, isVideoClip, rowImage } from './clips'
import { drawDerby, drawOne, drawStage3Queue } from './draw'
import { reducer } from './reducer'
import { STAGE1_CONSULT_MS, STAGE2_TIMER_MS, createSession, type GameState } from './session'
import { LEVELS } from './levels'
import type { Question } from './types'

const CAT = 'جغرافيا ومعالم'
const OTHERS = ['تاريخ وحضارات', 'إسلامي', 'علوم واختراعات', 'طب وصحة', 'أحياء وفلك']
const clipQ = (id: string, extra: Partial<Question> = {}): Question => ({
  id,
  category: CAT,
  level: 'سهل',
  topic: '',
  question: 'من المطرب؟',
  answer: 'جواب ' + id,
  clip: 'https://x/clips/a.m4a',
  ...extra,
})
/** بنكٌ حيّ: أسئلة CAT كلُّها مقاطع، وما سواها كما هو. */
const clips = LEVELS.flatMap((level) => [1, 2, 3, 4].map((n) => clipQ(`C-${level}-${n}`, { level })))
const live = () => setQuestionOverlay([...ALL_QUESTIONS.filter((q) => q.category !== CAT), ...clips], 'db')

const start = (): GameState =>
  createSession(
    {
      teamNames: ['أ', 'ب'],
      players: [
        ['1', '2'],
        ['3', '4'],
      ],
      startingTeam: 0,
      categories: [CAT, ...OTHERS],
    },
    new Set(),
  )

afterEach(() => {
  setQuestionOverlay([])
  setDerbyCategories([])
})

describe('سؤال المقطع — الوقت', () => {
  it('لا يبدأ إلّا بعد أن يُسمع المقطع، ومرّةً واحدة', () => {
    live()
    let s = reducer(start(), { t: 'S1_PICK', category: CAT, level: 'سهل', at: 1000 })!
    expect(s.currentQuestion?.clip).toBeTruthy()
    expect(s.phase).toBe('stage1-question')
    expect(s.timerEndsAt).toBeNull()
    s = reducer(s, { t: 'S1_CLIP_DONE', at: 5000 })!
    expect(s.timerEndsAt).toBe(5000 + STAGE1_CONSULT_MS)
    expect(reducer(s, { t: 'S1_CLIP_DONE', at: 9000 })).toBe(s)
  })

  it('وسؤالُ النصّ يبدأ وقتُه فوراً ولا يمسّه الفعل', () => {
    live()
    const s = reducer(start(), { t: 'S1_PICK', category: OTHERS[0], level: 'سهل', at: 1000 })!
    expect(s.timerEndsAt).toBe(1000 + STAGE1_CONSULT_MS)
    expect(reducer(s, { t: 'S1_CLIP_DONE', at: 9000 })).toBe(s)
  })
})

describe('سؤال المقطع — الجولة الجماعية والديربي', () => {
  it('لا يدخل الحق ما تلحق ولا الحسم ولو كانت فئته من فئاتهما', () => {
    live()
    setDerbyCategories([CAT, OTHERS[0]])
    expect(drawStage3Queue(60, new Set()).some((q) => q.clip)).toBe(false)
    for (let i = 0; i < 200; i++) expect(drawDerby(new Set()).clip).toBeUndefined()
  })

  it('ويدخل الديربي، ومؤقّته يبدأ بعد أن يُسمع', () => {
    live()
    setDerbyCategories([CAT])
    const s = reducer({ ...start(), phase: 'stage2-selection' }, { t: 'S2_SELECT', sel: [0, 0], at: 1000 })!
    expect(s.currentQuestion?.clip).toBeTruthy()
    expect(s.timerEndsAt).toBeNull()
    const played = reducer(s, { t: 'S2_CLIP_DONE', at: 5000 })!
    expect(played.timerEndsAt).toBe(5000 + STAGE2_TIMER_MS)
    expect(reducer(played, { t: 'S2_CLIP_DONE', at: 9000 })).toBe(played)
  })

  it('ولا يُسحب بديلاً لخليّةٍ فارغة من فئةٍ أخرى', () => {
    live()
    for (let i = 0; i < 200; i++) expect(drawOne('فئة بلا أسئلة', 'سهل', new Set()).clip).toBeUndefined()
  })

  it('والنصُّ المكرّر ليس قالباً: «من المطرب؟» يظهر أكثر من مرّة', () => {
    live()
    expect(familyOf(clips[0])).toBeNull()
  })
})

describe('الصفّ الآتي من القاعدة', () => {
  it('العلامةُ تسقط مع المقطع وتبقى بلا مقطع', () => {
    expect(rowImage({ image: CLIP_IMAGE_KEY, clip: 'u' })).toBeNull()
    expect(rowImage({ image: CLIP_IMAGE_KEY })).toBe(CLIP_IMAGE_KEY)
    expect(rowImage({ image: 'celeb-x', clip: null })).toBe('celeb-x')
  })

  it('وإصدارٌ لا يعرف المقطع يتخطّى السؤال', () => {
    setQuestionOverlay([...ALL_QUESTIONS, clipQ('OLD', { clip: undefined, image: CLIP_IMAGE_KEY })], 'db')
    expect(playableById('OLD')).toBeNull()
  })

  it('والنوعُ من اللاحقة', () => {
    expect(isVideoClip('https://x/a.mp4')).toBe(true)
    expect(isVideoClip('https://x/a.m4a')).toBe(false)
  })
})
