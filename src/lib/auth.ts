import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { SocialLogin } from '@capgo/capacitor-social-login'
import { createRecoveryClient, supabase } from './supabase'
import { finishRecovery, openRecovery } from './recoverySession'
import { codeExchangeWorked, readConfirmLink, readRecoveryLink } from './emailLink'
import { isAndroid, isNativeApp } from './platform'
import { forgetToken } from './push'

/* معرّفا غوغل — علنيّان كمفتاح Supabase، والحارس هو تسجيلُهما في
   Google Cloud وSupabase لا سرّيّتُهما. */
const IOS_CLIENT_ID = import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID as string | undefined
const WEB_CLIENT_ID = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined

/* التهيئة مرّةً واحدة ولو نُقر الزرّ مراراً: نحفظ الوعد نفسه لا علماً
   منطقيّاً، فالنقرتان المتلاحقتان تنتظران تهيئةً واحدة بدل أن تبدأ
   ثانيةٌ قبل أن تنتهي الأولى. */
let socialReady: Promise<void> | null = null
function initSocial() {
  if (!socialReady) {
    socialReady = SocialLogin.initialize({
      google: { iOSClientId: IOS_CLIENT_ID, webClientId: WEB_CLIENT_ID },
      /* آبل في iOS وحده: ورقةُ النظام لا تحتاج معرّفاً ولا رابط رجوع (`''`). */
      ...(canSignInWithApple ? { apple: { redirectUrl: '' } } : {}),
    })
  }
  return socialReady
}

/**
 * الدخول عبر غوغل — مساران لأنّ السياقين مختلفان لا لأنّ الهويّة مختلفة.
 *
 * **الويب:** يغادر الصفحة إلى غوغل ثم يرجع إلى `redirectTo` ومعه `?code=`،
 * فيلتقطه العميل ويبادله بجلسة (انظر `detectSessionInUrl` في supabase.ts).
 * و`window.location.origin` لا عنوان مكتوب بيد: نفس الشيفرة تعمل على
 * `localhost:4173` وعلى `f6een.com` بلا فرع لكلٍّ منهما.
 *
 * **التطبيق الأصليّ:** هذا المسار كان يكسر الدخول كسراً صامتاً. أصلُ
 * الويب‑ڤيو في Capacitor هو `capacitor://localhost` لا الدومين، وSupabase
 * لا يقبله في `redirect_to`، فيتجاهله ويحوّل إلى `Site URL` المسجَّل عنده
 * — أي يفتح متصفّحاً على موقعٍ آخر ولا يعود إلى التطبيق أبداً (بلاغ علي،
 * ١ سبتمبر ٢٠٢٦). فالحلّ ألّا يغادر الشاشة أصلاً: ورقةُ دخولٍ من النظام
 * تعطي `idToken`، ويبادله `signInWithIdToken` بجلسة.
 */
export async function signInWithGoogle() {
  if (isNativeApp) return signInWithGoogleNative()
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })
  if (error) throw error
}

/**
 * الدخول داخل التطبيق — بلا متصفّح ولا إعادة توجيه.
 *
 * يشترط معرّفَ iOS وحده: هو الذي يصحّح التوقيع على الجهاز، وهو الجمهور
 * (`aud`) في الرمز الصادر — فيجب تسجيلُه في «Authorized Client IDs» عند
 * مزوّد غوغل في Supabase، وإلّا رُفض الرمز رغم صحّته. ومعرّفُ الويب
 * اختياريّ هنا: الحزمة لا تطلبه إلّا لوضع offline (طلبِ `serverAuthCode`)،
 * وهو ما لا نستعمله.
 *
 * و`nonce` صيغتان: **البصمة** إلى غوغل — يمرّرها `GIDSignIn` كما هي
 * ويُدرجها غوغل في الرمز كما هي — و**الخام** إلى Supabase، فهو يهشّئ ما
 * يستلمه (SHA-256 ستّ‑عشريّاً) ويقارن الناتج بما في الرمز. تمريرُ القيمة
 * نفسها للطرفين يُخرج `x` في الرمز و`SHA256(x)` في المقارنة، فلا يلتقيان.
 *
 * وأضلّتني **الجلسة المخزَّنة** قبل أن يستقيم هذا: كلُّ محاولةٍ كانت
 * تُقاس على رمزٍ قديم من محاولةٍ سابقة، فبدا السلوك متناقضاً — مرّةً
 * UUID ومرّةً بصمة — فطاردتُ ترميزاً لا وجود له، وحكمتُ على هذا الترتيب
 * نفسِه بالفشل وهو صحيح. لم يستقم القياس إلّا بعد `logout` قبل كلّ دخول.
 *
 * والحاسمُ كان التشخيصَ الذي يعرض المُرسَل وما في الرمز معاً: حين
 * تطابقا حرفاً بحرف وبقي الخطأ، لم يبقَ إلّا أنّ الطرف الآخر يهشّئ.
 */
