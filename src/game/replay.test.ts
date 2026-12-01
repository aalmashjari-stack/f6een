import { afterEach, describe, expect, it } from 'vitest'
import { reducer } from './reducer'
import { allQuestions, familyOf, playableCategories, setBlockedQuestionIds, setQuestionOverlay } from './bank'
import {
  STAGE1_CATEGORIES,
  STAGE1_LEVELS,
  cellKey,
  createSession,
  decodeState,
  encodeState,
  isStoredState,
  stage1Owner,
} from './session'
import type { GameState, StoredState } from './session'
import type { Level, Question } from './types'
import { shuffle } from './draw'
import { createReplaySession, playedOf } from './replay'

/**
 * إعادة اللعبة (طلب علي ١ ديسمبر ٢٠٢٦) — عبر المحرّك نفسه كـ`session-flow`:
 * تُلعب جلسةٌ كاملة، وتُحفظ كما تحفظها القاعدة (JSON)، ثمّ تُعاد وتُلعب
 * بترتيبٍ آخر للخلايا — ويُقارن ما ظهر موضعاً موضعاً.
 */

const BOARD = playableCategories().slice(0, STAGE1_CATEGORIES)
const INPUT = {
  teamNames: ['النحل', 'الصقور'] as [string, string],
  players: [
    ['علي', 'سارة'],
    ['خالد', 'منى'],
  ] as [string[], string[]],
  startingTeam: 0 as const,
  categories: BOARD,
}

const step = (s: GameState, a: Parameters<typeof reducer>[1]) => reducer(s, a)!

interface Shown {
  s1: Record<string, Question>
  s2: Question[]
  s3: Question[]
  tie: Question[]
}

/**
 * يلعب الجلسة من حالتها الأولى. `cells` يقف اللوح بعده (انسحاب)، و`s3` عدد
 * ما يُعرض في كلّ دور من الحق ما تلحق، و`tie` يفرض تعادلاً بعده بتصحيح الحكم.
 */
function play(start: GameState, opts: { cells?: number; s3?: number; tie?: boolean } = {}) {
  const shown: Shown = { s1: {}, s2: [], s3: [], tie: [] }
  let s = start
  const cells = shuffle(
    s.s1Categories.flatMap((c) =>
      STAGE1_LEVELS.map((level) => ({ category: c.name, level: level as Level })),
    ),
  )
  for (const [i, cell] of cells.entries()) {
    if (opts.cells !== undefined && i >= opts.cells) return { shown, state: s }
    s = step(s, { t: 'S1_PICK', ...cell })
    shown.s1[cellKey(cell.category, cell.level)] = s.currentQuestion!
    if (s.phase === 'stage1-letter') s = step(s, { t: 'S1_LETTER_DONE' })
    if (s.phase === 'stage1-charade') s = step(s, { t: 'S1_CHARADE_START' })
    s = step(s, { t: 'S1_TO_REVEAL' })
    s = step(s, { t: 'S1_SCORE', team: stage1Owner(s.s1Index, s.startingTeam) })
  }
  s = step(s, { t: 'INTERVAL_CONTINUE' })
  while (s.phase === 'stage2-selection') {
    s = step(s, { t: 'S2_SELECT', sel: [s.s2Rem[0][0], s.s2Rem[1][0]] })
    shown.s2.push(s.currentQuestion!)
    s = step(s, { t: 'S2_TO_REVEAL' })
    s = step(s, { t: 'S2_NEXT_ROUND' })
  }
  s = step(s, { t: 'INTERVAL_CONTINUE' })
  for (const turn of [0, 1]) {
    for (let k = 0; k < (opts.s3 ?? 12); k++) {
      shown.s3.push(s.s3Queue[s.s3Pos])
      s = step(s, { t: 'S3_REVEAL' })
      s = step(s, { t: 'S3_JUDGE', verdict: k % 3 === 0 ? 'wrong' : 'correct' })
    }
    if (turn === 1 && opts.tie) {
      const gap = s.teams[0].score - s.teams[1].score
      s = step(s, { t: 'ADJUST', team: 1, delta: gap })
    }
    shown.s3.push(s.s3Queue[s.s3Pos])
    s = step(s, { t: 'S3_END_TURN', team: s.s3Team })
  }
  if (s.phase === 'interval') {
    s = step(s, { t: 'INTERVAL_CONTINUE' })
    /* سؤالان: الأوّل لا يصيبه أحد، والثاني يحسم. */
    for (const team of ['none', 0] as const) {
      s = step(s, { t: 'TIEBREAK_SPIN' })
      shown.tie.push(s.currentQuestion!)
      s = step(s, { t: 'S3_REVEAL' })
      s = step(s, { t: 'TIEBREAK_PICK', team })
    }
  }
  return { shown, state: s }
}

/** كما تحفظها القاعدة وتعيدها: JSON ذهاباً وإياباً. */
const stored = (s: GameState): StoredState => JSON.parse(JSON.stringify(encodeState(s)))

const ids = (qs: Question[]) => qs.map((q) => q.id)
const idsOf = (r: Record<string, Question>) =>
  Object.fromEntries(Object.entries(r).map(([k, q]) => [k, q.id]))

afterEach(() => {
  setBlockedQuestionIds([])
  setQuestionOverlay([])
})

