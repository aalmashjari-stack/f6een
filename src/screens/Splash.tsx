import { useEffect, useState } from 'react'
import roomArt from '../../assets/backgrounds/setup-room.jpg'
import { LogoIntro } from '../components/LogoIntro'
import splashBootHoldCss from './Splash.BootHold.css?inline'
import splashCss from './Splash.css?inline'

/* بعد أن تتركّب الكلمة: لحظةٌ تُقرأ فيها، ولا تطول فتصير ضريبةً يدفعها الحكم في كل تشغيل. */
const HOLD_MS = 900
/* ولا يعلق التشغيل على حركةٍ لم تنتهِ لأيّ سبب. */
const SPLASH_MAX_MS = 9000

/**
 * سطحٌ صامت بلون الهويّة — بديل الشعار في المتصفّح.
 *
 * الانتظار قبل أول شاشة لا يُلغى بإلغاء الشعار: قراءةُ الجلسة من المخزن ليست
 * فوريّة، وبدون حجبٍ تومض شاشة الدخول أمام لاعبٍ مسجَّل أصلاً. فيبقى الحجب
 * ويسقط التعريف.
 *
 * ولا علامةَ تحميل فيه: المدّة أجزاءُ ثانية في الغالب، ودوّارةٌ تظهر وتختفي
 * في تلك المدّة تُقلق أكثر ممّا تطمئن. و`aria-busy` تقول للقارئ الصوتيّ ما
 * لا يقوله الفراغ.
 *
 * وهو `fixed` لا `.screen`: صنف الشاشة يجرّ حركةَ دخولٍ وخطَّي هويّةٍ علويّين
 * (`theme.css`) — ومضةٌ زائدة في لحظةٍ الغرضُ منها ألّا يومض شيء.
 */
export function BootHold() {
  return (
    <div className="boot-hold" aria-busy="true">
      <style>{splashBootHoldCss}</style>
    </div>
  )
}

/**
 * شاشة الشعار — أوّل ما يُرى عند تشغيل **التطبيق المثبَّت**. ولا تُصيَّر في
 * الموقع أصلاً: هناك تبدأ `splashDone` منتهيةً — انظر `isNativeApp` في `App`،
 * ومن ينتظر في المتصفّح يرى [BootHold] أعلاه بدلها.
 *
 * كلمة «فطين» تتركّب على أرضيّة التطبيق ولا شيء معها (علي ٢٤ ديسمبر ٢٠٢٦؛ وكان الشعار
 * ثابتاً منذ ١٨ نوفمبر). وصورة الإقلاع الأصليّة قبلها **بلا شعار** لهذا السبب: لو حملته
 * لظهر كاملاً ثمّ اختفى ليتركّب.
 *
 * تنتقل وحدها بعد استقرار الكلمة بـ`HOLD_MS`، وتنتقل فوراً بأي نقرة: من رآها مرّة لا يُجبَر
 * على انتظارها مرّة أخرى. والمؤقّت يُلغى عند التفكيك حتى لا ينادي `onDone`
 * بعد أن تكون الشاشة قد بُدِّلت أصلاً بالنقر.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const [settled, setSettled] = useState(false)
  const [settle] = useState(() => () => setSettled(true))
  useEffect(() => {
    const t = setTimeout(onDone, settled ? HOLD_MS : SPLASH_MAX_MS)
    return () => clearTimeout(t)
  }, [settled, onDone])

  return (
    <div className="screen splash" onClick={onDone} role="presentation">
      <img className="splash-room" src={roomArt} alt="" aria-hidden="true" />
      <LogoIntro onSettled={settle} />

      <style>{splashCss}</style>
    </div>
  )
}