async function signInWithGoogleNative() {
  /* أندرويد عكسُ iOS: Credential Manager يطلب معرّفَ **الويب**
     (`setServerClientId`) ويُصدر الرمز بجمهوره، ولا يعرف معرّف iOS أصلاً.
     ومعرّفُ أندرويد في Google Cloud لا يُمرَّر هنا — يكفي تسجيلُه بالحزمة
     وبصمة SHA-1 للتوقيع. والـ`nonce` يمضي كما هو في الاثنين، فالصيغتان
     أدناه تصلحان لهما. */
  const needed = isAndroid ? WEB_CLIENT_ID : IOS_CLIENT_ID
  if (!needed) {
    throw new Error(`ينقص ${isAndroid ? 'VITE_GOOGLE_WEB_CLIENT_ID' : 'VITE_GOOGLE_IOS_CLIENT_ID'} في .env`)
  }
  await initSocial()
  /* خروجٌ قبل الدخول: GIDSignIn يحتفظ بجلسة غوغل في Keychain — تبقى بعد
     حذف التطبيق نفسه — فيردّ رمزاً مخزَّناً بـ`nonce` محاولةٍ سابقة بدل
     أن يطلب واحداً جديداً. ظهر ذلك بالتشخيص: أرسلنا بصمةً وعاد في الرمز
     UUID من محاولةٍ قبلها. */
  try {
    await SocialLogin.logout({ provider: 'google' })
  } catch {
    /* لا جلسة تُغلق — وهذا هو المطلوب أصلاً */
  }
  const rawNonce = crypto.randomUUID()
  const hashedNonce = await sha256Hex(rawNonce)
  const res = await SocialLogin.login({ provider: 'google', options: { nonce: hashedNonce } })
  const idToken = res.provider === 'google' && 'idToken' in res.result ? res.result.idToken : null
  if (!idToken) throw new Error('لم يُرجِع غوغل رمزَ هويّة')
  const { error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
    nonce: rawNonce,
  })
  if (error) throw error
}

/**
 * «سجل دخولك عبر Apple» — في تطبيق iOS وحده.
 *
 * شرطُ متجر آبل (Guideline 4.8): تطبيقٌ فيه دخولٌ بغوغل يعرض معه دخولاً يحفظ
 * الخصوصيّة (الاسم والبريد وحدهما، وإخفاء البريد). والموقع وأندرويد بلا زرّ:
 * الشرط على تطبيق iOS، ودخول آبل في الويب يحتاج «Services ID» ورابطاً.
 */
export const canSignInWithApple = isNativeApp && !isAndroid

/**
 * المسار كغوغل الأصليّ تماماً: ورقةُ النظام تعطي `idToken`، و`signInWithIdToken`
 * يبادله بجلسة. و`nonce` بالصيغتين نفسيهما: البصمة إلى آبل (تُدرجها في الرمز
 * كما هي) والخام إلى Supabase (يهشّئ ويقارن). ومعرّفُ الحزمة `com.f6een.app`
 * يجب أن يكون في Supabase ← Providers ← Apple ← Client IDs، وإلّا رُفض الرمز.
 *
 * والاسم لا يأتي إلّا **في أوّل دخولٍ** على الإطلاق (آبل لا تعيده بعدها)، ولا
 * يحمله الرمز — فيُكتب في `user_metadata` بالحقول نفسها التي يكتبها التسجيل
 * بالبريد، ما دام فارغاً.
 */
