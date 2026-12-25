import type { Level, Mark, Question, TeamId } from './types'
import { familiesOf, playableById } from './bank'
import { drawDerby, drawOne, drawStage3Queue } from './draw'
import {
  GameState,
  QuestionResult,
  SetupInput,
  StageKey,
  STAGE1_CONSULT_MS,
  STAGE1_LEVEL_POINTS,
  STAGE1_QUESTIONS,
  STAGE2_CORRECT,
  STAGE2_FINAL_CORRECT,
  STAGE2_FINAL_WRONG,
  STAGE2_TIMER_MS,
  STAGE2_WRONG,
  STAGE3_POINTS,
  STAGE3_TIMER_MS,
  TIEBREAK_POINTS,
  cellKey,
  createSession,
  stageOfPhase,
} from './session'
import { firstLetter, isLettersCategory } from './letters'
import { STAGE1_CHARADE_MS, isCharadesCategory } from './charades'

export type Action =
  | { t: 'START'; input: SetupInput }
  /* حالةٌ جاهزة تحلّ محلّ القائمة — استئنافُ جلسةٍ من الخادم، أو بدءُ جلسةٍ
     أنشأها `start_session` بعد الخصم. الحالة المعادة منه قد تكون جلسةً
     مفتوحةً سابقة لا التي أُرسلت (نافذة الاستكمال)، ولهذا تُبنى الحالة
     خارج المخفّض ثمّ تُسلَّم إليه بدل أن يبنيها من المدخلات. */
  | { t: 'RESUME'; state: GameState }
  /* `at` = الآن بالميلي ثانية، تعطيه الشاشة: منه يُحسب موعد انتهاء المؤقّت
     المحفوظ مع الجلسة. بلا `at` لا موعد — كما في الاختبارات القديمة. */
  | { t: 'S1_PICK'; category: string; level: Level; at?: number } // خليّة من لوح الجولة الجماعية
  /* وقفت بلاطةُ الحروف على حرف السؤال ← السؤال، ومنه يبدأ التشاور. الشاشة
     تعطي `at` لأنّ المؤقّت لا يبدأ قبل أن تقف البلاطة — وإلّا أكلت الحركةُ
     من وقت الفريق. */
  | { t: 'S1_LETTER_DONE'; at?: number }
  /* «ابدأ» في شاشة الرمز: الممثّل مسح وقرأ وقال مستعدّ ← التمثيل، ومنه يبدأ
     المؤقّت. ضغطةُ الحكم لا مؤقّت: اختيارُ الممثّل والمسحُ لا يُحاسَب عليهما
     الفريق (SPEC §٤ «ولا كلمة»). */
  | { t: 'S1_CHARADE_START'; at?: number }
  /* انتهى المقطع أوّل مرّة (أو تعذّر تشغيله) ← يبدأ التشاور. */
  | { t: 'S1_CLIP_DONE'; at: number }
  | { t: 'S1_TO_REVEAL' } // انتهى التشاور وأجاب صاحب الدور ← كشف
  | { t: 'S1_SCORE'; team: TeamId | null }
  /* كأخته في الجولة الجماعية: يبدأ مؤقّت الديربي بعد أن يُسمع المقطع. */
  | { t: 'S2_CLIP_DONE'; at: number }
  | { t: 'S2_TO_REVEAL' } // انتهى مؤقت الديربي ← كشف
  | { t: 'INTERVAL_CONTINUE' }
  | { t: 'S2_SELECT'; sel: [number, number]; at?: number } // اختيار اللاعبَين (بعد التشويق)
  | { t: 'S2_SET_MARK'; who: 0 | 1; mark: Mark }
  | { t: 'S2_NEXT_ROUND' }
  | { t: 'S3_START'; at: number } // «ابدأ الآن» — تنطلق الساعة
  | { t: 'S3_REVEAL' }
  | { t: 'S3_JUDGE'; verdict: 'correct' | 'wrong' }
  /* `team` = الفريق الذي انتهت ساعته. فعلٌ متأخّر من شاشةٍ ذهبت — أو
     مكرَّر — كان يُنهي دور الفريق التالي أيضاً. */
  | { t: 'S3_END_TURN'; team: TeamId } // انتهت الثلاثون ثانية
  | { t: 'TIEBREAK_SPIN' }
  | { t: 'TIEBREAK_PICK'; team: TeamId | 'none' }
  /* تصحيحُ الحكم: ±5 بجانب نقاط الفريق، في أي طور. لا يحرّك الشاشة ولا
     يمسّ السؤال — يعدّل الرقم وحده. */
  | { t: 'ADJUST'; team: TeamId; delta: number }
  | { t: 'REPORT_QUESTION'; id: string }
  | { t: 'NEW_GAME' }

