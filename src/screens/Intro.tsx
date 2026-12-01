import { useState } from 'react'
import {
  authErrorText,
  canSignInWithApple,
  isAppleCancel,
  knownAuthErrorText,
  signInWithApple,
  signInWithGoogle,
} from '../lib/auth'
import { SignUp } from './SignUp'
import { IntroLanding } from './IntroLanding'
import introCss from './Intro.css?inline'

/**
 * شاشة التعريف — تلي شاشة الشعار.
 *
 * صفحتان: التعريف برأسٍ فيه «تسجيل الدخول»، ثمّ صفحة الدخول برجوعٍ تحتها
 * (علي ١ أكتوبر ٢٠٢٦، في التطبيق ثمّ الموقع). كانت لوحين في ممرٍّ يُمرَّر
 * ينزل الزرّ إلى الثاني (٢٦ أغسطس ٢٠٢٦).
 *
 * وهي بذلك ثاني شاشة تُمرَّر بعد الإعداد، خارج قاعدة «الشاشة لقطة واحدة»
 * (SPEC القسم ١٢) — استثناء مقصود لا سهو.
 *
 * ألوانها من رموز «نيو» (--n-*) لا من theme.css: الهويّة ثُبِّتت في ٢٧ أغسطس
 * ٢٠٢٦، وشاشة جديدة تُبنى عليها مباشرةً لا تُبنى على القديم ثم تُصحَّح.
 *
 * شرح المراحل في صفحة الهبوط (IntroLanding) مصدره `game/stages.ts` نفسه الذي يغذّي الإعداد، فأرقام التنقيط تتبع
 * ثوابت المحرّك ولا تُكتب هنا بيد.
 *
 * **غوغل يعمل فعلاً** عبر Supabase. وApple والبريد كانا معطّلَين بسببين مختلفين:
 * آبل تحتاج حساب مطوّر مدفوعاً لم يُسجَّل بعد، والبريد يحتاج شاشة إدخال
 * ورمز تحقّق. والبريد صار يفتح شاشة `SignUp` (طلب علي ٢٧ أغسطس ٢٠٢٦)،
 * وبقيت آبل معطّلةً بسبب مكتوب — ثمّ أُخفيت (تدقيق ٥ أكتوبر M1): السبب كان في title
 * لا يراه من يلمس، فقُرئ الزرّ عطلاً.
 *
 * ولم يعد هنا طريق إلى اللعبة بلا حساب: هذا ما يشترطه SPEC القسم ٩
 * (التسجيل إجباريّ)، وما قرّره علي بحذف زرّ «ابدأ».
 */
