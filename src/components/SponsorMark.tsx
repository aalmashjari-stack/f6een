import sponsorMarkCss from './SponsorMark.css?inline'

/**
 * شعار الراعي في زاوية شاشة السؤال — أسفلها يساراً (طلب علي ١٤ ديسمبر ٢٠٢٦).
 * فئة «سياحة وسفر» برعاية adventuresholic، والشعار نفسه في نافذة «فئة جديدة»
 * (`public/sponsors/`). يظهر في شاشات السؤال وحدها لا في الكشف.
 */
const SPONSOR_LOGOS: Record<string, { src: string; name: string }> = {
  'سياحة وسفر': { src: '/sponsors/adventuresholic.png', name: 'adventuresholic' },
}

export function SponsorMark({ category }: { category: string | null | undefined }) {
  const sponsor = category ? SPONSOR_LOGOS[category] : undefined
  if (!sponsor) return null
  return (
    <>
      <img className="sponsor-mark" src={sponsor.src} alt={sponsor.name} draggable={false} />
      <style>{sponsorMarkCss}</style>
    </>
  )
}
