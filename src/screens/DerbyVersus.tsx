import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { play } from '../audio/sfx'
import derbyVersusCss from './DerbyVersus.css?inline'

/** بالملّي ثانية — ‎CLASH‎ و‎SPIN‎ و‎OPEN‎ تقابل مهل الحركة في DerbyVersus.css. */
const CLASH = 380
const SPIN = 560
const STEPS = 16
/** وقفةٌ على الاسمين بعد ثباتهما: تكفي ليقرأهما المجلس ويقوم اللاعبان. */
const HOLD = 1500
const OPEN = 400
/** البكرة تتباطأ — التباطؤ هو ما يصنع التشويق لا السرعة. */
const stepDelay = (n: number) => 70 + 460 * (n / STEPS) ** 3

const pickOf = (names: string[]) => Math.floor(Math.random() * names.length)

/**
 * القرعة والمواجهة في شاشةٍ واحدة (طلب علي ٢٤ ديسمبر ٢٠٢٦، من حركة الانترو): كتلتا الفريقين
 * تتصادمان، والأسماء تدور على الجهتين، وبطاقة VS تنبض مع آخر ثلاث دورات حتى يثبت الاسمان،
 * ثمّ تنفتح الكتلتان عن السؤال.
 *
 * عرضٌ خالص: ‎`target`‎ محسومٌ قبلها، والدوران صورةٌ لا سحب. و‎`onDone`‎ حين تنفتح الكتلتان،
 * فالمؤقّت لا يبدأ قبلها. وتُرسم **أختاً** لـ‎`.screen`‎ لا داخلها: ‎`fixed`‎ تحت أبٍ متحوّل
 * يُحبس في صندوقه.
 */
export function DerbyVersus({
  names,
  target,
  chip,
  onDone,
}: {
  names: [string[], string[]]
  target: [number, number]
  chip?: string
  onDone: () => void
}) {
  const [step, setStep] = useState(0)
  const [shown, setShown] = useState<[number, number]>(() => [pickOf(names[0]), pickOf(names[1])])
  const [out, setOut] = useState(false)
  const landed = step === STEPS
  const rootRef = useRef<HTMLDivElement>(null)

  /* مقاسٌ واحد لكلّ الأسماء: لو قيس المعروض وحده لرقص الخطّ مع كلّ دورة، ولو صُغّر الطويل وحده
     لبدا صاحبه أقلّ شأناً. فالأسماء كلّها مرصوصةٌ مخفيّةً في الخانة، والقياس عليها. */
  const all = names.flat().join('\n')
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const boxes = [...root.querySelectorAll<HTMLElement>('.dv-fit')]
    const fit = () => {
      root.style.removeProperty('--dv-size')
      let size = parseFloat(getComputedStyle(boxes[0].firstElementChild!).fontSize)
      const over = () =>
        boxes.some((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + size * 0.35)
      while (size > 16 && over()) {
        size -= 1
        root.style.setProperty('--dv-size', `${size}px`)
      }
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [all])

  useEffect(() => {
    const timers: number[] = []
    const after = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms))
    let n = 0
    const tick = () => {
      n++
      setStep(n)
      if (n < STEPS) {
        setShown([pickOf(names[0]), pickOf(names[1])])
        if (n >= STEPS - 3) play('beat')
        after(stepDelay(n), tick)
        return
      }
      setShown(target)
      play('pickLand')
      after(HOLD, () => setOut(true))
      after(HOLD + OPEN, onDone)
    }
    after(CLASH, () => play('clash'))
    after(SPIN, tick)
    return () => timers.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* تبديلُ الصنف بين يسارٍ ويمين هو ما يعيد الحركة في كلّ نبضة */
  const beat = landed ? ' land' : step >= STEPS - 3 ? (step % 2 ? ' beat-l' : ' beat-r') : ''

  return (
    <div className={'dv' + (landed ? ' landed' : '') + (out ? ' out' : '')} ref={rootRef}>
      <div className="dv-stage">
        <div className="dv-block b" />
        <div className="dv-block a" />
        {(['a', 'b'] as const).map((side, i) => (
          <div key={side} className={`dv-side ${side}`}>
            <div className="dv-fit">
              {names[i].map((name, k) => (
                <span key={k} className="dv-name probe" aria-hidden="true">
                  {name}
                </span>
              ))}
              {step > 0 && (
                <span key={`s${step}`} className="dv-name">
                  {names[i][shown[i]]}
                </span>
              )}
            </div>
          </div>
        ))}
        {chip && (
          <div className="dv-chip">
            <span className="s2-final-chip">{chip}</span>
          </div>
        )}
        <div className="dv-card-pos">
          <div className={'dv-card' + beat}>
            <b dir="ltr">VS</b>
          </div>
        </div>
      </div>
      <style>{derbyVersusCss}</style>
    </div>
  )
}
