import { useRef, useState, type ReactNode } from 'react'
import { BrandLogo } from '../components/BrandLogo'
import { categoryArt } from '../components/categoryArt'
import { isNativeApp } from '../lib/platform'
import css from './IntroLanding.css?inline'

/**
 * صفحة الهبوط — ما يراه الزائر قبل الدخول (علي ٢ نوفمبر ٢٠٢٦: «اعد تصميم
 * هذه الصفحة»، ثمّ «صفحة هبوط كاملة»، واعتُمدت من معاينة).
 *
 * شاشةٌ واحدة لا غير (علي: «لا اريد في صفحة الهبوط سوا هذه الشاشة امسح كل
 * الي تحت»): العنوان والزرّ يميناً، والفيديو في تلفزيون يساراً. سقطت بعدها
 * المراحل والفئات والختام والروابط. النصوص نصوص علي من الشاشة السابقة.
 * والأزرار كلّها تفتح صفحة الدخول نفسها — لا طريق إلى اللعبة بلا حساب.
 *
 * وصفحة الدخول تلبس الإطار نفسه (علي: «ضبط شكلها نفس الي قبلها»): الرأس
 * بـ«رجوع» مكان «تسجيل الدخول»، والتلفزيون كما هو، وفي العمود الأيمن ما
 * يمرّره Intro (العنوان وأزرار المزوّدين) بدل نصّ الهبوط.
 */

const SRC = '/explainer-v5.mp4'
const POSTER_AT = 14

function Arrow() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  )
}

function BackIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function LoginIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      <path d="M3 12h11M10 8l4 4-4 4" />
    </svg>
  )
}

/* متجرا التطبيق أسفل الصفحة (علي ١٦ ديسمبر ٢٠٢٦: «متوفر على»). للموقع وحده:
   من في التطبيق نزّله أصلاً، وآبل ترفض تطبيقاً يذكر متجراً غيرها (2.3.10). */
function Stores() {
  return (
    <section className="lp-stores" aria-labelledby="lp-stores-title">
      <h2 id="lp-stores-title">متوفر على</h2>
      <div className="lp-stores-row">
        <a href="https://apps.apple.com/app/id6840741489" target="_blank" rel="noopener" dir="ltr">
          <svg viewBox="0 0 814 1000" aria-hidden="true">
            <path
              fill="currentColor"
              d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"
            />
          </svg>
          App Store
        </a>
        <a
          href="https://play.google.com/store/apps/details?id=com.f6een.app"
          target="_blank"
          rel="noopener"
          dir="ltr"
        >
          <svg viewBox="0 0 512 512" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M47 0C34 6.8 25.3 19.2 25.3 35.3v441.3c0 16.1 8.7 28.5 21.7 35.3l256.6-256L47 0z"
            />
            <path fill="#EA4335" d="M325.3 234.3L104.6 13l280.8 161.2-60.1 60.1z" />
            <path
              fill="#FBBC04"
              d="M472.2 225.6l-58.9-34.1-65.7 64.5 65.7 64.5 60.1-34.1c18-14.3 18-46.5-1.2-60.8z"
            />
            <path fill="#34A853" d="M104.6 499l280.8-161.2-60.1-60.1L104.6 499z" />
          </svg>
          Google Play
        </a>
      </div>
    </section>
  )
}

function LandingCopy({ onSignin }: { onSignin: () => void }) {
  return (
    <>
      <h1 className="lp-title">لعبة ثقافية اجتماعية</h1>
      <p className="lp-sub">هدفها تخلي جمعاتكم اونس و تتكون من 3 مراحل</p>
      <button className="lp-cta" onClick={onSignin}>
        سجل و احصل على لعبة مجانية
        <Arrow />
      </button>
      <ul className="lp-needs" aria-label="كل الي تحتاجه عشان تلعب لعبتنا">
        <li className="t0">فريقين</li>
        <li className="t1">شاشة واحدة</li>
        <li className="t2">حكم</li>
      </ul>
    </>
  )
}

/* رسمتا فئتين تطلّان من حول التلفزيون — لكلّ صفحة اثنتان غير الأخريين
   (علي ٢ نوفمبر ٢٠٢٦): السفلى طويلةٌ واقفة، والعليا مستديرة. */
const STICKERS = {
  landing: ['كأس العالم', 'الزمن الجميل'],
  signin: ['أغاني وطرب', 'إيموجي'],
} as const

function Hero({ copy, signin }: { copy: ReactNode; signin: boolean }) {
  const stickers = signin ? STICKERS.signin : STICKERS.landing
  const [playing, setPlaying] = useState(false)
  const v = useRef<HTMLVideoElement>(null)
  function play() {
    setPlaying(true)
    const el = v.current
    if (!el) return
    el.currentTime = 0
    el.muted = false
    el.controls = true
    void el.play()
  }
  return (
    <section className={'lp-hero' + (signin ? ' is-signin' : '')}>
      <div className="lp-hero-copy">{copy}</div>

      <div className="lp-stage">
        <figure className="lp-tv">
          <div className="lp-screen">
            <video ref={v} src={`${SRC}#t=${POSTER_AT}`} preload="metadata" playsInline muted />
            {!playing && (
              <button className="lp-play" onClick={play} aria-label="شغّل فيديو شرح اللعبة">
                <span className="lp-play-dot" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
                  </svg>
                </span>
              </button>
            )}
          </div>
          {!playing && (
            <button className="lp-play-label" onClick={play} tabIndex={-1}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 5.5v13L8 12z" fill="currentColor" />
              </svg>
              شوف الفيديو عشان تفهم اللعبة
            </button>
          )}
        </figure>
        <img className="lp-sticker s1" src={categoryArt(stickers[0])} alt="" />
        <img className="lp-sticker s2" src={categoryArt(stickers[1])} alt="" />
      </div>
    </section>
  )
}

type Props =
  | { onSignin: () => void; onBack?: never; children?: never }
  | { onBack: () => void; children: ReactNode; onSignin?: never }

export function IntroLanding(props: Props) {
  const signin = props.onBack !== undefined
  const stores = !signin && !isNativeApp
  return (
    <div className={'lp' + (stores ? ' has-stores' : '')}>
      <header className="lp-bar">
        <BrandLogo className="lp-logo" />
        {props.onBack ? (
          <button className="lp-login" onClick={props.onBack}>
            <BackIcon />
            رجوع
          </button>
        ) : (
          <button className="lp-login" onClick={props.onSignin}>
            <LoginIcon />
            تسجيل الدخول
          </button>
        )}
      </header>
      <main>
        <Hero
          signin={signin}
          copy={props.onBack ? props.children : <LandingCopy onSignin={props.onSignin} />}
        />
      </main>
      {stores && <Stores />}
      {/* روابط الصفحات القانونيّة والتواصل — تحت الافتتاحيّة لا فوقها، كعادة
          المواقع. بوّاباتُ الدفع والمتاجر تطلبها ظاهرةً من الصفحة الأولى (٢٦ نوفمبر ٢٠٢٦). */}
      <footer className="lp-foot">
        {/* العنوان مطلق: في التطبيق الأصليّ لا وجود لـ`capacitor://localhost/terms`
            (انظر روابط «حسابي»)، والهدف الجديد يفتحها Capacitor في سفاري. */}
        <a href="https://f6een.com/terms" target="_blank" rel="noopener">
          الشروط والأحكام
        </a>
        <a href="https://f6een.com/privacy" target="_blank" rel="noopener">
          سياسة الخصوصية
        </a>
        <a href="mailto:support@f6een.com">تواصل معنا</a>
      </footer>
      <style>{css}</style>
    </div>
  )
}
