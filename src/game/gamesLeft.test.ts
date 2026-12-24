import { afterEach, describe, expect, it } from 'vitest'
import { gamesLeft, gamesLeftLabel } from './gamesLeft'
import {
  DERBY_LEVELS,
  playableCategories,
  poolByCatLevel,
  setBlockedQuestionIds,
  setDerbyCategories,
} from './bank'
import { drawOne } from './draw'
import { LEVELS } from './levels'
import { reducer } from './reducer'
import { createSession, stage1Owner } from './session'

const CAT = 'جغرافيا ومعالم'
const sizes = () => LEVELS.map((l) => poolByCatLevel(CAT, l).length)

afterEach(() => {
  setBlockedQuestionIds([])
  setDerbyCategories([])
})

/** جلسةٌ كاملة عبر المحرّك نفسه: اللوح ثمّ الديربي ثمّ الحق ما تلحق. */
function playGame(categories: string[], used: Set<string>): Set<string> {
  let s = createSession(
    {
      teamNames: ['أ', 'ب'],
      players: [
        ['1', '2'],
        ['3', '4'],
      ],
      startingTeam: 0,
      categories,
    },
    used,
  )
  const go = (a: Parameters<typeof reducer>[1]) => (s = reducer(s, a)!)
  for (const category of categories)
    for (const level of LEVELS) {
      go({ t: 'S1_PICK', category, level })
      go({ t: 'S1_TO_REVEAL' })
      go({ t: 'S1_SCORE', team: stage1Owner(s.s1Index, s.startingTeam) })
    }
  go({ t: 'INTERVAL_CONTINUE' })
  while (s.phase === 'stage2-selection') {
    go({ t: 'S2_SELECT', sel: [s.s2Rem[0][0], s.s2Rem[1][0]] })
    go({ t: 'S2_TO_REVEAL' })
    go({ t: 'S2_NEXT_ROUND' })
  }
  go({ t: 'INTERVAL_CONTINUE' })
  for (let turn = 0; turn < 2; turn++) {
    for (let k = 0; k < 12; k++) {
      go({ t: 'S3_REVEAL' })
      go({ t: 'S3_JUDGE', verdict: 'correct' })
    }
    go({ t: 'S3_END_TURN', team: s.s3Team })
  }
  return s.usedQuestionIds
}

describe('gamesLeft', () => {
  it('حسابٌ جديد: أضيق المستويات لا مجموعها', () => {
    expect(gamesLeft(CAT, new Set())).toBe(Math.min(...sizes()))
  })

  it('يلعب الفئة حتى آخر رقمها بلا سؤالٍ مكرّر، ثمّ يصير صفراً', () => {
    const used = new Set<string>()
    const total = gamesLeft(CAT, used)
    for (let game = 0; game < total; game++) {
      expect(gamesLeft(CAT, used)).toBe(total - game)
      for (const level of LEVELS) {
        const q = drawOne(CAT, level, used)
        expect(used.has(q.id)).toBe(false)
        used.add(q.id)
      }
    }
    expect(gamesLeft(CAT, used)).toBe(0)
  })

  it('ما يظهر في الديربي والحق ما تلحق لا يُنقص شيئاً', () => {
    const derby = new Set(DERBY_LEVELS.flatMap((l) => poolByCatLevel(CAT, l).map((q) => q.id)))
    expect(gamesLeft(CAT, derby)).toBe(Math.min(...sizes()))
  })

  it('جلسةٌ كاملة تُنقص فئات اللوح لعبةً واحدة، وغيرُها كما هو', () => {
    const cats = playableCategories()
    setDerbyCategories(cats)
    const board = cats.slice(0, 6)
    const before = new Map(cats.map((c) => [c, gamesLeft(c, new Set())]))
    const used = playGame(board, new Set())
    expect(used.size).toBeGreaterThan(18 + 20) // المراحل الثلاث لُعبت فعلاً
    for (const c of cats) expect(gamesLeft(c, used)).toBe(before.get(c)! - (board.includes(c) ? 1 : 0))
  })

  it('المحجوز ببلاغٍ لا يُعدّ، وأسئلة فئةٍ أخرى لا تمسّ الرقم', () => {
    const other = new Set(poolByCatLevel('علوم واختراعات', 'سهل').map((q) => q.id))
    expect(gamesLeft(CAT, other)).toBe(Math.min(...sizes()))
    setBlockedQuestionIds(
      poolByCatLevel(CAT, 'صعب')
        .slice(2)
        .map((q) => q.id),
    )
    expect(gamesLeft(CAT, new Set())).toBe(2)
  })

  it('تمييز العدد', () => {
    expect([0, 1, 2, 3, 10, 11, 29, 103].map(gamesLeftLabel)).toEqual([
      'خلصت',
      'باقي لعبة',
      'باقي لعبتين',
      'باقي 3 ألعاب',
      'باقي 10 ألعاب',
      'باقي 11 لعبة',
      'باقي 29 لعبة',
      'باقي 103 ألعاب',
    ])
  })
})
