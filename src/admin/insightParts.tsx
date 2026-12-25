/** لبنات لسان الإحصائيات: القسم والمربّع والأشرطة — يستعملها اللسان وقسم «اللاعبون والشراء». */

export const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—')
export const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : String(n))

export function Section({
  title,
  note,
  children,
}: {
  title: string
  note?: string
  children: React.ReactNode
}) {
  return (
    <section className="a-card ins-sec">
      <h3 className="ins-h3">{title}</h3>
      {note && <p className="ins-sub">{note}</p>}
      {children}
    </section>
  )
}

export function Stat({ n, label, sub }: { n: number | null | undefined; label: string; sub?: string }) {
  return (
    <div className="a-tile">
      <b className="num">{num(n)}</b>
      <span>{label}</span>
      {sub && <small className="ins-tile-sub">{sub}</small>}
    </div>
  )
}

/**
 * أشرطةٌ أفقيّة مرتّبة — الاسم ثمّ الشريط ثمّ رقمه. الشريط يبدأ من جهة الاسم
 * (اليمين في RTL)، ويُقاس على أكبر قيمةٍ في القائمة.
 */
export function Bars({
  rows,
  keepOrder = false,
  scale,
}: {
  rows: { label: string; hint?: string; value: number; title: string; display?: string }[]
  keepOrder?: boolean
  /** سقفُ الشريط الكامل — 100 للنِّسب، وإلّا أكبرُ قيمة: نسبةُ 46% لا تبدو ممتلئة لأنّ الأعلى 60%. */
  scale?: number
}) {
  const list = keepOrder ? rows : [...rows].sort((a, b) => b.value - a.value)
  const max = scale ?? Math.max(1, ...list.map((r) => r.value))
  return (
    <div className="ins-bars">
      {list.map((r) => (
        <div key={r.label} className="ins-bar" title={r.title}>
          <span className="ins-label">
            {r.label}
            {r.hint && <small> · {r.hint}</small>}
          </span>
          <span className="ins-track">
            <span className="ins-fill" style={{ width: `${(Math.max(0, r.value) / max) * 100}%` }} />
          </span>
          <span className="ins-val num">{r.display ?? r.value}</span>
        </div>
      ))}
    </div>
  )
}
