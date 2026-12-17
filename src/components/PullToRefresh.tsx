import { useEffect, useRef, useState, type RefObject } from 'react'
import css from './PullToRefresh.css?inline'

/** ما يقطعه القرص قبل أن يكفي الإفلات — والإصبع تقطع ضعفه (المقاومة أدناه). */
const THRESHOLD = 56
const MAX_PULL = 84
const RESISTANCE = 0.5
/** التحديث قد ينتهي في عُشر ثانية، فيومض القرص ولا يُفهم أنّ شيئاً وقع. */
const MIN_SPIN_MS = 600
const FAILED_MS = 2200

type Phase = 'idle' | 'pulling' | 'busy' | 'failed'

/**
 * السحب للتحديث في التطبيق (طلب علي ١٧ ديسمبر ٢٠٢٦) — على الإعداد وحده:
 * شاشات اللعب لا تتمرّر، وسحبةٌ عارضة فوق مؤقّتٍ لا ينبغي أن تفعل شيئاً.
 *
 * يُحدِّث البيانات ولا يعيد تحميل الصفحة: إعادةُ التحميل تمرّ بشاشة الشعار
 * وتمحو ما كتبه الحكم من أسماء وما اختاره من فئات.
 */
export function PullToRefresh({
  scroller,
  onRefresh,
}: {
  scroller: RefObject<HTMLElement>
  onRefresh: () => Promise<void>
}) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [pull, setPull] = useState(0)
  /* المستمعون يُركَّبون مرّةً واحدة ويقرؤون الأحدث من هنا. */
  const refresh = useRef(onRefresh)
  refresh.current = onRefresh

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    let start: { x: number; y: number } | null = null
    let active = false
    let dist = 0
    let busy = false
    let alive = true
    let failTimer = 0

    const reset = () => {
      start = null
      active = false
      dist = 0
    }

    const onStart = (e: TouchEvent) => {
      reset()
      /* من القمّة وحدها: من كان يتصفّح الفئات صعوداً وبلغ الأعلى لم يطلب تحديثاً. */
      if (busy || e.touches.length !== 1 || el.scrollTop > 0) return
      /* ونبذة الفئة (i) لوحٌ داخل المتمرّر نفسه — السحب فوقه ليس سحباً للصفحة. */
      if ((e.target as Element).closest?.('.sp-veil')) return
      /* والكيبورد مفتوح: iOS يزيح الصفحة تحته فيقع القرص خارج الشاشة. */
      if (document.activeElement instanceof HTMLInputElement) return
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }

    const onMove = (e: TouchEvent) => {
      if (!start) return
      const dx = e.touches[0].clientX - start.x
      const dy = e.touches[0].clientY - start.y
      if (!active) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
        if (e.touches.length !== 1 || dy <= Math.abs(dx)) {
          start = null
          return
        }
        active = true
        clearTimeout(failTimer)
        setPhase('pulling')
      }
      /* يمنع ارتداد iOS المطّاطيّ من أن يسحب الصفحة تحت القرص — ولذلك
         المستمع `passive: false`. */
      if (e.cancelable) e.preventDefault()
      dist = Math.min(MAX_PULL, Math.max(0, dy * RESISTANCE))
      setPull(dist)
    }

    const run = async () => {
      busy = true
      setPhase('busy')
      setPull(THRESHOLD)
      const spin = new Promise((done) => setTimeout(done, MIN_SPIN_MS))
      let ok = true
      try {
        await refresh.current()
      } catch {
        ok = false
      }
      await spin
      busy = false
      if (!alive) return
      if (ok) {
        setPhase('idle')
        setPull(0)
        return
      }
      setPhase('failed')
      failTimer = window.setTimeout(() => {
        setPhase('idle')
        setPull(0)
      }, FAILED_MS)
    }

    const onEnd = () => {
      if (!active) return
      const enough = dist >= THRESHOLD
      reset()
      if (enough) {
        void run()
        return
      }
      setPhase('idle')
      setPull(0)
    }

    /* النظام أخذ اللمسة (إشعارٌ نزل، أو مكالمة) — ليس إفلاتاً. */
    const onCancel = () => {
      if (!active) return
      reset()
      setPhase('idle')
      setPull(0)
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onCancel)
    return () => {
      alive = false
      clearTimeout(failTimer)
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onCancel)
    }
  }, [scroller])

  const cls = [
    'ptr',
    phase !== 'pulling' && 'settling',
    phase === 'pulling' && pull >= THRESHOLD && 'ready',
    phase === 'busy' && 'busy',
    phase === 'failed' && 'failed',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <div
        className={cls}
        role="status"
        style={{
          transform: `translateY(${pull - THRESHOLD}px)`,
          opacity: Math.min(1, pull / (THRESHOLD * 0.6)),
        }}
      >
        {phase === 'failed' ? (
          'تعذّر التحديث، تحقّق من اتصالك'
        ) : (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            role="img"
            aria-label={phase === 'busy' ? 'جارٍ التحديث' : undefined}
            aria-hidden={phase !== 'busy'}
            style={phase === 'pulling' ? { transform: `rotate(${pull * 3}deg)` } : undefined}
          >
            <path d="M20 12a8 8 0 1 1-2.6-5.9" />
            <path d="M20.5 3v4.5H16" />
          </svg>
        )}
      </div>
      <style>{css}</style>
    </>
  )
}
