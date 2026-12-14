import sponsorMarkCss from './SponsorMark.css?inline'

/**
 * شعار الراعي في زاوية شاشة السؤال — أسفلها يساراً (طلب علي ١٤ ديسمبر ٢٠٢٦).
 * فئة «سياحة وسفر» برعاية adventuresholic، والشعار نفسه في نافذة «فئة جديدة»
 * (`public/sponsors/`). يظهر في سؤال المرحلة الأولى وحدها (طلب علي ١٤ ديسمبر) لا في الكشف ولا الديربي ولا الحق ما تلحق.
 */
const SPONSOR_LOGOS: Record<string, { src: string; name: string }> = {
  'سياحة وسفر': { src: '/sponsors/adventuresholic.png', name: 'adventuresholic' },
}

export function SponsorMark({ category }: { category: string | null | undefined }) {
  const sponsor = category ? SPONSOR_LOGOS[category] : undefined
  if (!sponsor) return null
  return (
    <>
      <div className="sponsor-mark">
        <span className="sponsor-mark-label">هذه الفئة برعاية:</span>
        <img src={sponsor.src} alt={sponsor.name} draggable={false} />
      </div>
      <style>{sponsorMarkCss}</style>
    </>
  )
}