export async function signInWithApple() {
  if (!canSignInWithApple) throw new Error('الدخول عبر آبل في تطبيق الآيفون وحده')
  await initSocial()
  const rawNonce = crypto.randomUUID()
  const res = await SocialLogin.login({
    provider: 'apple',
    options: { scopes: ['name', 'email'], nonce: await sha256Hex(rawNonce) },
  })
  const r = res.provider === 'apple' ? res.result : null
  if (!r?.idToken) throw new Error('لم تُرجِع آبل رمزَ هويّة')
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: r.idToken,
    nonce: rawNonce,
  })
  if (error) throw error
  const first = r.profile.givenName?.trim() ?? ''
  const last = r.profile.familyName?.trim() ?? ''
  if ((first || last) && !data.user?.user_metadata?.first_name) {
    /* فشلُ حفظ الاسم لا يُفشل الدخول: الجلسة قامت، والاسم زينة. */
    await supabase.auth
      .updateUser({ data: { first_name: first, last_name: last, full_name: `${first} ${last}`.trim() } })
      .catch(() => {})
  }
}

/** ألغى اللاعب ورقة آبل بنفسه (ASAuthorizationError.canceled = 1001) — ليس خطأً يُعرض. */
export function isAppleCancel(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e ?? '')
  return /1001|cancel/i.test(m)
}

/** هل في الجلسة الحاليّة هويّةُ آبل؟ (من دخل عبر آبل ولو مرّةً) */
async function hasAppleIdentity(): Promise<boolean> {
  const { data } = await supabase.auth.getUser()
  return !!data.user?.identities?.some((i) => i.provider === 'apple')
}

/**
 * إلغاءُ ربط آبل قبل حذف الحساب — شرطُ آبل (Guideline 5.1.1(v)): الحذفُ يُلغي
 * الرمز عند آبل نفسها. لا نخزّن رموز آبل، فنطلب الآن رمزَ تفويضٍ جديداً (ورقةُ
 * النظام بـFace ID) ونرسله إلى الخادم، وهو يبادله ويُلغيه بمفتاحه (`appleSiwa.mjs`).
 *
 * يُرجع `false` إن ألغى اللاعب الورقة — فيتوقّف الحذف ولا يُكمَل نصفُه. وعطلُ
 * الخادم أو آبل لا يمنع الحذف: الحسابُ حقُّ صاحبه، والإلغاء يُسجَّل في الخادم.
 */
async function revokeAppleLink(): Promise<boolean> {
  if (!canSignInWithApple || !(await hasAppleIdentity())) return true
  await initSocial()
  let code: string | undefined
  try {
    const res = await SocialLogin.login({ provider: 'apple', options: { scopes: [] } })
    /* بلا useProperTokenExchange تحمل `accessToken.token` رمزَ التفويض نفسه. */
    code = res.provider === 'apple' ? (res.result.accessToken?.token ?? undefined) : undefined
  } catch {
    return false
  }
  if (!code) return true
  try {
    await fetch('https://f6een.com/api/apple/siwa/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    /* انظر أعلاه: لا يمنع الحذف */
  }
  return true
}

/** بصمة SHA-256 نصّاً ستّ‑عشريّاً — الصيغة التي يحسبها Supabase للمقارنة. */
async function sha256Hex(input: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * الخروج — ومن غوغل أيضاً في التطبيق.
 *
 * بلا سطر `logout` يبقى حسابُ غوغل مختاراً في النظام، فالنقرةُ التالية
 * تدخل بالحساب نفسه بلا سؤال — ويبدو للاعب أنّ الخروج لم يعمل.
 * والفشلُ هنا لا يُوقف الخروج من Supabase: الجلسة هي ما يهمّ.
 */
/**
 * معرّفُ صاحب الجلسة الحالية.
 *
 * تلزم لأنّ RLS **لا يكفي وحده** للتصفية: سياسةُ «المدير يقرأ الكلّ» تُجمع
 * مع سياسة «كلٌّ يقرأ صفّه» بـOR، فيرى المديرُ صفوف الجميع — فينفجر
 * `.single()` ويرى في «ألعابي» ألعابَ غيره. الاستعلامُ يقيّد نفسه بنفسه،
 * وRLS حارسٌ خلفه لا مصفاةٌ أمامه.
 *
 * تُقرأ من الجلسة المحفوظة محلّياً بلا طلبِ شبكة.
 */
export async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const id = data.session?.user.id
  if (!id) throw new Error('لا جلسة مفتوحة')
  return id
}

export async function signOut() {
  /* الجهاز لم يعد لهذا الحساب: رمزُ الإشعارات يُحذف قبل أن تسقط الجلسة. */
  await forgetToken()
  if (isNativeApp) {
    try {
      await SocialLogin.logout({ provider: 'google' })
    } catch {
      /* لا شيء: قد لا تكون التهيئة جرت أصلاً في هذه الجلسة */
    }
  }
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

/**
 * الجلسة الحالية.
 *
 * `undefined` تعني «ما زلت أقرأ» لا «لا يوجد» — والتفريق بينهما ضروريّ:
 * بدونه تومض شاشة الدخول لحظةً أمام لاعبٍ مسجَّل أصلاً في كل تشغيل، لأنّ
 * قراءة الجلسة من المخزن غير فوريّة.
 */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    let alive = true
    supabase.auth.getSession().then(({ data }) => {
      if (alive) setSession(data.session)
    })
    /* يلتقط أيضاً اللحظة التي يُبادَل فيها `?code=` بجلسة بعد العودة من غوغل. */
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      if (alive) setSession(s)
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [])

  return session
}

