import { useState, type ReactNode } from 'react'
import { ZoomablePhoto } from './ZoomablePhoto'
import { picFit, type PicFit } from './picFit'
import picLayoutCss from './PicLayout.css?inline'

/**
 * تقسيمة الشاشة المصوّرة — واحدةٌ لكلّ شاشات السؤال والجواب (طلب علي ٢٠ ديسمبر
 * ٢٠٢٦): الصورة يميناً في إطارٍ ثابت، والسؤال وتحته الأزرار يساراً.
 *
 * **الإطار مقاسُه من الشاشة لا من الملفّ.** كان من الملفّ، فصورةٌ 214×269 ظهرت
 * نصفَ صورةٍ 720×1000 في الفئة نفسها. وبلا صورة يعود الأبناء كما هم، فلا يتغيّر
 * شيءٌ في سؤال النصّ.
 */
export function PicLayout({
  pic,
  media,
  clip,
  children,
}: {
  pic: string | null
  /** بطاقة مقطع السؤال (`ClipPlayer`): تأخذ مكان الصورة. */
  media?: ReactNode
  /** سؤالٌ بمقطع: حدٌّ وزاويةٌ واحدة ومحاذاةٌ مع البطاقة (`.clip-q`). */
  clip?: boolean
  children: ReactNode
}) {
  if (!pic && !media) return <>{children}</>
  return (
    <div className={'pic-layout' + (clip ? ' clip-q' : '')}>
      {/* `key`: صورةٌ جديدة إطارٌ جديد. كانت الحالة تُصفَّر في `useEffect`، وصورةٌ
          محفوظة في المتصفّح تصل قبله فيمحو خبرَ وصولها وتبقى مخفيّة. */}
      {media ?? <PicFrame key={pic} src={pic!} />}
      <div className="pic-side">{children}</div>
      <style>{picLayoutCss}</style>
    </div>
  )
}

function PicFrame({ src }: { src: string }) {
  const [fit, setFit] = useState<PicFit | null>(null)
  return (
    <div className={'pic-frame ' + (fit ?? 'loading')}>
      {fit === 'whole' && <img className="pic-back" src={src} alt="" aria-hidden="true" />}
      <ZoomablePhoto className="pic-img" src={src} onLoad={(w, h) => setFit(picFit(src, w, h))} />
    </div>
  )
}
