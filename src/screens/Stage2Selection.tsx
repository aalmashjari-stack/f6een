import { useState } from 'react'
import { pickChampions, pickDerbyPair, type GameState } from '../game/session'
import type { Action } from '../game/reducer'
import type { TeamId } from '../game/types'
import { ScoreBar } from '../components/ScoreBar'
import { Interval } from './Interval'
import { DerbyVersus } from './DerbyVersus'
import { STAGE2_FINAL_CORRECT, STAGE2_FINAL_WRONG } from '../game/session'

/**
 * اختيار لاعبَي الديربي — الشاشة ٤. بلا زر، تنتقل تلقائياً.
 * القرعة تدور داخل شاشة المواجهة نفسها (`DerbyVersus`). والاختيار عشوائيّ ضمن الدورة
 * الكاملة (s2Rem) ومن المواجهات التي لم تقع بعد (s2Pairs) — القاعدة في `pickDerbyPair` لا هنا.
 *
 * **حُذف لوحُ «لم يُختر بعد» في ٤ سبتمبر ٢٠٢٦** بقرار علي. كان يعرض من بقي
 * دورُه في كلّ فريق خدمةً لشفافية الدورة — والدورةُ يحرسها المحرّك لا
 * الشاشة (s2Rem)، والاسمان هما موضوع الشاشة.
 */
/**
 * «بطل الديربي» يبدأ بتمهيدٍ قبل البكرة (طلب علي ١٧ أكتوبر ٢٠٢٦: «لازم يكون فيه شرح
 * لسؤال بطل الديربي وحماس»): بطاقة الفاصل نفسها برقم ×2 ورقائق وصوت. والتمهيد حالةٌ
 * في الشاشة لا في المحرّك: استئنافٌ بعده يعيده، ولا شيء يضيع.
 *
 * ‏⚠ النصوص مسوّدة تنتظر صياغة علي.
 */
export function Stage2Selection({ state, dispatch }: { state: GameState; dispatch: (a: Action) => void }) {
  const [intro, setIntro] = useState(state.s2Final)
  if (intro)
    return (
      <Interval
        state={state}
        dispatch={dispatch}
        override={{
          stageNo: '×2',
          hype: true,
          onGo: () => setIntro(false),
          info: {
            eyebrow: 'الجولة الأخيرة في الديربي',
            title: 'بطل الديربي',
            /* صياغة علي (١٧ أكتوبر ٢٠٢٦). والأرقام في عنصرٍ يساريّ الاتّجاه: «+40» داخل
               جملةٍ عربيّة تنقلب «40+» حتى بمحارف العزل (قيس باللقطة). */
            rule: (
              <>
                يختار الكمبيوتر لاعباً عشوائياً من الذين اجابوا اجابات صحيحة من كل فريق، حط بالك ترا النقاط
                دبل{' '}
                <span dir="ltr" style={{ unicodeBidi: 'isolate', display: 'inline-block' }}>
                  +{STAGE2_FINAL_CORRECT}/−{-STAGE2_FINAL_WRONG}
                </span>
              </>
            ),
            cta: 'ابدأ',
          },
        }}
      />
    )
  return <Stage2Spin state={state} dispatch={dispatch} />
}

function Stage2Spin({ state, dispatch }: { state: GameState; dispatch: (a: Action) => void }) {
  /* «بطل الديربي» يُختار ممّن أصابوا (`pickChampions`)، والجولات العاديّة من الدورة. ومرّةً واحدة
     عند الدخول: الرسمُ يتكرّر والقرعة لا. */
  const [target] = useState<[number, number]>(() =>
    state.s2Final ? pickChampions(state) : pickDerbyPair(state),
  )
  const names = (team: TeamId) => state.teams[team].players.map((p) => p.name)

  return (
    <>
      {/* الشريط وحده تحت المواجهة: يظهر حين تنفتح الكتلتان، وهو نفسه في شاشة السؤال بعدها */}
      <div className="screen center-col">
        <ScoreBar onAdjust={(team, delta) => dispatch({ t: 'ADJUST', team, delta })} teams={state.teams} />
        <div className="grow" />
      </div>
      <DerbyVersus
        names={[names(0), names(1)]}
        target={target}
        chip={state.s2Final ? 'بطل الديربي' : undefined}
        onDone={() => dispatch({ t: 'S2_SELECT', sel: target, at: Date.now() })}
      />
    </>
  )
}