describe('إعادة اللعبة', () => {
  it('نفس الفئات والفرق، ونفس سؤال كلّ خليّة وكلّ جولة وكلّ ورقة — بترتيب خلايا آخر', () => {
    for (let n = 0; n < 40; n++) {
      const orig = play(createSession(INPUT), { tie: true })
      const src = stored(orig.state)
      const again = play(createReplaySession('orig', [src]), { tie: true })

      expect(again.state.s1Categories).toEqual(orig.state.s1Categories)
      expect(again.state.teams.map((t) => [t.name, t.players.map((p) => p.name)])).toEqual(
        orig.state.teams.map((t) => [t.name, t.players.map((p) => p.name)]),
      )
      expect(idsOf(again.shown.s1)).toEqual(idsOf(orig.shown.s1))
      expect(ids(again.shown.s2)).toEqual(ids(orig.shown.s2))
      expect(ids(again.shown.s3)).toEqual(ids(orig.shown.s3))
      expect(ids(again.shown.tie)).toEqual(ids(orig.shown.tie))
    }
  })

  it('القراءة من اللقطة تطابق ما ظهر فعلاً', () => {
    const orig = play(createSession(INPUT), { tie: true })
    const p = playedOf(stored(orig.state))
    expect(p.s1).toEqual(idsOf(orig.shown.s1))
    expect(p.s2).toEqual(ids(orig.shown.s2))
    expect(p.tie).toEqual(ids(orig.shown.tie))
  })

  it('من أسرع في الحق ما تلحق يبلغ أوراقاً من طابور اللعبة نفسها', () => {
    const orig = play(createSession(INPUT), { s3: 8 })
    const again = play(createReplaySession('orig', [stored(orig.state)]), { s3: 14 })
    const queue = ids(orig.state.s3Queue)
    expect(ids(again.shown.s3)).toEqual(queue.slice(0, again.shown.s3.length))
  })

  it('لا سؤال يظهر مرّتين في الإعادة، ولا قالبان من عائلة', () => {
    for (let n = 0; n < 40; n++) {
      const orig = play(createSession(INPUT), { cells: 7 })
      const again = play(createReplaySession('orig', [stored(orig.state)]), { tie: true })
      const all = [...Object.values(again.shown.s1), ...again.shown.s2, ...again.shown.s3, ...again.shown.tie]
      expect(new Set(ids(all)).size).toBe(all.length)
      const fams = all.map(familyOf).filter((f): f is string => f !== null)
      /* القالب يُحرس كما في الأصل: ما سُحب جديداً لا يكرّر قالب ما أُعيد. */
      expect(new Set(fams).size).toBe(fams.length)
    }
  })

  it('المنسحبة تُعاد كاملة، والجديد يثبت: الإعادة الثانية هي الأولى نفسها', () => {
    const orig = play(createSession(INPUT), { cells: 5 })
    const first = play(createReplaySession('orig', [stored(orig.state)]))
    /* الخمس الأولى من الأصل، والباقي سُحب. */
    for (const [k, q] of Object.entries(orig.shown.s1)) expect(first.shown.s1[k].id).toBe(q.id)
    expect(Object.keys(first.shown.s1)).toHaveLength(18)
    expect(first.shown.s2.length).toBeGreaterThan(0)

    const second = play(createReplaySession('orig', [stored(orig.state), stored(first.state)]))
    expect(idsOf(second.shown.s1)).toEqual(idsOf(first.shown.s1))
    expect(ids(second.shown.s2)).toEqual(ids(first.shown.s2))
    expect(ids(second.shown.s3)).toEqual(ids(first.shown.s3))
  })

  it('المعدَّل بنسخته الجديدة، والمحذوف يُسحب بدله من فئته ومستواه', () => {
    const orig = play(createSession(INPUT))
    const [editKey, deleteKey] = Object.keys(orig.shown.s1)
    const edited = { ...orig.shown.s1[editKey], question: 'نصٌّ معدَّل من اللوحة؟' }
    const gone = orig.shown.s1[deleteKey]
    setQuestionOverlay([edited])
    setBlockedQuestionIds([gone.id])

    const again = play(createReplaySession('orig', [stored(orig.state)]))
    expect(again.shown.s1[editKey].question).toBe('نصٌّ معدَّل من اللوحة؟')
    const instead = again.shown.s1[deleteKey]
    expect(instead.id).not.toBe(gone.id)
    expect(instead.category).toBe(gone.category)
    expect(instead.level).toBe(gone.level)
  })

  it('السيناريو يُحفظ مع الجلسة ويُستأنف', () => {
    const s = createReplaySession('orig', [stored(play(createSession(INPUT)).state)])
    const back = stored(s)
    expect(isStoredState(back)).toBe(true)
    expect(decodeState(back).replay).toEqual(s.replay)
    expect(createSession(INPUT).replay).toBeNull()
  })

  it('البنك كما يُلعب: كلّ ما في السيناريو موجود', () => {
    const s = createReplaySession('orig', [stored(play(createSession(INPUT)).state)])
    const live = new Set(allQuestions().map((q) => q.id))
    for (const id of [...Object.values(s.replay!.s1), ...s.replay!.s2]) expect(live.has(id)).toBe(true)
  })
})