/**
 * حذف الحساب نهائياً — شرط متجر آبل، ووعدٌ في سياسة الخصوصيّة المنشورة.
 *
 * الحذف يقع في القاعدة عبر `delete_own_account`، ويجرف معه الرصيد وذاكرة
 * الأسئلة والجلسات بـ`on delete cascade`. ثم يُخرَج المستخدم محلّياً لأنّ
 * رمز جلسته يبقى في المتصفّح بعد اختفاء الحساب من الخادم — وبدون هذا يظلّ
 * التطبيق يظنّه داخلاً حتى ينتهي صلاحيّة الرمز.
 */
export async function deleteAccount() {
  /* من دخل عبر آبل: إلغاءُ الربط عند آبل أوّلاً. وإن ألغى ورقة التأكيد لم يُحذف شيء. */
  if (!(await revokeAppleLink())) throw new Error('أُلغي تأكيد آبل — لم يُحذف الحساب')
  const { error } = await supabase.rpc('delete_own_account')
  if (error) throw error
  await supabase.auth.signOut()
}

/** بيانات التسجيل. الهاتف والميلاد اختياريّان في الاستعمال، مطلوبان في النموذج. */
export interface SignUpFields {
  firstName: string
  lastName: string
  email: string
  birthDate: string // YYYY-MM-DD
  dialCode: string // مثل +965
  phone: string
  password: string
}

/**
 * إنشاء حساب بالبريد وكلمة السرّ.
 *
 * **الحقول الزائدة محفوظة لاستعمال لاحق بقرار علي (٢٧ أغسطس ٢٠٢٦)** — لا
 * يقرؤها شيء في اللعبة اليوم. وموضعها `user_metadata` لا جدولٌ جديد: بيانات
 * ملفٍّ شخصيّ لا يُستعلَم عنها، فوضعها هنا يوفّر هجرةً وعموداً لكل حقل
 * يُضاف أو يُحذف. والرصيد وذاكرة الأسئلة تبقى في جداولهما.
 *
 * وما دامت تُجمع، فهي تُذكر في سياسة الخصوصيّة وفي إقرار المتجرين — وتاريخ
 * الميلاد خاصّةً يجرّ التزامات بيانات الأطفال.
 *
 * ولا يُلمس `profiles`: المُطلِق `handle_new_user` يُنشئ صفّه بالرصيد وحده.
 */
export async function signUpWithEmail(f: SignUpFields) {
  const { data, error } = await supabase.auth.signUp({
    email: f.email.trim(),
    password: f.password,
    options: {
      emailRedirectTo: window.location.origin,
      data: {
        first_name: f.firstName.trim(),
        last_name: f.lastName.trim(),
        full_name: `${f.firstName.trim()} ${f.lastName.trim()}`.trim(),
        /* اختياريّ منذ ٥ أكتوبر ٢٠٢٦: الفارغ null كالهاتف لا نصّاً فارغاً. */
        birth_date: f.birthDate || null,
        /* الصفر البادئ يُحذف: من يكتب ٠٥٠… مع رمز دولة يُنتج رقماً خاطئاً. */
        phone: f.phone.trim() ? `${f.dialCode}${f.phone.trim().replace(/^0+/, '')}` : null,
      },
    },
  })
  if (error) throw error

  /* تأكيد البريد مفعّل في المشروع، فالتسجيل الناجح لا يعطي جلسة بل يرسل
     رسالة. نُرجع هذا صراحةً كي تقول الشاشة «افحص بريدك» بدل أن تنتظر
     جلسةً لا تأتي. */
  return { needsEmailConfirmation: !data.session }
}

