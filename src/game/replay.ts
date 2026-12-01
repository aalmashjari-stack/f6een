import type { Question } from './types'
import type { GameState, SetupInput, StoredState } from './session'
import { createSession, loadUsedIds } from './session'
import { playableById } from './bank'

/**
 * إعادة لعبةٍ سابقة — طلب علي ١ ديسمبر ٢٠٢٦: «نفس اللعبة بالضبط نفس الفئات
 * و نفس الاسئلة بالضبط».
 *
 * **المحرّك نفسه لا محرّكٌ ثانٍ.** الإعادة جلسةٌ عاديّة بفرقها وفئاتها، وفيها
 * سيناريو (`ReplayScript`) يقول لكلّ موضع سحبٍ أيَّ سؤالٍ ظهر فيه أوّل مرّة:
 * خليّة اللوح، وجولة الديربي بترتيبها، وسؤال الحسم. والحق ما تلحق لا يحتاج
 * سيناريو — طابورُه محفوظٌ كاملاً في الجلسة، فيُعاد هو نفسه.
 *
 * وقرارات علي فيه:
 * - **المعدَّل بنسخته الجديدة، والمحذوف يُسحب بدله** من فئته ومستواه —
 *   `playableById` يردّ السؤال كما يُلعب الآن أو لا شيء، فيسحب المحرّك.
 * - **المنسحبة تُعاد كاملة، والجديد يثبت مع اللعبة**: ما لم يُبلغ أوّل مرّة
 *   يُسحب في الإعادة، والإعادةُ نفسها جلسةٌ محفوظة؛ فالإعادة التالية تبني
 *   سيناريوها من الأصل **ومن إعاداته كلّها** (`mergePlayed`) — الأقدم أوّلاً.
 *   فلا تصير لعبةٌ واحدة ألعاباً بلا حدّ.
 * - **نفس الفرق واللاعبين** — ومعها عددُ جولات الديربي نفسه.
 */
export interface ReplayScript {
  /** معرّف الجلسة الأصل على الخادم (`sessions.replay_of`). */
  of: string
  /** سؤالُ كلّ خليّة — `cellKey` ← معرّف. */
  s1: Record<string, string>
  /** أسئلة الديربي بترتيبها، والختاميّة («بطل الديربي») آخرها. */
  s2: string[]
  /** أسئلة الحسم بترتيبها. */
  tie: string[]
}

/** ما ظهر في جلسةٍ واحدة، موضعاً موضعاً — مقروءاً من لقطتها المحفوظة. */
export interface Played {
  s1: Record<string, string>
  s2: string[]
  s3: Question[]
  tie: string[]
}

/**
 * يقرأ من لقطة جلسةٍ ما ظهر في كلّ موضع.
 *
 * لا حقلَ يقول «هذا سؤال الديربي»؛ والترتيبُ يقوله: `askedQuestionIds` تُبنى
 * في نقطةٍ واحدة (`burn`) بترتيب العرض، والمراحل متتابعة. فأوّلها أسئلةُ
 * اللوح بترتيب `s1Played`، ثمّ الديربي، ثمّ ما عُرض من طابور الحق ما تلحق،
 * ثمّ الحسم. والطابور يُؤخذ **كاملاً** — بما لم يُعرض منه — فمن أسرع في
 * الإعادة بلغ أسئلةً من اللعبة نفسها قبل أن يُسحب جديد.
 */
export function playedOf(st: StoredState): Played {
  const asked = st.askedQuestionIds ?? []
  const n1 = st.s1Played.length
  const s1: Record<string, string> = {}
  st.s1Played.forEach((k, i) => {
    if (asked[i]) s1[k] = asked[i]
  })
  const shown = new Set(st.s3Queue.slice(0, st.s3Pos).map((q) => q.id))
  const rest = asked.slice(n1)
  const first = rest.findIndex((id) => shown.has(id))
  let last = -1
  rest.forEach((id, i) => {
    if (shown.has(id)) last = i
  })
  return {
    s1,
    s2: first === -1 ? rest : rest.slice(0, first),
    s3: st.s3Queue,
    tie: last === -1 ? [] : rest.slice(last + 1),
  }
}

/**
 * سيناريو واحد من جلساتٍ عدّة — الأصل ثمّ إعاداته بترتيب الزمن.
 *
 * لكلّ موضع: **أوّل مرشّحٍ صالحٍ الآن** — الأصل إن بقي سؤاله، وإلّا ما سُحب
 * بدله في أوّل إعادة. وسؤال اللوح يُشترط بقاؤه في فئته: سؤالٌ نُقل من اللوحة
 * إلى فئةٍ أخرى لا يُعرض تحت خليّةٍ ليست له.
 */
export function mergePlayed(of: string, list: Played[]): { script: ReplayScript; s3: Question[] } {
  const ok = (id: string | undefined, category?: string): id is string => {
    if (!id) return false
    const q = playableById(id)
    return q !== null && (category === undefined || q.category === category)
  }

  const s1: Record<string, string> = {}
  for (const p of list)
    for (const [k, id] of Object.entries(p.s1))
      if (!(k in s1) && ok(id, k.slice(0, k.lastIndexOf('|')))) s1[k] = id

  const slots = (pick: (p: Played) => string[]): string[] => {
    const out: string[] = []
    const n = Math.max(0, ...list.map((p) => pick(p).length))
    for (let i = 0; i < n; i++) out.push(list.map((p) => pick(p)[i]).find((id) => ok(id)) ?? '')
    return out
  }

  /* الطابور: اتّحادٌ بالترتيب — الأصل ثمّ ما زادته كلّ إعادة حين نفد — وكلُّ
     سؤالٍ بنسخته الجارية، والمحذوف يسقط فيتقدّم ما بعده. */
  const seen = new Set<string>()
  const s3: Question[] = []
  for (const p of list)
    for (const q of p.s3) {
      if (seen.has(q.id)) continue
      seen.add(q.id)
      const now = playableById(q.id)
      if (now) s3.push(now)
    }

  return { script: { of, s1, s2: slots((p) => p.s2), tie: slots((p) => p.tie) }, s3 }
}

/** مدخلات الإعداد كما كانت في الأصل — الفرق واللاعبون والقرعة والفئات. */
export function replayInput(src: StoredState): SetupInput {
  return {
    teamNames: [src.teams[0].name, src.teams[1].name],
    players: [src.teams[0].players.map((p) => p.name), src.teams[1].players.map((p) => p.name)],
    startingTeam: src.startingTeam,
    categories: src.s1Categories.map((c) => c.name),
  }
}

/**
 * جلسة الإعادة. `sources` الأصل أوّلاً ثمّ إعاداته بترتيب الزمن.
 *
 * ذاكرة الحساب تمضي كما في أيّ جلسة: ما يُعاد سُمع الآن فيُختم بزمنه، وما
 * يُسحب جديداً يدخلها — فلا تُفسد الإعادةُ سحبَ الجلسات القادمة، بل تخبرها
 * بالحقيقة.
 */
export function createReplaySession(
  of: string,
  sources: StoredState[],
  used: Set<string> = loadUsedIds(),
): GameState {
  const { script, s3 } = mergePlayed(of, sources.map(playedOf))
  const s = createSession(replayInput(sources[0]), used)
  /* طابورٌ أقصر من ستّين (حُذف منه) يُكمله المحرّك حين ينفد — `ensureS3Queue`. */
  return { ...s, s3Queue: s3.length > 0 ? s3 : s.s3Queue, replay: script }
}
