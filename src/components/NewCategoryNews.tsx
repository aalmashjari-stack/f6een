import { useState } from 'react'
import { displayName } from '../game/bank'
import { supabase } from '../lib/supabase'
import css from './NewCategoryNews.css?inline'

/**
 * نافذة «فئة جديدة» فوق صفحة الإعداد — طلب علي ١٣ ديسمبر ٢٠٢٦: صورة الفئة
 * الجديدة واسمها، وتحتها «برعاية» وشعار الراعي.
 *
 * **المحتوى من القاعدة لا من الحزمة** (جدول `news`، لسان «الإعلان» في اللوحة):
 * كانت مكتوبةً هنا (PR #413)، فإعلانُ فئةٍ أو راعٍ جديد في التطبيقين ينتظر
 * بناءً ومراجعة متجرين. الآن يُقرأ عند الفتح.
 *
 * تُعرض **مرّةً واحدة في الجهاز** لكلّ إعلان: المفتاح يتبدّل حين تتبدّل الفئة
 * (`admin_set_news`)، فإعلانٌ قادم يظهر لمن أغلق السابق.
 */
export interface News {
  key: string
  active: boolean
  category: string
  /** صورة الإعلان، أو صورة الفئة المرفوعة حين تغيب. */
  art: string | null
  sponsor_name: string | null
  sponsor_logo: string | null
  sponsor_url: string | null
}

const seenKey = (k: string) => `f6een.news.${k}`

function seen(k: string): boolean {
  try {
    return !!localStorage.getItem(seenKey(k))
  } catch {
    /* بلا مخزن لا نعرض: تظهر في كلّ فتحٍ وتزعج */
    return true
  }
}

/* الصورة تُجلب قبل الظهور — وإلّا ظهرت النافذة ببطاقةٍ فارغة ثمّ امتلأت. */
function preload(src: string | null): Promise<void> {
  if (!src) return Promise.resolve()
  return new Promise((done) => {
    const img = new Image()
    img.onload = img.onerror = () => done()
    img.src = src
  })
}

/** الإعلان الذي يُعرض الآن، أو null: لا إعلان، أو موقوف، أو أُغلق في هذا الجهاز. */
export async function loadNews(): Promise<News | null> {
  const { data, error } = await supabase.rpc('current_news')
  const n = data as News | null
  if (error || !n || !n.active || seen(n.key)) return null
  await Promise.all([preload(n.art), preload(n.sponsor_logo)])
  return n
}

/**
 * `preview`: معاينة اللوحة — الإغلاق لا يُحفظ، والرابط لا يُتبَع.
 */
export function NewCategoryNews({
  news,
  onClose,
  preview = false,
}: {
  news: News
  onClose: () => void
  preview?: boolean
}) {
  const [closing, setClosing] = useState(false)
  const close = () => {
    if (!preview) {
      try {
        localStorage.setItem(seenKey(news.key), '1')
      } catch {
        /* بلا مخزن — ولا ضرر */
      }
    }
    setClosing(true)
    window.setTimeout(onClose, 180)
  }

  const sponsor = news.sponsor_logo ? (
    <img src={news.sponsor_logo} alt={news.sponsor_name ?? ''} />
  ) : (
    news.sponsor_name && <b dir="ltr">{news.sponsor_name}</b>
  )
  const hasSponsor = !!(news.sponsor_logo || news.sponsor_name)

  return (
    <div className={`ncn${closing ? ' out' : ''}`} role="dialog" aria-modal="true" onClick={close}>
      <style>{css}</style>
      <div className="ncn-card" onClick={(e) => e.stopPropagation()}>
        <button className="ncn-x" onClick={close} aria-label="إغلاق">
          ✕
        </button>
        {news.art && <div className="ncn-art" style={{ backgroundImage: `url("${news.art}")` }} />}
        <div className="ncn-text">
          <h2 className="ncn-title">فئة جديدة</h2>
          <p className="ncn-name">{displayName(news.category)}</p>
          {hasSponsor &&
            (news.sponsor_url && !preview ? (
              /* في التطبيق الأصليّ يحوّل Capacitor الهدف الجديد إلى سفاري النظام، وفي الموقع تبويبٌ جديد. */
              <a
                className="ncn-sponsor"
                href={news.sponsor_url}
                target="_blank"
                rel="noopener"
                onClick={close}
              >
                <span>برعاية</span>
                {sponsor}
              </a>
            ) : (
              <div className="ncn-sponsor">
                <span>برعاية</span>
                {sponsor}
              </div>
            ))}
        </div>
      </div>
    </div>
  )
}
