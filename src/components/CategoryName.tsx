import { useLayoutEffect, useRef } from 'react'

/** أصغرُ مقاسٍ يُقرأ على البطاقة؛ ما احتاج أقلّ منه يلتفّ على سطرين. */
const MIN_PX = 11

/**
 * اسمُ الفئة على بطاقتها في الإعداد — يصغر حتى يظهر كاملاً (طلب علي ٢٦
 * ديسمبر ٢٠٢٦: «مشاهير وهم صـ…» و«مسلسلات كويتيـ…» كانا يُبتران).
 *
 * القصير يبقى على مقاس CSS، ولا يصغر إلّا ما فاض. والقياس لا العدد: عرض
 * الحروف يختلف، والفئات تُضاف من اللوحة بأيّ اسم.
 */
export function CategoryName({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    const box = el?.parentElement
    if (!el || !box) return

    let width = -1
    const fit = () => {
      width = box.clientWidth
      el.style.fontSize = ''
      el.classList.remove('wrap')
      const room = el.clientWidth
      const need = el.scrollWidth
      if (need <= room) return
      const start = parseFloat(getComputedStyle(el).fontSize)
      /* نصفُ بكسلٍ احتياطاً: المتصفّح يقرّب العرضين إلى أعدادٍ صحيحة. */
      const size = Math.floor(((start * room) / need - 0.25) * 2) / 2
      el.style.fontSize = `${Math.max(MIN_PX, size)}px`
      if (size < MIN_PX) el.classList.add('wrap')
    }

    fit()
    /* الارتفاع يتبدّل بمقاس الخطّ نفسه، فلا يُعاد القياس إلّا إن تبدّل العرض. */
    const ro = new ResizeObserver(() => {
      if (box.clientWidth !== width) fit()
    })
    ro.observe(box)
    /* والخطّ قد يصل بعد أوّل رسم بحروفٍ أعرض من البديل. */
    let live = true
    void document.fonts?.ready.then(() => {
      if (live) fit()
    })
    return () => {
      live = false
      ro.disconnect()
    }
  }, [name])

  return (
    <span className="cc-name" ref={ref}>
      {name}
    </span>
  )
}