/**
 * ما لا يُسحب في هذه الجلسة مهما ضاق المخزون: ما عُرض فيها، وأوراق الحق ما
 * تلحق التي لم تُعرض بعد (محجوزة فلا تُسحب لمرحلة أخرى). هذه القيود صلبة
 * في `draw.ts`، وذاكرةُ الحساب ليّنة تُعاد من أقدمها — انظر `DrawGuards`.
 */
const excludedIds = (s: GameState): Set<string> =>
  new Set([...s.askedQuestionIds, ...s.s3Queue.slice(s.s3Pos).map((q) => q.id), ...scriptIds(s)])

/** أسئلة السيناريو كلُّها في إعادة لعبة — محجوزةٌ لمواضعها فلا يأخذها سحبٌ بديل قبلها. */
const scriptIds = (s: GameState): string[] =>
  s.replay ? [...Object.values(s.replay.s1), ...s.replay.s2, ...s.replay.tie].filter(Boolean) : []

/**
 * سؤالُ هذا الموضع في إعادة لعبة (`replay.ts`) — بنسخته الجارية — أو `null`
 * فيُسحب كما في أيّ جلسة: لعبةٌ جديدة، أو موضعٌ لم يُبلغ أوّل مرّة، أو سؤالٌ
 * حُذف منذ ذلك. ولا يُعرض ما ظهر في هذه الجلسة: «لا سؤال يظهر مرّتين» تبقى.
 */
const scripted = (
  s: GameState,
  id: string | undefined,
  category?: string,
  clips = category !== undefined,
): Question | null => {
  if (!id || s.askedQuestionIds.includes(id)) return null
  const q = playableById(id)
  /* الحسم بلا مشغّل: سؤالٌ صار بمقطعٍ منذ اللعبة الأولى لا يصلح له. */
  if (!q || (q.clip && !clips)) return null
  return category === undefined || q.category === category ? q : null
}

/** قوالب ممنوعة الآن: ما ظهر في الجلسة + ما ينتظر دوره في طابور الحق ما تلحق. */
const guardedFamilies = (s: GameState): Set<string> => {
  const fams = new Set(s.spentFamilies)
  for (const q of s.s3Queue.slice(s.s3Pos)) for (const fam of familiesOf(q)) fams.add(fam)
  /* وقوالبُ السيناريو في الإعادة: سؤالٌ يُسحب بدل محذوفٍ لا يأخذ قالبَ سؤالٍ ينتظر موضعه. */
  for (const id of scriptIds(s)) {
    const q = s.askedQuestionIds.includes(id) ? null : playableById(id)
    if (q) for (const fam of familiesOf(q)) fams.add(fam)
  }
  return fams
}

/** كم ورقةً تُضاف حين ينفد طابور الحق ما تلحق — دفعةٌ صغيرة لا ستّون: ما يُسحب هنا نادرٌ أصلاً. */
const S3_REFILL = 10

/**
 * الطابور لا ينفد. الستّون التي تُسحب عند الإنشاء تكفي دورين عاديّين
 * (١٥–٢١ لكلّ فريق)، لكنّ حكماً سريع الضغط مع فريقٍ يعرف الإجابات قد يمرّ
 * ثلاثين سؤالاً في خمسٍ وأربعين ثانية — فينتهي الفريق الثاني إلى «نفد الطابور»
 * وزرٍّ معطَّل وساعةٍ تكمل عدّها على لا شيء. فحين تُستهلك آخر ورقة تُسحب
 * دفعةٌ جديدة بالشروط نفسها (سهل ومتوسط، من المشحون، بلا محروق ولا قالبٍ
 * مطروق)، والبنك محلّيّ فلا شبكة تُنتظر.
 */
