import { useState } from 'react'
import travelArt from '../../assets/categories/travel.jpg'
import sponsorLogo from '../../assets/sponsors/adventuresholic.png'
import { displayName } from '../game/bank'
import css from './NewCategoryNews.css?inline'

/**
 * نافذة «فئة جديدة» فوق صفحة الإعداد — طلب علي ١٣ ديسمبر ٢٠٢٦: صورة الفئة
 * الجديدة واسمها، وتحتها «برعاية» وشعار الراعي.
 *
 * تُعرض **مرّةً واحدة في الجهاز** لكلّ إعلان: المفتاح يحمل اسم الإعلان، فإعلانٌ
 * قادم بمفتاحٍ جديد يظهر لمن أغلق هذا.
 *
 * والصورة مشحونة في الحزمة لا من القاعدة: النافذة تظهر لحظة الفتح، قبل أن
 * يصل رابط الصورة المرفوعة من اللوحة.
 */
const NEWS = {
  key: 'f6een.news.travel-2026-12',
  category: 'سياحة وسفر',
  art: travelArt,
  sponsor: 'adventuresholic',
  /* حساب الراعي في إنستقرام — من علي ١٣ ديسمبر (بدل موقعه). الضغط على الشعار يفتحه: في التطبيق الأصليّ
     يحوّل Capacitor الهدف الجديد إلى سفاري النظام، وفي الموقع تبويبٌ جديد. */
  sponsorUrl: 'https://www.instagram.com/stories/adventuresholic/',
  /* شعار الراعي من علي (سطح المكتب، ١٣ ديسمبر)؛ وبلا شعار يُكتب الاسم. */
  sponsorLogo: sponsorLogo as string | undefined,
}

export function needsNews(): boolean {
  try {
    return !localStorage.getItem(NEWS.key)
  } catch {
    return false
  }
}

export function NewCategoryNews({ onClose }: { onClose: () => void }) {
  const [closing, setClosing] = useState(false)
  const close = () => {
    try {
      localStorage.setItem(NEWS.key, '1')
    } catch {
      /* بلا مخزن تظهر في الفتح القادم أيضاً — ولا ضرر */
    }
    setClosing(true)
    window.setTimeout(onClose, 180)
  }

  return (
    <div className={`ncn${closing ? ' out' : ''}`} role="dialog" aria-modal="true" onClick={close}>
      <style>{css}</style>
      <div className="ncn-card" onClick={(e) => e.stopPropagation()}>
        <button className="ncn-x" onClick={close} aria-label="إغلاق">
          ✕
        </button>
        <div className="ncn-art" style={{ backgroundImage: `url("${NEWS.art}")` }} />
        <div className="ncn-text">
          <h2 className="ncn-title">فئة جديدة</h2>
          <p className="ncn-name">{displayName(NEWS.category)}</p>
          <a className="ncn-sponsor" href={NEWS.sponsorUrl} target="_blank" rel="noopener" onClick={close}>
            <span>برعاية</span>
            {NEWS.sponsorLogo ? (
              <img src={NEWS.sponsorLogo} alt={NEWS.sponsor} />
            ) : (
              <b dir="ltr">{NEWS.sponsor}</b>
            )}
          </a>
        </div>
      </div>
    </div>
  )
}
