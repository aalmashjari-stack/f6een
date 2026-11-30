import { useEffect } from 'react'
import roomArt from '../../assets/backgrounds/setup-room.jpg'
import { BrandLogo } from '../components/BrandLogo'
import splashBootHoldCss from './Splash.BootHold.css?inline'
import splashCss from './Splash.css?inline'

/* مدّة الشعار. ثانيةٌ وسبعمئة: تكفي لتكتمل حركة الدخول ويستقرّ الشعار لحظةً
   قبل الانتقال، ولا تطول فتصير ضريبةً يدفعها الحكم في كل تشغيل. */
const SPLASH_MS = 1700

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
 * تصميمٌ عاديّ: الشعار وحده على أرضيّة التطبيق (علي ١٨ نوفمبر ٢٠٢٦: «تصميم
 * عادي فيها الشعار و بس»، بعد أن صار التطبيق بالعرض فقُصّ كولاج الفئات الطوليّ).
 *
 * تنتقل وحدها بعد `SPLASH_MS`، وتنتقل فوراً بأي نقرة: من رآها مرّة لا يُجبَر
 * على انتظارها مرّة أخرى. والمؤقّت يُلغى عند التفكيك حتى لا ينادي `onDone`
 * بعد أن تكون الشاشة قد بُدِّلت أصلاً بالنقر.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, SPLASH_MS)
    return () => clearTimeout(t)
  }, [onDone])

  return (
    <div className="screen splash" onClick={onDone} role="presentation">
      <img className="splash-room" src={roomArt} alt="" aria-hidden="true" />
      <BrandLogo className="splash-logo" />

      <style>{splashCss}</style>
    </div>
  )
}