/** الدخول بحساب بريد موجود. */
export async function signInWithEmail(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw error
}

/* أخطاء الخادم بالعربيّة — بالرمز أوّلاً ثمّ بنصّ الرسالة لما لا رمز له.
   كانت الشاشات تعرض `e.message` خاماً: «Invalid login credentials» أمام
   لاعبٍ أخطأ كلمة السرّ (مراجعة ٢٥ سبتمبر ٢٠٢٦). */
/**
 * أقصرُ كلمة سرّ — وهو نفسه «Minimum password length» في Supabase ←
 * Authentication ← Sign In / Providers ← Email (رُفع إلى 8 في ٦ أكتوبر ٢٠٢٦).
 * موضعٌ واحد: كان الرقم في شاشتين ورسالةُ الخادم تقول «ستّة».
 */
export const MIN_PASSWORD = 8

const AUTH_ERRORS: [RegExp, string][] = [
  [/invalid_credentials|invalid login credentials/i, 'البريد أو كلمة المرور غير صحيحة'],
  [/email_not_confirmed|email not confirmed/i, 'أكّد بريدك أوّلاً من الرسالة التي وصلتك'],
  [/user_already_exists|already registered|already been registered/i, 'هذا البريد مسجَّل من قبل — ادخل به'],
  [/weak_password|password should be/i, `كلمة المرور ${MIN_PASSWORD} أحرف على الأقل`],
  [/same_password/i, 'كلمة المرور الجديدة هي نفسها القديمة'],
  [/email_address_invalid|invalid email|unable to validate email/i, 'البريد غير صالح'],
  [
    /rate_limit|rate limit|too many requests|for security purposes/i,
    'محاولات كثيرة — انتظر دقيقة ثمّ أعد المحاولة',
  ],
  [/otp_expired|token has expired|expired/i, 'انتهت صلاحيّة الرابط — اطلب رابطاً جديداً'],
  [/failed to fetch|network|timed out|load failed|aborted/i, 'تعذّر الاتّصال — تحقّق من اتصالك'],
]

/**
 * نصٌّ عربيّ لخطأٍ من الخادم أو الشبكة. العربيّ يمرّ كما هو (رسائلنا نحن)،
 * والمعروف يُترجَم، وما سواه يعود بالاحتياطيّ الذي تسمّيه الشاشة.
 */
export function authErrorText(e: unknown, fallback: string): string {
  const code = e && typeof e === 'object' && 'code' in e ? String((e as { code?: unknown }).code ?? '') : ''
  const message =
    e instanceof Error
      ? e.message
      : e && typeof e === 'object' && 'message' in e
        ? String((e as { message?: unknown }).message ?? '')
        : ''
  if (/[؀-ۿ]/.test(message)) return message
  return knownAuthErrorText(code, message, fallback)
}

/**
 * المعروفُ يُترجَم وما سواه احتياطيّ — **بلا تمرير العربيّ**. لخطأٍ يأتي في
 * عنوان الصفحة (`?error_description=`): العنوانُ يكتبه من يصنع الرابط، فلو
 * مرّ نصُّه لعرض أيُّ أحدٍ جملته على f6een.com نفسه (تصيّد بنطاقنا).
 */
export function knownAuthErrorText(code: string, message: string, fallback: string): string {
  for (const [re, text] of AUTH_ERRORS) if (re.test(code) || re.test(message)) return text
  return fallback
}

/**
 * طلب استعادة كلمة السرّ.
 *
 * **لا يُفشى وجودُ البريد من عدمه**: Supabase يردّ بنجاحٍ في الحالين عمداً،
 * والشاشة تقول «إن كان لديك حساب فستصلك رسالة». وإفشاؤه يجعل النموذج
 * أداةَ تعدادٍ لحسابات اللاعبين.
 *
 * و`redirectTo` يعيده إلى الموقع ومعه رمزٌ في الرابط، فيلتقطه العميل
 * (`detectSessionInUrl`) ويفتح جلسةً محدودةً تكفي لتغيير كلمة السرّ وحدها.
 * والعنوان يُشتقّ من `window.location.origin` لا يُكتب: نفس الشيفرة تعمل
 * على localhost وعلى f6een.com — والعنوانُ نفسه يجب أن يكون في
 * Authentication ← URL Configuration ← Redirect URLs وإلّا عاد اللاعب إلى
 * موقعٍ آخر (وقع من قبل، انظر تعليق `signInWithGoogle`).
 */