export function Intro({ onDone, emailSignin = false }: { onDone?: () => void; emailSignin?: boolean }) {
  /* قبل أيّ رجوعٍ مبكّر: خطّافٌ بعد `if (email) return` يُسقط الشاشة كلّها. */
  /* رجوعٌ فاشل من غوغل يفتح صفحة الدخول نفسها: سببه مكتوبٌ فيها. */
  const [signinPage, setSigninPage] = useState(
    () => typeof window !== 'undefined' && /[?&#]error=/.test(window.location.search + window.location.hash),
  )
  /* `emailSignin`: جاء من رابط استعادةٍ ميّت — يُفتح على دخول البريد وفيه «نسيت كلمة
     المرور» مباشرةً، لا على التعريف وأربع خطوات (تدقيق ٥ أكتوبر L2). */
  const [email, setEmail] = useState<false | 'signup' | 'signin'>(emailSignin ? 'signin' : false)
  const [busy, setBusy] = useState(false)
  /* رجوعٌ فاشل من غوغل يحمل سببه في العنوان. بدون قراءته يجد اللاعب نفسه
     في شاشة التعريف ثانيةً بلا كلمة تفسّر — فيظنّ الزرّ معطّلاً. */
  const [err, setErr] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    const q = new URLSearchParams(window.location.search)
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const code = q.get('error') ?? h.get('error')
    if (!code) return null
    const why = q.get('error_description') ?? h.get('error_description') ?? ''
    /* النصُّ من العنوان لا يُعرض كما هو — يكتبه من يصنع الرابط؛ يُطابَق
       بالمعروف وإلّا فالاحتياطيّ. */
    return knownAuthErrorText(code, why.replace(/\+/g, ' '), 'تعذّر فتح دخول غوغل')
  })

  async function google() {
    setErr(null)
    setBusy(true)
    try {
      await signInWithGoogle()
      /* لا إفراغ لـbusy عند النجاح: الصفحة تغادر إلى غوغل، وإعادته تُظهر
         الزرّ نشطاً للحظة قبل أن تختفي الشاشة. لكنّ المغادرة قد لا تقع
         (الويب: الوعد يُحلّ قبل التحويل، والتحويل يفشل بلا شبكة) — فبعد
         عشر ثوانٍ وما زلنا هنا يعود الزرّ، وإلّا بقي الوحيدُ في الشاشة مطفأً. */
      window.setTimeout(() => setBusy(false), 10_000)
    } catch (e) {
      setErr(authErrorText(e, 'تعذّر فتح دخول غوغل'))
      setBusy(false)
    }
  }

  /* آبل لا تغادر الصفحة: ورقةُ النظام فوق التطبيق، والجلسة تقوم في المكان —
     فـbusy يعود عند الفشل وحده، والنجاح تبدّله الجلسةُ الجديدة بالإعداد. */
  async function apple() {
    setErr(null)
    setBusy(true)
    try {
      await signInWithApple()
    } catch (e) {
      if (!isAppleCancel(e)) setErr(authErrorText(e, 'تعذّر الدخول عبر آبل'))
      setBusy(false)
    }
  }

  if (email) return <SignUp initialMode={email} onBack={() => setEmail(false)} />

  /* الدخول صفحةٌ مستقلّة لا نزولٌ إلى لوحٍ تحت (علي ١ أكتوبر ٢٠٢٦: في
     التطبيق، ثمّ «انقل شاشة الدخول للموقع»). */
  const toSignin = () => setSigninPage(true)

  return (
    <div className={'screen intro native' + (signinPage ? ' signin-open' : '')}>
      {/* صفحة الهبوط (علي ٢ نوفمبر ٢٠٢٦) بدل الرأس والكتلة الواحدة: أزرارها
          كلّها تفتح صفحة الدخول. */}
      {!signinPage && <IntroLanding onSignin={toSignin} />}

      {/* صفحة الدخول بإطار الهبوط نفسه (علي ٢ نوفمبر ٢٠٢٦: «ضبط شكلها نفس الي
          قبلها»): الشعار في الرأس و«رجوع» فيه، والتلفزيون كما هو. */}
      {signinPage && (
        <IntroLanding onBack={() => setSigninPage(false)}>
          <h1 className="lp-title">تسجيل الدخول</h1>
          <p className="lp-sub">حسابك يحفظ رصيدك، ولا يعيد عليك سؤالاً سمعته</p>

          {onDone ? (
            /* الدخول موقوف: زرٌّ واحد يمرّ منه، ولا تُعرض أزرار مزوّدين لا تعمل.
             زرٌّ يعد بما لا يفي أسوأ من زرٍّ غائب. */
            <div className="signin-methods">
              <button className="method go-now" onClick={onDone}>
                ابدأ
              </button>
              <p className="signin-note">الدخول موقوف مؤقّتاً</p>
            </div>
          ) : (
            <div className="signin-methods">
              {/* آبل أوّلاً وفي تطبيق الآيفون وحده (علي ١ ديسمبر ٢٠٢٦، شرط آبل 4.8)، بنصّه
                  «سجل دخولك عبر» وشعار آبل (علي ١ أكتوبر ٢٠٢٦) وبلونٍ أسود كما تشترط
                  إرشادات آبل للزرّ — وكان مخفيّاً منذ تدقيق ٥ أكتوبر M1 حتى يعمل. */}
              {canSignInWithApple && (
                <button className="method apple" onClick={apple} disabled={busy}>
                  سجل دخولك عبر
                  <svg className="a-logo" viewBox="0 0 814 1000" role="img" aria-label="Apple">
                    <path
                      fill="currentColor"
                      d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"
                    />
                  </svg>
                </button>
              )}

              <button className="method google" onClick={google} disabled={busy}>
                {/* الشعار لا الكلمة (طلب علي ٢٧ سبتمبر ٢٠٢٦): حرف G بألوانه
                  الأربعة كما في إرشادات غوغل، والاسم في aria-label. */}
                {busy ? (
                  'جارٍ التحويل…'
                ) : (
                  <>
                    سجل دخولك عبر
                    <svg className="g-logo" viewBox="0 0 48 48" role="img" aria-label="Google">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  </>
                )}
              </button>

              <button className="method mail" onClick={() => setEmail('signin')}>
                سجل دخولك عبر البريد
              </button>
            </div>
          )}

          {/* الأزرار «سجل دخولك»، فمن لا حساب له يجد طريقه تحتها. وغوغل
            يُنشئ الحساب بأوّل دخول، فالتسجيل هنا للبريد. */}
          {!onDone && (
            <button className="signin-first" onClick={() => setEmail('signup')}>
              أول مرة؟ <u>اضغط هنا للتسجيل</u>
            </button>
          )}
          {err && <p className="signin-err">{err}</p>}
        </IntroLanding>
      )}

      <style>{introCss}</style>
    </div>
  )
}
