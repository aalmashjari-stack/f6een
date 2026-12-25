import {
  STAGE2_CORRECT,
  STAGE2_FINAL_CORRECT,
  STAGE2_FINAL_WRONG,
  STAGE2_WRONG,
  type GameState,
} from '../game/session'
import type { Action } from '../game/reducer'
import type { Mark, TeamId } from '../game/types'
import { ScoreBar } from '../components/ScoreBar'
import { play } from '../audio/sfx'
import { questionSizeSuffix } from '../components/QuestionText'
import { FitAnswer } from '../components/FitAnswer'
import { revealPic } from '../components/AnswerFace'
import { answerVideo } from '../components/answerVideo'
import { PicLayout } from '../components/PicLayout'
import { ClipPlayer } from '../components/ClipPlayer'
import { isVideoClip } from '../game/clips'
import stage2RevealCss from './Stage2Reveal.css?inline'

/**
 * تنقيط الديربي — الشاشة ٥.
 *
 * لكل لاعب مربعان صريحان: «إجابة صحيحة +20» و«إجابة خاطئة −10» (وفي «بطل الديربي» +40 و−20).
 * الضغط على المربع المضيء نفسه يلغيه ويرجع اللاعب إلى الصمت (0) — وهو الحالة الابتدائية.
 * لاعب واحد على الأكثر يحمل علامة: تعليم أحدهما يُفرِّغ الآخر (القسم ٥).
 *
 * لماذا مربعان بدل بطاقة تدوّر حالتها: التدوير يخفي الخيارات خلف الضغطات
 * (صمت ← صح ← غلط)، فالحكم يضغط مرّتين ليصل إلى «غلط» وقد يتجاوزها فيلفّ من جديد.
 * الخياران ظاهران معاً = ضغطة واحدة، ولا حاجة لحفظ ترتيب الدورة.
 */

const LABEL: Record<Exclude<Mark, 'صمت'>, string> = {
  صح: 'إجابة صحيحة',
  غلط: 'إجابة خاطئة',
}

export function Stage2Reveal({ state, dispatch }: { state: GameState; dispatch: (a: Action) => void }) {
  const q = state.currentQuestion!
  const sel = state.s2Sel!
  const nameOf = (team: TeamId) => state.teams[team].players[sel[team]]?.name ?? ''
  /* النقاط من الثوابت لا مكتوبةً باليد — و«بطل الديربي» مضاعفة. */
  const PTS: Record<Exclude<Mark, 'صمت'>, string> = state.s2Final
    ? { صح: `+${STAGE2_FINAL_CORRECT}`, غلط: `−${-STAGE2_FINAL_WRONG}` }
    : { صح: `+${STAGE2_CORRECT}`, غلط: `−${-STAGE2_WRONG}` }

  /* كما في كشف الجولة الجماعية: صورةُ الإجابة أو فيديوها أولى بالموضع، فيبقى للصوت زرٌّ صغير. */
  const pic = revealPic(q)
  const video = answerVideo(q)
  const miniClip = !!(pic || video) && !!q.clip && !isVideoClip(q.clip)
  const next = (
    <button className="action compact" onClick={() => dispatch({ t: 'S2_NEXT_ROUND' })}>
      الجولة التالية
    </button>
  )

  return (
    <div className="screen s2-reveal-screen">
      <ScoreBar onAdjust={(team, delta) => dispatch({ t: 'ADJUST', team, delta })} teams={state.teams} />

      <PicLayout
        pic={pic}
        media={video ?? (q.clip && !pic ? <ClipPlayer key={q.id} src={q.clip} /> : undefined)}
      >
        <div className={'reveal-q center fade' + questionSizeSuffix(q.question)}>{q.question}</div>
        <div className="reveal-a">
          <span className="a-label">الإجابة</span>
          <FitAnswer as="span" className="a-text">
            {q.answer}
          </FitAnswer>
        </div>

        <div className="mark-cards grow">
          {[0, 1].map((ti) => {
            const team = ti as TeamId
            const mark = state.s2Marks[team]
            return (
              <div key={ti} className={'mcard team-' + team + ' ' + mark}>
                <span className="mc-team">{state.teams[team].name}</span>
                <span className="mc-name">{nameOf(team)}</span>

                <div className="mc-choices">
                  {(['صح', 'غلط'] as const).map((m) => {
                    const on = mark === m
                    return (
                      <button
                        key={m}
                        className={'choice ' + (m === 'صح' ? 'ok' : 'no') + (on ? ' on' : '')}
                        aria-pressed={on}
                        // الضغط على المضيء يُلغيه: التراجع بضغطة واحدة بلا دورة كاملة
                        onClick={() => {
                          // التراجع لا صوت له — الصوت إعلانُ نتيجة، وإلغاؤها ليس نتيجة
                          if (!on) play(m === 'صح' ? 'correct' : 'wrong')
                          dispatch({ t: 'S2_SET_MARK', who: team, mark: on ? 'صمت' : m })
                        }}
                      >
                        <span className="c-label">{LABEL[m]}</span>
                        <span className="c-pts tabular">{PTS[m]}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>

        {miniClip ? (
          <div className="s2-foot">
            <ClipPlayer key={q.id} src={q.clip!} compact />
            {next}
          </div>
        ) : (
          next
        )}
      </PicLayout>

      <style>{stage2RevealCss}</style>
    </div>
  )
}
