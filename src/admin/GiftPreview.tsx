import { useEffect, useRef, useState } from 'react'
import pageHtml from '../../gift.html?raw'
import f6eenUrl from '../../assets/f6een-logo.png'
import { giftUrl } from '../lib/giftLink'
import { fillGiftPage } from '../lib/giftPage'
import { drawCoupon, type CouponFace } from './couponFace'

/* الصفحة نفسها بلا سكربتها: تملؤها المعاينة بـ`fillGiftPage`. */
const PAGE = pageHtml
  .replace(/<script[\s\S]*?<\/script>/g, '')
  .replace('./assets/f6een-logo.png', () => f6eenUrl)

/** ما يراه الزبون: صفحته على الجوال، والكوبون الذي بيده. */
export function GiftPreview({ face, code, tag }: { face: CouponFace; code: string; tag: string | null }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [err, setErr] = useState('')
  const { name, logo, gift, expires } = face

  function fill() {
    const doc = frame.current?.contentDocument
    if (doc?.getElementById('ok')) fillGiftPage(doc, { code, name: name || null, logo, gift, expires })
  }
  useEffect(fill, [code, name, logo, gift, expires])

  useEffect(() => {
    let live = true
    const draft = document.createElement('canvas')
    /* على لوحةٍ جانبيّة ثمّ تُنسخ: رسمتان متداخلتان أثناء الكتابة لا تختلطان. */
    drawCoupon(draft, { name, logo, gift, expires }, { scale: 1, bleed: false, qr: giftUrl(code, tag) }).then(
      () => {
        const c = canvas.current
        if (!live || !c) return
        c.width = draft.width
        c.height = draft.height
        c.getContext('2d')?.drawImage(draft, 0, 0)
        setErr('')
      },
      (e: unknown) => live && setErr(e instanceof Error ? e.message : 'تعذّر رسم الكوبون'),
    )
    return () => {
      live = false
    }
  }, [code, tag, name, logo, gift, expires])

  return (
    <div className="gift-prev">
      <iframe
        ref={frame}
        srcDoc={PAGE}
        sandbox="allow-same-origin"
        title="معاينة صفحة الزبون"
        tabIndex={-1}
        onLoad={fill}
      />
      <div>
        <canvas ref={canvas} role="img" aria-label="معاينة الكوبون المطبوع" />
        {err && <p className="a-err">{err}</p>}
      </div>
    </div>
  )
}