const ensureS3Queue = (s: GameState): GameState => {
  if (s.s3Pos < s.s3Queue.length) return s
  /* الذاكرة ليّنة والطابور القديم وأسئلةُ الجلسة صلبة: حسابٌ استنفد
     المخزون يأخذ أقدم ما سمع، لا شاشة «نفد الطابور». */
  const excluded = new Set([...s.askedQuestionIds, ...s.s3Queue.map((q) => q.id)])
  const more = drawStage3Queue(S3_REFILL, s.usedQuestionIds, guardedFamilies(s), excluded)
  return more.length > 0 ? { ...s, s3Queue: [...s.s3Queue, ...more] } : s
}

/**
 * يحرق سؤالاً عُرض للتوّ: معرّفه وقالبه وموضعه في سجلّ الجلسة.
 * بمجموعة جديدة لا بتعديل القديمة — المحرك نقيّ، والحفظ في التخزين أثرٌ
 * جانبي يقع في App عند تغيّر الحالة، لا هنا.
 *
 * وهي **النقطة الوحيدة** التي يمرّ بها كل سؤال يُعرض، في المراحل الثلاث
 * وفي سؤال الحسم — فسجلّ «أسئلة هذه الجلسة» يُبنى هنا لا في كل شاشة.
 */
const burn = (s: GameState, q: Question): GameState => {
  /* الحذفُ قبل الإضافة: المجموعة تحفظ ترتيب الإدراج، و`add` لمعرّفٍ قائم لا
     يحرّكه — فالسؤالُ المعاد بعد نفاد الخليّة كان يبقى «الأقدم» أبداً ويُسحب
     هو نفسه في كلّ جلسة (SPEC ٨: التكرار يقع على أقدم ما سُمع). */
  const usedQuestionIds = new Set(s.usedQuestionIds)
  usedQuestionIds.delete(q.id)
  usedQuestionIds.add(q.id)
  const fresh = familiesOf(q).filter((fam) => !s.spentFamilies.includes(fam))
  const spentFamilies = fresh.length === 0 ? s.spentFamilies : [...s.spentFamilies, ...fresh]
  const askedQuestionIds = s.askedQuestionIds.includes(q.id)
    ? s.askedQuestionIds
    : [...s.askedQuestionIds, q.id]
  return { ...s, usedQuestionIds, askedQuestionIds, spentFamilies }
}

/** نتيجةُ السؤال كما حكم الحكم — انظر `QuestionResult`. */
const record = (
  s: GameState,
  q: Question | null | undefined,
  st: QuestionResult['st'],
  r: QuestionResult['r'],
): GameState => (q ? { ...s, results: { ...s.results, [q.id]: { st, r } } } : s)

/** كل نقطة تُسجَّل مرّتين: في مجموع الفريق، وفي عمود مرحلتها لشاشة الختام. */
const addScore = (s: GameState, team: TeamId, delta: number, stage: StageKey): GameState => {
  const teams = [...s.teams] as GameState['teams']
  teams[team] = { ...teams[team], score: teams[team].score + delta }
  const bucket = [...s.stagePoints[stage]] as [number, number]
  bucket[team] += delta
  return { ...s, teams, stagePoints: { ...s.stagePoints, [stage]: bucket } }
}

/** موعدُ انتهاء التشاور — وسؤالُ المقطع يبدأ وقتُه بعد أن يُسمع (`S1_CLIP_DONE`). */
const consultEndsAt = (q: Question | null, at: number | undefined): number | null =>
  at === undefined || q?.clip ? null : at + STAGE1_CONSULT_MS

