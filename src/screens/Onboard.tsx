import { useRef, useState } from 'react'
import roomArt from '../../assets/backgrounds/setup-room.jpg'
import { BrandLogo } from '../components/BrandLogo'
import { artStyle } from '../components/categoryArt'
import { displayName } from '../game/bank'
import { STAGES } from '../game/stages'
import css from './Onboard.css?inline'

/* «عُرّف به» — البطاقات تُعرض مرّةً واحدة في عمر التطبيق (طلب علي ٤ ديسمبر
   ٢٠٢٦: «إحساس بأنّك تنزّله أوّل مرّة»، واختار «تعريف بثلاث بطاقات»). */
const ONBOARDED_KEY = 'f6een.onboarded'

/**
 * هل هذا أوّل فتحٍ بعد التحميل؟ يُقرأ قبل أن يكتب التطبيق شيئاً في المخزن.
 * ومن كان التطبيق عنده قبل هذا التحديث (له مفاتيح فطين أو جلسة Supabase) لا
 * يُعرَّف به كأنّه جديد.
 */
export function needsOnboard(): boolean {
  try {
    if (localStorage.getItem(ONBOARDED_KEY)) return false
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? ''
      if (k.startsWith('f6een.') || k.startsWith('sb-')) {
        localStorage.setItem(ONBOARDED_KEY, '1')
        return false
      }
    }
    return true
  } catch {
    return false
  }
}

const SHOWCASE = ['كأس العالم', 'الزمن الجميل', 'أغاني وطرب', 'إيموجي', 'جغرافيا ومعالم', 'سينما ودراما']

function TeamsIcon() {
  return (
    <svg viewBox="0 0 64 48" aria-hidden="true">
      <circle cx="20" cy="14" r="8" />
      <path d="M6 44c0-9 6-15 14-15s14 6 14 15z" />
      <circle cx="44" cy="14" r="8" />
      <path d="M30 44c0-9 6-15 14-15s14 6 14 15z" />
    </svg>
  )
}
function ScreenIcon() {
  return (
    <svg viewBox="0 0 64 48" aria-hidden="true">
      <rect x="6" y="4" width="52" height="32" rx="5" />
      <path d="M24 44h16M32 36v8" fill="none" />
    </svg>
  )
}
function JudgeIcon() {
  return (
    <svg viewBox="0 0 64 48" aria-hidden="true">
      <circle cx="36" cy="28" r="14" />
      <path d="M36 14h22v10H48" />
      <circle cx="36" cy="28" r="4" className="hole" />
    </svg>
  )
}

/**
 * تعريف أوّل فتح: ثلاث بطاقات تُسحب — ما تحتاجه، والمراحل الثلاث، والفئات —
 * بنصوص علي من صفحة الهبوط ومن `STAGES`. يحلّ محلّ شاشة الشعار تلك المرّة وحدها.
 */
export function Onboard({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const startX = useRef<number | null>(null)
  const last = 2

  const done = () => {
    try {
      localStorage.setItem(ONBOARDED_KEY, '1')
    } catch {
      /* بلا مخزن تُعرض مرّة أخرى — ولا ضرر */
    }
    onDone()
  }
  const go = (n: number) => setI(Math.max(0, Math.min(last, n)))

  return (
    <div
      className="ob"
      onTouchStart={(e) => (startX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (startX.current === null) return
        const dx = e.changedTouches[0].clientX - startX.current
        startX.current = null
        /* من اليمين إلى اليسار: السحب يساراً يُقدِّم. */
        if (dx < -40) go(i + 1)
        else if (dx > 40) go(i - 1)
      }}
    >
      <img className="ob-room" src={roomArt} alt="" aria-hidden="true" />

      <header className="ob-bar">
        <BrandLogo className="ob-logo" />
        {i < last && (
          <button className="ob-skip" onClick={done}>
            تخطّي
          </button>
        )}
      </header>

      <div className="ob-viewport">
        <div className="ob-track" style={{ transform: `translateX(${i * 100}%)` }}>
          <section className="ob-card" aria-hidden={i !== 0}>
            <h2 className="ob-title">كل الي تحتاجه عشان تلعب لعبتنا</h2>
            <ul className="ob-needs">
              <li className="t0">
                <TeamsIcon />
                فريقين
              </li>
              <li className="t1">
                <ScreenIcon />
                شاشة واحدة
              </li>
              <li className="t2">
                <JudgeIcon />
                حكم
              </li>
            </ul>
          </section>

          <section className="ob-card" aria-hidden={i !== 1}>
            <h2 className="ob-title">تتكون من 3 مراحل</h2>
            <ol className="ob-stages">
              {STAGES.map((s, n) => (
                <li key={s.name} className={`t${n}`}>
                  <span className="ob-num">{n + 1}</span>
                  {s.name}
                </li>
              ))}
            </ol>
          </section>

          <section className="ob-card" aria-hidden={i !== 2}>
            <h2 className="ob-title">الفريقان يختاران ست فئات</h2>
            <div className="ob-cats">
              {SHOWCASE.map((c) => (
                <span key={c} className="ob-cat">
                  {/* بطاقة الفئة كما في صفحة اختيار الفئات (طلب علي ٤ ديسمبر ٢٠٢٦):
                      العاجيّ والرسمة وشريط الاسم الداكن. */}
                  <span className="ob-cat-img" style={artStyle(c)} />
                  <span className="ob-cat-plate">{displayName(c)}</span>
                </span>
              ))}
            </div>
          </section>
        </div>
      </div>

      <footer className="ob-foot">
        <div className="ob-dots" aria-hidden="true">
          {[0, 1, 2].map((n) => (
            <span key={n} className={n === i ? 'on' : undefined} />
          ))}
        </div>
        <button className="ob-next" onClick={() => (i < last ? go(i + 1) : done())}>
          {i < last ? 'التالي' : 'ابدأ'}
        </button>
      </footer>
      <style>{css}</style>
    </div>
  )
}
