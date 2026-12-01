import { PushNotifications } from '@capacitor/push-notifications'
import { supabase } from './supabase'
import { isAndroid, isNativeApp } from './platform'

/**
 * الإشعارات — تطبيق الآيفون وحده الآن (قرار ٨ سبتمبر ٢٠٢٦: «على التطبيق الأصليّ
 * وحده لا الويب»؛ وأندرويد ينتظر حساب Play). المرحلة الأولى: إعلاناتُ المدير.
 *
 * الرمز للجهاز لا للحساب: يُسجَّل لصاحب الجلسة (`register_device_token`) كلّما
 * فُتح التطبيق والإذنُ ممنوح — فينتقل إلى من دخل على الجهاز، ويُحذف عند الخروج.
 */
export const canPush = isNativeApp && !isAndroid

/* «طُلب الإذن مرّة» — iOS يسأل مرّةً واحدة في عمر التطبيق ومن رفض أُغلق بابه،
   فالسؤال يُدّخر لما بعد أوّل لعبةٍ كاملة (التصميم المتّفق عليه). */
const ASKED_KEY = 'f6een.pushAsked'
const TOKEN_KEY = 'f6een.pushToken'
/* «أطفأها اللاعب من حسابي» — الإذنُ عند النظام يبقى، والرمز يُحذف من عندنا. */
const OFF_KEY = 'f6een.pushOff'

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k)
      else localStorage.setItem(k, v)
    } catch {
      /* لا مخزن — يُسأل مرّةً أخرى، ولا ضرر */
    }
  },
}

let listening = false
/** يربط مستمعي التسجيل مرّةً واحدة: الرمز يصل غير متزامن بعد `register()`. */
async function listen() {
  if (listening) return
  listening = true
  await PushNotifications.addListener('registration', async ({ value }) => {
    store.set(TOKEN_KEY, value)
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    await supabase.rpc('register_device_token', { p_token: value, p_platform: 'ios' })
  })
  await PushNotifications.addListener('registrationError', () => {
    /* بلا شبكة أو بلا قدرة — يُعاد عند الإقلاع القادم */
  })
}

export type PushState = 'on' | 'off' | 'denied' | 'unsupported'

/** حالة المفتاح في «حسابي». */
export async function pushState(): Promise<PushState> {
  if (!canPush) return 'unsupported'
  const { receive } = await PushNotifications.checkPermissions()
  if (receive === 'denied') return 'denied'
  if (receive !== 'granted' || store.get(OFF_KEY)) return 'off'
  return 'on'
}

/**
 * عند الإقلاع وبعد الدخول: إن كان الإذنُ ممنوحاً ولم يُطفئها اللاعب، يُجدَّد
 * التسجيل — آبل قد تغيّر الرمز، والجلسة قد تكون لحسابٍ آخر.
 */
export async function refreshPush() {
  if (!canPush || store.get(OFF_KEY)) return
  const { receive } = await PushNotifications.checkPermissions()
  if (receive !== 'granted') return
  await listen()
  await PushNotifications.register()
}

/** يطلب الإذن (إن لم يُطلب) ويسجّل. يُرجع الحالة بعده. */
export async function enablePush(): Promise<PushState> {
  if (!canPush) return 'unsupported'
  store.set(ASKED_KEY, '1')
  store.set(OFF_KEY, null)
  let { receive } = await PushNotifications.checkPermissions()
  if (receive === 'prompt' || receive === 'prompt-with-rationale') {
    receive = (await PushNotifications.requestPermissions()).receive
  }
  if (receive !== 'granted') return receive === 'denied' ? 'denied' : 'off'
  await listen()
  await PushNotifications.register()
  return 'on'
}

/** يطفئها من «حسابي»: يُحذف الرمز من القاعدة، والإذن عند النظام كما هو. */
export async function disablePush() {
  store.set(OFF_KEY, '1')
  await forgetToken()
}

/** قبل الخروج: الجهاز لم يعد لهذا الحساب. */
export async function forgetToken() {
  const token = store.get(TOKEN_KEY)
  if (!canPush || !token) return
  try {
    await supabase.rpc('unregister_device_token', { p_token: token })
  } catch {
    /* لا شبكة — يبقى الرمز حتى ينتقل لمن يدخل بعده أو تُسقطه آبل */
  }
}

/** بعد أوّل لعبةٍ كاملة: يُسأل مرّةً واحدة في عمر التطبيق. */
export async function askAfterFirstGame() {
  if (!canPush || store.get(ASKED_KEY)) return
  const { receive } = await PushNotifications.checkPermissions()
  if (receive !== 'prompt' && receive !== 'prompt-with-rationale') {
    store.set(ASKED_KEY, '1')
    return
  }
  await enablePush()
}