export function reducer(state: GameState | null, action: Action): GameState | null {
  switch (action.t) {
    case 'START':
      return createSession(action.input)

    case 'RESUME':
      return action.state

    case 'NEW_GAME':
      return null

    /* ---------------- خليّة من لوح الجولة الجماعية ---------------- */
    /* الخليّة تُقفل هنا لا عند التنقيط: السؤال سُحب وظهر، فإبقاؤها مفتوحة
       يعرض سؤالاً محروقاً لو رجع الحكم إلى اللوح بزرّ الخلف. */
    case 'S1_PICK': {
      if (!state || state.phase !== 'stage1-board') return state
      const key = cellKey(action.category, action.level)
      if (state.s1Played.includes(key)) return state
      const q =
        scripted(state, state.replay?.s1[key], action.category) ??
        drawOne(
          action.category,
          action.level,
          state.usedQuestionIds,
          excludedIds(state),
          guardedFamilies(state),
        )
      const next = {
        ...burn(state, q),
        s1Cell: { category: action.category, level: action.level },
        s1Played: [...state.s1Played, key],
        currentCategory: action.category,
        currentQuestion: q,
      }
      /* فئة «حروف»: بلاطةٌ تقف على حرف الجواب قبل السؤال، والمؤقّت ينتظرها.
         الحرف يُشتقّ من الجواب هنا لا يُختار — انظر `letters.ts`؛ وجوابٌ بلا
         حرفٍ عربيّ (لا يقع، و`check-drafts` يردّه) يمرّ إلى السؤال مباشرة. */
      if (isLettersCategory(action.category) && firstLetter(q.answer) !== null)
        return { ...next, timerEndsAt: null, phase: 'stage1-letter' }
      /* فئة «ولا كلمة»: رمزٌ يمسحه الممثّل قبل أن يبدأ شيء، والكلمة لا تظهر
         على الشاشة الكبيرة حتى الكشف — انظر `charades.ts`. */
      if (isCharadesCategory(action.category)) return { ...next, timerEndsAt: null, phase: 'stage1-charade' }
      return {
        ...next,
        timerEndsAt: consultEndsAt(q, action.at),
        phase: 'stage1-question',
      }
    }

    case 'S1_LETTER_DONE': {
      if (!state || state.phase !== 'stage1-letter') return state
      return {
        ...state,
        timerEndsAt: consultEndsAt(state.currentQuestion, action.at),
        phase: 'stage1-question',
      }
    }

    case 'S1_CHARADE_START': {
      if (!state || state.phase !== 'stage1-charade') return state
      return {
        ...state,
        timerEndsAt: action.at === undefined ? null : action.at + STAGE1_CHARADE_MS,
        phase: 'stage1-question',
      }
    }

    case 'S1_CLIP_DONE': {
      /* «أعد المقطع» لا يعيد الوقت: الموعد يُكتب مرّةً واحدة. */
      if (!state || state.phase !== 'stage1-question' || !state.currentQuestion?.clip) return state
      if (state.timerEndsAt !== null) return state
      return { ...state, timerEndsAt: action.at + STAGE1_CONSULT_MS }
    }

    case 'S1_TO_REVEAL': {
      if (!state || state.phase !== 'stage1-question') return state
      return { ...state, timerEndsAt: null, phase: 'stage1-reveal' }
    }

    case 'S2_CLIP_DONE': {
      if (!state || state.phase !== 'stage2-question' || !state.currentQuestion?.clip) return state
      if (state.timerEndsAt !== null) return state
      return { ...state, timerEndsAt: action.at + STAGE2_TIMER_MS }
    }

    case 'S2_TO_REVEAL': {
      if (!state || state.phase !== 'stage2-question') return state
      return { ...state, timerEndsAt: null, phase: 'stage2-reveal' }
    }

    /* ---------------- تنقيط الجولة الجماعية ---------------- */
    case 'S1_SCORE': {
      if (!state || !state.s1Cell) return state
      if (state.phase !== 'stage1-reveal' && state.phase !== 'stage1-question') return state
      /* النقاط لمن أجاب لا لصاحب الدور (قرار علي ٥ سبتمبر ٢٠٢٦): الحكم يختار
         الفريق من اسمه، و`null` تعني أنّ أحداً لم يُصب. */
      let s = record(state, state.currentQuestion, 1, action.team !== null ? 'c' : 'n')
      if (action.team !== null) s = addScore(s, action.team, STAGE1_LEVEL_POINTS[state.s1Cell.level], 's1')

      const nextIndex = s.s1Index + 1
      const rest = {
        s1Index: nextIndex,
        s1Cell: null,
        currentCategory: null,
        currentQuestion: null,
        timerEndsAt: null,
      }
      if (nextIndex < STAGE1_QUESTIONS) return { ...s, ...rest, phase: 'stage1-board' as const }
      // انتهت المرحلة ١ → فاصل ثم الديربي
      return {
        ...s,
        ...rest,
        intervalNext: 'stage2-selection',
        phase: 'interval',
      }
    }

    /* ---------------- الفاصل ---------------- */
    case 'INTERVAL_CONTINUE': {
      if (!state || state.phase !== 'interval') return state
      /* فاصلُ التعادل يقرّر وجهته من النتيجة **لحظةَ المتابعة** لا لحظةَ دخوله:
         تصحيحُ الحكم (`ADJUST`) على شاشة الفاصل يفكّ التعادل، فكان السؤال
         الحاسم يُلعب بين فريقين غير متعادلين وقد يقلب النتيجة. */
      if (state.intervalNext === 'tiebreak' && state.teams[0].score !== state.teams[1].score)
        return { ...state, phase: 'endgame' }
      return { ...state, phase: state.intervalNext }
    }

    /* ---------------- اختيار لاعبَي الديربي ---------------- */
    case 'S2_SELECT': {
      /* حارس المرحلة: مؤقّتُ التشويق قد يطلق الاختيار بعد أن يكون الحكم
         قد أنهى الجلسة أو انتقلت الشاشة — فلا يُسحب سؤالٌ ويُحرق لشاشةٍ ذهبت. */
      if (!state || state.phase !== 'stage2-selection') return state
      // إزالة المختارَين من دورة كل فريق؛ إعادة تعبئة الدورة إن فرغت
      const rem: [number[], number[]] = [
        state.s2Rem[0].filter((i) => i !== action.sel[0]),
        state.s2Rem[1].filter((i) => i !== action.sel[1]),
      ]
      for (const t of [0, 1] as const)
        if (rem[t].length === 0) rem[t] = state.teams[t].players.map((_, i) => i)
      /* السؤال يُسحب هنا لا في شاشةٍ تالية: الديربي بلا اختيار تصنيف منذ
         ٤ سبتمبر ٢٠٢٦ (SPEC ٥)، فلم يبقَ بين اختيار اللاعبين والسؤال شيء.
         ومخزونه سهل ومتوسط من فئاته (١٥ سبتمبر) — انظر `drawDerby`. */
      /* في الإعادة: سؤالُ الجولة بترتيبها — وعددُ المواجهات قبلها هو رقمها، والختاميّة منها. */
      const q =
        scripted(state, state.replay?.s2[state.s2Pairs.length], undefined, true) ??
        drawDerby(state.usedQuestionIds, excludedIds(state), guardedFamilies(state), true)
      return {
        ...burn(state, q),
        s2Sel: action.sel,
        s2Rem: rem,
        s2Pairs: [...state.s2Pairs, action.sel],
        s2Marks: ['صمت', 'صمت'],
        currentCategory: null,
        currentQuestion: q,
        timerEndsAt: action.at === undefined || q.clip ? null : action.at + STAGE2_TIMER_MS,
        phase: 'stage2-question',
      }
    }

    case 'S2_SET_MARK': {
      if (!state || (state.phase !== 'stage2-question' && state.phase !== 'stage2-reveal')) return state
      const marks = [...state.s2Marks] as [Mark, Mark]
      marks[action.who] = action.mark
      /* لاعب واحد على الأكثر يحمل علامة في الجولة (القسم ٥): من بادر أولاً هو صاحب
         الإجابة وحده — إن أصاب أخذ +20، وإن أخطأ خُصم منه وانتهت الجولة ولم يرثها خصمه.
         الشاشة كانت تسمح بتعليم الاثنين فتُخالف القاعدة بضغطتين.
         آخر ضغطة تفوز: الحكم صحّح نفسه، فيُفرَّغ الآخر بدل حجب الضغطة بلا تفسير. */
      if (action.mark !== 'صمت') {
        const other = (1 - action.who) as 0 | 1
        marks[other] = 'صمت'
      }
      return { ...state, s2Marks: marks }
    }

    case 'S2_NEXT_ROUND': {
      if (!state || !state.s2Sel) return state
      if (state.phase !== 'stage2-question' && state.phase !== 'stage2-reveal') return state
      const sel = state.s2Sel
      // تطبيق النقاط والإحصاء
      const marks = state.s2Marks
      let s = record(
        state,
        state.currentQuestion,
        2,
        marks.includes('صح') ? 'c' : marks.includes('غلط') ? 'w' : 'n',
      )
      const correctByPlayer = { ...s.correctByPlayer }
      const wrongByPlayer = { ...s.wrongByPlayer }
      for (const who of [0, 1] as const) {
        const teamId = who as TeamId
        const mark = s.s2Marks[who]
        const playerIdx = sel[who]
        const player = s.teams[teamId].players[playerIdx]
        if (mark === 'صح') {
          s = addScore(s, teamId, s.s2Final ? STAGE2_FINAL_CORRECT : STAGE2_CORRECT, 's2')
          correctByPlayer[player.id] = (correctByPlayer[player.id] ?? 0) + 1
        } else if (mark === 'غلط') {
          s = addScore(s, teamId, s.s2Final ? STAGE2_FINAL_WRONG : STAGE2_WRONG, 's2')
          wrongByPlayer[player.id] = (wrongByPlayer[player.id] ?? 0) + 1
        }
      }
      s = { ...s, correctByPlayer, wrongByPlayer }

      const nextIndex = s.s2Index + 1
      if (nextIndex < s.s2Rounds) {
        return {
          ...s,
          s2Index: nextIndex,
          s2Sel: null,
          currentCategory: null,
          currentQuestion: null,
          phase: 'stage2-selection',
        }
      }
      /* انتهت الجولات العاديّة → «بطل الديربي» (قرار علي ١٧ أكتوبر ٢٠٢٦): جولةٌ
         ختاميّة واحدة بنقاط مضاعفة، والثنائيّ يُختار في الشاشة بـ`pickChampions`. */
      if (!s.s2Final) {
        return {
          ...s,
          s2Index: nextIndex,
          s2Sel: null,
          s2Final: true,
          currentCategory: null,
          currentQuestion: null,
          phase: 'stage2-selection',
        }
      }
      // انتهى الديربي ببطله → فاصل ثم الحق ما تلحق. ومن أصاب سؤاله يُحفظ لتاج الختام.
      const champ = ([0, 1] as const).find((w) => marks[w] === 'صح')
      return {
        ...s,
        s2Final: false,
        s2Champion: champ === undefined ? null : { team: champ, player: sel[champ] },
        s2Index: nextIndex,
        s2Sel: null,
        currentCategory: null,
        currentQuestion: null,
        intervalNext: 'stage3-play',
        phase: 'interval',
      }
    }

    /* ---------------- الحق ما تلحق ---------------- */
    case 'S3_START': {
      if (!state || state.phase !== 'stage3-play' || state.timerEndsAt !== null) return state
      return { ...state, timerEndsAt: action.at + STAGE3_TIMER_MS }
    }

    case 'S3_REVEAL': {
      /* الكشف في الحق ما تلحق وفي سؤال الحسم — الشاشتان تستعملان الفعل نفسه. */
      if (!state || (state.phase !== 'stage3-play' && state.phase !== 'tiebreak')) return state
      return { ...state, s3Revealed: true }
    }

    case 'S3_JUDGE': {
      /* لا حكمَ على ما لم يُكشف: زرّا ✓/✗ لا يظهران إلّا بعد الكشف، والحارس
         هنا يمنع ضغطةً مزدوجة من أن تحكم على السؤال التالي وهو ما زال مطويّاً. */
      if (!state || state.phase !== 'stage3-play' || !state.s3Revealed) return state
      let s = record(state, state.s3Queue[state.s3Pos], 3, action.verdict === 'correct' ? 'c' : 'w')
      if (action.verdict === 'correct') s = addScore(s, s.s3Team, STAGE3_POINTS, 's3')
      const counts = [...s.s3Counts[action.verdict]] as [number, number]
      counts[s.s3Team] += 1
      s = { ...s, s3Counts: { ...s.s3Counts, [action.verdict]: counts } }
      // السؤال ظهر على الشاشة فيُحرق الآن، أصيب أم لا (القسم ٨).
      // الحرق هنا لا عند سحب الطابور، حتى لا يحترق الاحتياطي الذي لم يُعرض.
      const shown = s.s3Queue[s.s3Pos]
      if (shown) s = burn(s, shown)
      return ensureS3Queue({ ...s, s3Pos: s.s3Pos + 1, s3Revealed: false })
    }

    case 'S3_END_TURN': {
      if (!state || state.phase !== 'stage3-play' || action.team !== state.s3Team) return state
      const done = state.s3Done.includes(state.s3Team) ? state.s3Done : [...state.s3Done, state.s3Team]
      // السؤال المعروض لحظة انتهاء الوقت ظهر على الشاشة (القسم ٨): يُحرق ويُتجاوز
      // كي لا يبدأ به الفريق التالي من جديد. الحكم يفعل هذا عند كل سؤال، أما هنا
      // فالوقت هو من أنهى الدور والسؤال الجاري لم يُحكَم بعد.
      let s = state
      const shown = s.s3Queue[s.s3Pos]
      /* انتهى الوقت والسؤال معروضٌ بلا حكم: لم يُصبه أحد. */
      if (shown) s = { ...burn(record(s, shown, 3, 'n'), shown), s3Pos: s.s3Pos + 1 }
      if (done.length < 2) {
        const nextTeam = (1 - s.s3Team) as TeamId
        return ensureS3Queue({ ...s, s3Team: nextTeam, s3Done: done, s3Revealed: false, timerEndsAt: null })
      }
      // انتهى الفريقان → تعادل؟ فاصل تعادل : ختام
      // يمرّ بالفاصل أولاً: القفز المباشر إلى سؤال حاسم بلا إنذار يفاجئ المتسابقين
      // ولا يعرفون أنهم في سؤال فاصل ولا ما قواعده.
      if (s.teams[0].score === s.teams[1].score) {
        return {
          ...s,
          s3Done: done,
          currentCategory: null,
          currentQuestion: null,
          s3Revealed: false,
          timerEndsAt: null,
          intervalNext: 'tiebreak',
          phase: 'interval',
        }
      }
      return { ...s, s3Done: done, timerEndsAt: null, phase: 'endgame' }
    }

    /* ---------------- فاصل التعادل ---------------- */
    case 'TIEBREAK_SPIN': {
      /* سؤالٌ واحد في كلّ مرّة: سحبٌ ثانٍ وسؤالٌ معروض يحرق ورقةً لم تُقرأ. */
      if (!state || state.phase !== 'tiebreak' || state.currentQuestion) return state
      /* والشرط نفسه بين أسئلة الحسم: تصحيحٌ فكّ التعادل يُنهي اللعبة. */
      if (state.teams[0].score !== state.teams[1].score) return { ...state, phase: 'endgame' }
      /* مثل الديربي تماماً (قرار علي ٢٥ سبتمبر ٢٠٢٦): سهل ومتوسط من فئات
         الديربي بلا اختيار تصنيف. كان صعباً من فئةٍ عشوائية بين الفئات كلّها. */
      /* في الإعادة: أسئلة الحسم بترتيبها — ورقمُ هذا ما حُكم قبله منها. */
      const tieShown = Object.values(state.results).filter((r) => r.st === 4).length
      const q =
        scripted(state, state.replay?.tie[tieShown]) ??
        drawDerby(state.usedQuestionIds, excludedIds(state), guardedFamilies(state))
      return {
        ...burn(state, q),
        currentCategory: q.category,
        currentQuestion: q,
        s3Revealed: false,
      }
    }

    case 'TIEBREAK_PICK': {
      if (!state || state.phase !== 'tiebreak' || !state.currentQuestion) return state
      let s = record(state, state.currentQuestion, 4, action.team !== 'none' ? 'c' : 'n')
      if (action.team !== 'none') s = addScore(s, action.team, TIEBREAK_POINTS, 'tie')
      // إن بقي التعادل (لا أحد أصاب) نعيد سؤالاً آخر
      if (s.teams[0].score === s.teams[1].score) {
        return { ...s, currentQuestion: null, currentCategory: null, s3Revealed: false, phase: 'tiebreak' }
      }
      return { ...s, phase: 'endgame' }
    }

    /* تصحيحُ الحكم. يمرّ بالمخفّض كأي فعل فيُحفظ مع الجلسة — ولو عُدّل
       الرقم في الواجهة لعاد الخطأُ عند أوّل استئناف. ولا حدَّ عند الصفر:
       نقاط الفريق تنزل تحته أصلاً بخطأ الديربي (`STAGE2_WRONG`). */
    case 'ADJUST': {
      if (!state) return state
      return addScore(state, action.team, action.delta, stageOfPhase(state))
    }

    case 'REPORT_QUESTION': {
      if (!state) return state
      if (state.reportedQuestionIds.includes(action.id)) return state
      return { ...state, reportedQuestionIds: [...state.reportedQuestionIds, action.id] }
    }

    default:
      return state
  }
}
