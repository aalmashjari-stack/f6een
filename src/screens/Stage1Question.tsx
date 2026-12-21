import type { GameState } from '../game/session'
import { STAGE1_CONSULT_MS, stage1Owner } from '../game/session'
import type { Action } from '../game/reducer'
import { ScoreBar } from '../components/ScoreBar'
import { Timer } from '../components/Timer'
import { useCountdown } from '../components/useCountdown'
import { PicLayout } from '../components/PicLayout'
import { QuestionView } from '../components/QuestionView'
import { celebSrc } from '../game/celebs'
import { ClipPlayer } from '../components/ClipPlayer'
import { SponsorMark } from '../components/SponsorMark'
import { STAGE1_CHARADE_MS, isCharadesCategory } from '../game/charades'
import stage1QuestionCharadeCss from './Stage1Question.charade.css?inline'
import stage1QuestionCss from './Stage1Question.css?inline'

/**
 * سؤال الجولة الجماعية.
 *
 * **حُذفت مهلة الفريق الآخر (١٥ ثانية) وقيدُ الاختلاف معها** حين صار اللوح
 * مختاراً بثمانية عشر سؤالاً: الخليّة لصاحب الدور وحده، يصيب فيأخذ نقاطها أو
 * يخطئ فلا شيء لأحد. والمهلة الثانية في كل سؤال من ثمانية عشر كانت تضيف نحو
 * خمس دقائق انتظار إلى مرحلة تضاعف طولُها أصلاً.
 */
export function Stage1Question({ state, dispatch }: { state: GameState; dispatch: (a: Action) => void }) {
  const owner = stage1Owner(state.s1Index, state.startingTeam)
  const q = state.currentQuestion!
  /* فئة «ولا كلمة»: الكلمة في هاتف الممثّل لا على هذه الشاشة — يبقى
     المؤقّتُ وحده كبيراً، ومدّتُه ستّون لا خمسٌ وأربعون (انظر `charades.ts`). */
  const charade = isCharadesCategory(q.category)
  const total = charade ? STAGE1_CHARADE_MS : STAGE1_CONSULT_MS

  // ينتهي الوقت فينتظر التطبيق بلا مؤقّت (الخطوة ٤ في القسم ٤): المتحدّث يجيب
  // شفهياً، والحكم يكشف حين يفرغ.
  // وسؤالُ المقطع لا يبدأ وقتُه قبل أن يُسمع مرّةً كاملة.
  const waiting = !!q.clip && state.timerEndsAt === null
  const consultLeft = useCountdown(total, !waiting, undefined, state.timerEndsAt)

  const player = q.clip ? (
    <ClipPlayer key={q.id} src={q.clip} onDone={() => dispatch({ t: 'S1_CLIP_DONE', at: Date.now() })} />
  ) : undefined

  if (charade) {
    return (
      <div className="screen">
        <ScoreBar
          onAdjust={(team, delta) => dispatch({ t: 'ADJUST', team, delta })}
          teams={state.teams}
          turnTeam={owner}
        />

        <div className="charade-acting">
          <span className="charade-acting-team">{state.teams[owner].name}</span>
          <span className="charade-acting-note">يمثّل — ولا كلمة!</span>
        </div>

        <div className="timer-stage grow">
          <Timer remainingMs={consultLeft} totalMs={total} size="lg" />
        </div>

        <div className="stack gap-s">
          <button className="action compact" onClick={() => dispatch({ t: 'S1_TO_REVEAL' })}>
            اكشف الكلمة
          </button>
          <div className="action-note">اضغط حين يقولها فريقه — أو حين ينتهي الوقت</div>
        </div>

        <style>{stage1QuestionCharadeCss}</style>
      </div>
    )
  }

  return (
    <div className="screen">
      {/* سطرُ السياق كلّه سقط من هذه الشاشة (٦ سبتمبر ٢٠٢٦، كما سقط من اللوح):
          عدّادُ «سؤال ن / ١٨» أخلى قرصَ الوسط للشعار؛ وعنوانُ «الجولة
          الجماعية»؛ وبطاقةُ «صاحب الدور: فلان» — نسخةٌ حرفيّةٌ من كِكر
          الكبسولة المضيئة في شريط النتيجة فوقها؛ ورقائقُ «سينما · صعب ·
          30 نقاط» — الفريقُ نادى بها الخليّةَ قبل ثوانٍ على اللوح، وتعود
          النقاطُ منطوقةً في شاشة الكشف («من أجاب؟ — 30 نقطة»).
          يبقى السؤالُ والمؤقّتُ وحدَهما. والمكانُ المحرَّر يبقى فارغاً:
          لا حجمَ كبر ولا خطَّ تمدّد. */}
      <ScoreBar
        onAdjust={(team, delta) => dispatch({ t: 'ADJUST', team, delta })}
        teams={state.teams}
        turnTeam={owner}
      />

      <PicLayout pic={q.image ? celebSrc(q.image) : null} media={player} clip={!!q.clip}>
        <div className="q-box s1q">
          <QuestionView q={q} />
        </div>

        {/* سؤال المقطع: المؤقّت واقفٌ باهتاً على 45 حتى ينتهي المقطع — فلا تقفز
            الشاشة حين يبدأ، ويُعرف أنّ الوقت لم يُحسب. */}
        <div className={'timer-stage grow' + (waiting ? ' waiting' : '')}>
          <Timer remainingMs={consultLeft} totalMs={total} size="lg" />
        </div>

        {/* زرّ واحد يسمّي الخطوة التالية (القسم ١٠): الحكم يكشف بعد أن تُقال
          الإجابة شفهياً — انتهاء المؤقّت لا يكشف شيئاً بنفسه.
          ولا يسمّي الزرُّ فريقاً بعد اليوم (٥ سبتمبر ٢٠٢٦): «من أجاب؟» سؤالُ
          الشاشة التالية، فتسميةُ صاحب الدور هنا تُجيب عنه قبل أن يُطرح. */}
        <div className="stack gap-s">
          {/* الشعار في صفّ الزرّ نفسه: أسفلُه على أسفل الزرّ وحافّتُه على حافّة
            بطاقة السؤال — لا في زاوية الشاشة (علي ١٤ ديسمبر). */}
          <div className="s1-action-row">
            <button className="action compact" onClick={() => dispatch({ t: 'S1_TO_REVEAL' })}>
              اكشف الإجابة
            </button>
            <SponsorMark category={q.category} />
          </div>
          <div className="action-note">اضغط بعد أن يجيب أحد الفريقين</div>
        </div>
      </PicLayout>

      <style>{stage1QuestionCss}</style>
    </div>
  )
}