export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/?recovery=1`,
  })
  if (error) throw error
}

/* جلسةُ رابط الاستعادة حتى تُحفظ الكلمة؛ null لرابط `?code=` القديم، فجلستُه
   في العميل نفسه — ولا يُبادَل إلّا في المتصفّح الذي طلبه. */
let recovering: ReturnType<typeof createRecoveryClient> | null = null

/** بريدُ الحساب الذي ستتغيّر كلمته. */
export async function recoveryEmail(): Promise<string | null> {
  const { data } = await (recovering ?? supabase).auth.getSession()
  return data.session?.user.email ?? null
}

/** يضع كلمة السرّ الجديدة — يُنادى بعد أن ينفع رابطُ الاستعادة. */
export async function setNewPassword(password: string) {
  if (recovering) {
    await finishRecovery(recovering, supabase, password)
    recovering = null
    return
  }
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

/**
 * إعادة إرسال بريد التأكيد.
 *
 * من سجّل ثمّ ضاعت الرسالة أو انتهت صلاحيتها كان يقف بلا مخرج: لا يدخل
 * لأنّ حسابه غير مؤكَّد، ولا يسجّل ثانيةً لأنّ البريد مأخوذ.
 */
export async function resendConfirmation(email: string) {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: window.location.origin },
  })
  if (error) throw error
}

/* عنوانُ الإقلاع يُلتقط عند تحميل الوحدة: تحميلُ الوحدات متزامن ويسبق أيّ
   عملٍ غير متزامن لعميل Supabase، فهذه القراءة وحدها ترى الرابط كما وصل. */
const BOOT_SEARCH = typeof location !== 'undefined' ? location.search : ''

/**
 * حالُ رابط الاستعادة: `off` لا رابط، و`checking` ريثما يُتحقَّق، ثمّ
 * `ready` بجلسةٍ تكفي لتغيير الكلمة، أو `failed` لرابطٍ لم يعد صالحاً.
 */
export type RecoveryState = 'off' | 'checking' | 'ready' | 'failed'

/**
 * هل فُتحت هذه الجلسة برابط استعادة، وهل نفع الرابط؟
 *
 * **و`failed` حالةٌ أولى لا استثناء**: كانت الشيفرة تشترط جلسةً لعرض الشاشة،
 * فمن فتح رابطاً ميّتاً رأى الصفحة الرئيسة بلا حرفٍ يشرح — وهذا ما رآه علي
 * في ٨ سبتمبر ٢٠٢٦. صمتُ الفشل أسوأ من الفشل: يظنّه اللاعب عطباً في اللعبة
 * فلا يعيد المحاولة.
 *
 * ولا يُعتمد على حدث `PASSWORD_RECOVERY`: يُطلق مرّةً عند الإقلاع، وقد يسبق
 * اشتراكَ React فيضيع بلا رجعة — فالحكم من الجلسة والعنوان لا من الحدث.
 */
export function useRecoveryMode(): RecoveryState {
  const [state, setState] = useState<RecoveryState>(() =>
    readRecoveryLink(BOOT_SEARCH).kind === 'none' ? 'off' : 'checking',
  )

  useEffect(() => {
    const link = readRecoveryLink(BOOT_SEARCH)
    if (link.kind === 'none') return
    let alive = true
    const settle = (ok: boolean) => alive && setState(ok ? 'ready' : 'failed')

    if (link.kind === 'token') {
      /* `token_hash` يُتحقَّق منه عند الخادم، فيعمل ولو فُتح في متصفّح غير
         الذي طلب. ويُمحى من العنوان بعده: يُستهلك مرّةً واحدة، وإعادةُ
         التحميل به تفشل بلا سبب ظاهر. */
      const temp = createRecoveryClient()
      openRecovery(temp, link.tokenHash)
        .then((ok) => {
          if (ok) recovering = temp
          settle(ok)
        })
        .catch(() => settle(false))
        .finally(() => {
          const url = new URL(window.location.href)
          /* و`recovery` معهما: بقاؤه وحده يُقرأ رابطاً قديماً، فتُعرض الشاشة
             بعد إعادة التحميل للحساب المفتوح لا لحساب الرابط. */
          for (const k of ['recovery', 'token_hash', 'type']) url.searchParams.delete(k)
          window.history.replaceState(window.history.state, '', url.toString())
        })
      return () => {
        alive = false
      }
    }

    /* مسار `?code=`: العميل يبادله أثناء إقلاعه، و`getSession` ينتظر انتهاء
       ذلك الإقلاع — فتُقرأ النتيجة بعده لا قبله. */
    supabase.auth
      .getSession()
      .then(({ data }) => settle(codeExchangeWorked(window.location.search, !!data.session)))
      .catch(() => settle(false))
    return () => {
      alive = false
    }
  }, [])

  return state
}

/** حالُ رابط التأكيد: `ok` تعني أنّ الحساب تأكّد وفُتحت جلسته. */
export type ConfirmState = 'off' | 'checking' | 'ok' | 'failed'

/**
 * تأكيدُ الحساب برابط البريد.
 *
 * `verifyOtp` يتحقّق من `token_hash` عند الخادم بلا حاجةٍ إلى ذاكرة متصفّح،
 * فيعمل ولو سجّل اللاعب على جهاز وفتح بريده على آخر — وهي الحالة الغالبة:
 * يسجّل على جواله ثمّ يفتح البريد حيث كان مفتوحاً.
 *
 * والنجاح لا شاشة له: تُفتح الجلسة فيدخل اللاعب لعبته، ودخولُه هو التأكيد.
 * والفشل وحده يحتاج قولاً — انظر `ConfirmEmail`.
 */
export function useEmailConfirm(): ConfirmState {
  const [state, setState] = useState<ConfirmState>(() =>
    readConfirmLink(BOOT_SEARCH).kind === 'none' ? 'off' : 'checking',
  )

  useEffect(() => {
    const link = readConfirmLink(BOOT_SEARCH)
    if (link.kind === 'none') return
    let alive = true
    /* المعاملات تُمسح في الحالين — يُستهلك الرمز مرّةً، وإعادةُ التحميل به
       تفشل بلا سبب ظاهر. **وبوّابةُ الاتجاه لا تُعاد هنا**: شاشةُ الفشل
       تأتي بعد هذا السطر، وإعادتُها تحجبها. تُعاد عند مغادرة الشاشة. */
    const strip = () => {
      const url = new URL(window.location.href)
      for (const k of ['confirm', 'token_hash', 'type']) url.searchParams.delete(k)
      window.history.replaceState(window.history.state, '', url.toString())
    }
    const gateBack = () => document.documentElement.removeAttribute('data-portrait-ok')

    /* بلا `token_hash` فالرابط بالشكل القديم: العميل يبادل `?code=` وحده
       أثناء الإقلاع، فيُقرأ ما انتهى إليه لا أكثر. */
    if (link.kind !== 'token') {
      supabase.auth.getSession().then(({ data }) => {
        strip()
        if (data.session) gateBack()
        if (alive) setState(data.session ? 'ok' : 'failed')
      })
      return () => {
        alive = false
      }
    }

    /* **لا يُبدَّل حسابُ من هو داخلٌ أصلاً** (فحص ٢٩ نوفمبر): الرابط يعمل في أيّ
       متصفّح، فرابطٌ أرسله غيرُك من بريده كان يُدخل متصفّحك حسابَه بلا كلمة —
       وما تشتريه بعدها يذهب إليه. فإن كانت هنا جلسةٌ لحسابٍ آخر: يتأكّد الحساب
       الجديد عند الخادم (وهذا ما جاء الرابط له)، وتعود الجلسة القائمة كما كانت. */
    supabase.auth
      .getSession()
      .then(async ({ data: before }) => {
        const prior = before.session
        const res = await supabase.auth.verifyOtp({ type: 'signup', token_hash: link.tokenHash })
        const switched = res.data.session && prior && res.data.session.user.id !== prior.user.id
        if (switched) {
          await supabase.auth.setSession({
            access_token: prior.access_token,
            refresh_token: prior.refresh_token,
          })
        }
        return res
      })
      .then(({ data, error }) => {
        const ok = !error && !!data.session
        /* والنجاحُ يمضي إلى اللعبة، واللعبةُ أفقيّة. */
        if (ok) gateBack()
        if (alive) setState(ok ? 'ok' : 'failed')
      })
      .catch(() => alive && setState('failed'))
      .finally(strip)
    return () => {
      alive = false
    }
  }, [])

  return state
}
