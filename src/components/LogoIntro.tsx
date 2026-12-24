import { useEffect, useRef, useState } from 'react'
import shadow from '../../assets/logo-parts/shadow.webp'
import fa from '../../assets/logo-parts/fa.webp'
import yn from '../../assets/logo-parts/yn.webp'
import dotFa from '../../assets/logo-parts/dot-fa.webp'
import dotYa1 from '../../assets/logo-parts/dot-ya1.webp'
import dotYa2 from '../../assets/logo-parts/dot-ya2.webp'
import dotNun from '../../assets/logo-parts/dot-nun.webp'
import ta from '../../assets/logo-parts/ta.webp'
import diaGreen from '../../assets/logo-parts/dia-green.webp'
import diaYellow from '../../assets/logo-parts/dia-yellow.webp'
import { playLogo, warmAudio } from '../audio/sfx'
import logoIntroCss from './LogoIntro.css?inline'

/** من الأسفل إلى الأعلى — والاسم صنفُه في LogoIntro.css. */
const PARTS: [string, string][] = [
  ['shadow', shadow],
  ['fa', fa],
  ['yn', yn],
  ['dot-fa', dotFa],
  ['dot-ya1', dotYa1],
  ['dot-ya2', dotYa2],
  ['dot-nun', dotNun],
  ['ta', ta],
  ['dia-green', diaGreen],
  ['dia-yellow', diaYellow],
]

/** أقصى انتظارٍ لفكّ الصور وقلب الشاشة — ثمّ نبدأ بما حضر (الآيباد قد لا يدور أصلاً). */
const WAIT_MAX = 3500
/** سكونٌ بعد آخر تغيّرٍ في المقاس. ومن فتح التطبيق طوليّاً يقلب الجوال بيده أيضاً، فله أطول. */
const STILL_MS = 500
const STILL_ROTATED_MS = 1000
/** ثلاثة إطاراتٍ متتالية بهذه السرعة = الخيط فرغ من الإقلاع. */
const CALM_MS = 34

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * كلمة «فطين» تتركّب حرفاً حرفاً — مشهد الختام من الانترو (طلب علي ٢٤ ديسمبر ٢٠٢٦: «الانترو
 * الي سويته لكلمة فطين بس»). القطع مقصوصةٌ من ‎`assets/f6een-logo.png`‎ نفسه، فالمستقرُّ هو
 * الشعار المعتمد لا إعادة رسمٍ له.
 *
 * الحركة تنتظر أن ينقلب الجوال عرضاً ويسكن، وأن يهدأ الإقلاع (علي ٢٤ ديسمبر ٢٠٢٦: «اول شي
 * التلفون يقلب عالعرض بعدين تشتغل عالراحة ومع صوت»). و‎`onSettled`‎ حين يستقرّ آخر عنصر فعلاً
 * لا بحساب المدّة.
 */
export function LogoIntro({ onSettled }: { onSettled?: () => void }) {
  const [ready, setReady] = useState(false)
  const [done, setDone] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let raf = 0
    let decoded = false
    const t0 = performance.now()
    let last = t0
    let calm = 0
    const upright = () => window.innerHeight > window.innerWidth
    let rotated = upright()
    let moved = t0
    const onResize = () => {
      moved = performance.now()
      if (upright()) rotated = true
    }
    window.addEventListener('resize', onResize)
    warmAudio()
    const imgs = [...(ref.current?.querySelectorAll('img') ?? [])]
    void Promise.allSettled(imgs.map((i) => i.decode())).then(() => (decoded = true))
    const watch = () => {
      const now = performance.now()
      calm = now - last < CALM_MS ? calm + 1 : 0
      last = now
      const still = !upright() && now - moved > (rotated ? STILL_ROTATED_MS : STILL_MS)
      if ((decoded && still && calm >= 3) || now - t0 > WAIT_MAX) {
        setReady(true)
        if (reduced()) setDone(true)
        return
      }
      raf = requestAnimationFrame(watch)
    }
    raf = requestAnimationFrame(watch)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // ومن تخطّى الشاشة بنقرة ينقطع صوتها معها
  useEffect(() => (ready && !reduced() ? playLogo() : undefined), [ready])

  useEffect(() => {
    if (done) onSettled?.()
  }, [done, onSettled])

  return (
    <span
      className={'li' + (ready ? ' ready' : '')}
      ref={ref}
      role="img"
      aria-label="فطين"
      onAnimationEnd={(e) => {
        if (e.animationName === 'li-dia') setDone(true) // المعيّنان آخر ما يستقرّ
      }}
    >
      {PARTS.map(([name, src]) => (
        <img key={name} className={`p-${name}`} src={src} alt="" draggable={false} />
      ))}
      <style>{logoIntroCss}</style>
    </span>
  )
}
