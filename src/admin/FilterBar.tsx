import { ALL, type Filter } from './filter'

/**
 * شريطُ الفلترة فوق كلّ قائمة (طلب علي ١٨ ديسمبر ٢٠٢٦): حالاتٌ بأعدادها
 * تُضغط، وبحث، وترتيب. شكلٌ واحد في الألسنة كلّها فيُحفظ مرّةً واحدة.
 *
 * الحالةُ التي لا صفَّ فيها تغيب — إلّا المختارة، وإلّا اختفى الزرّ من تحت
 * الإصبع حين يُفرَّغ ما فيه (رسالةٌ تُنهى وهي معروضةٌ تحت «جديدة»).
 */
export function FilterBar<T>({ f }: { f: Filter<T> }) {
  const { spec, counts, view } = f
  const chips = spec.views.filter((v) => counts.get(v.id) || v.id === view || v.id === spec.initial)
  const chip = (id: string, label: string, n: number) => (
    <button
      key={id}
      type="button"
      className={'a-chip' + (view === id ? ' on' : '')}
      aria-pressed={view === id}
      onClick={() => f.setView(id)}
    >
      {label} <span className="num">{n}</span>
    </button>
  )
  return (
    <>
      <div className="a-filter">
        <div className="a-chips" role="group" aria-label="الحالة">
          {chip(ALL, 'الكل', f.total)}
          {chips.map((v) => chip(v.id, v.label, counts.get(v.id) ?? 0))}
        </div>
        {spec.text && (
          <input
            type="search"
            className="a-in"
            value={f.q}
            onChange={(e) => f.setQ(e.target.value)}
            placeholder={spec.placeholder}
            aria-label={spec.placeholder ?? 'بحث'}
          />
        )}
        {spec.sorts && (
          <select
            className="a-in"
            aria-label="الترتيب"
            value={f.sort}
            onChange={(e) => f.setSort(e.target.value)}
          >
            {spec.sorts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {f.shown.length === 0 && f.narrowed && (
        <p className="a-note">
          لا شيء يطابق.{' '}
          <button type="button" className="a-btn small" onClick={f.clear}>
            أظهر الكل
          </button>
        </p>
      )}
    </>
  )
}
