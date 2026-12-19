import { useMemo, useState } from 'react'

/** زرُّ حالة: «مدفوع»، «معلّق»… والعدد بجانبه يُحسب من `test`. */
export interface View<T> {
  id: string
  label: string
  test: (row: T) => boolean
}

/** ترتيبٌ يُختار من القائمة؛ وأوّلُها «كما جاءت من القاعدة» بلا `by`. */
export interface Sort<T> {
  id: string
  label: string
  by?: (a: T, b: T) => number
}

export interface FilterSpec<T> {
  views: View<T>[]
  /** ما يُبحث فيه. وغيابُه يُسقط خانة البحث. */
  text?: (row: T) => (string | null | undefined)[]
  placeholder?: string
  sorts?: Sort<T>[]
  /** الحالة عند الفتح — '' هي «الكلّ». */
  initial?: string
}

export const ALL = ''

/**
 * نصٌّ للمقارنة وحدها: بلا تشكيل، والهمزات والتاء والألف المقصورة موحّدة،
 * والأرقام الهنديّة لاتينيّة — فـ«اسئله» تجد «أسئلة»، و«٢٤» تجد 24.
 */
export function plain(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .trim()
}

/** البحث أوّلاً ثمّ الحالة: أعدادُ الأزرار تصف ما بقي بعد البحث. */
export function applyFilter<T>(rows: T[], spec: FilterSpec<T>, s: { view: string; q: string; sort: string }) {
  const needle = plain(s.q)
  const found = needle
    ? rows.filter((r) => (spec.text?.(r) ?? []).some((v) => v && plain(v).includes(needle)))
    : rows
  const counts = new Map(spec.views.map((v) => [v.id, found.filter(v.test).length]))
  const view = spec.views.find((v) => v.id === s.view)
  const kept = view ? found.filter(view.test) : found
  const by = spec.sorts?.find((x) => x.id === s.sort)?.by
  return { shown: by ? [...kept].sort(by) : kept, counts, total: found.length }
}

/** حالةُ شريط الفلترة لقائمةٍ واحدة — الشريط نفسه في `FilterBar`. */
export function useFilter<T>(rows: T[] | null | undefined, spec: FilterSpec<T>) {
  const initial = spec.initial ?? ALL
  const [view, setView] = useState(initial)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState(spec.sorts?.[0]?.id ?? '')
  const result = useMemo(
    () => applyFilter(rows ?? [], spec, { view, q, sort }),
    /* الوصفُ يُبنى في كلّ عرضٍ وقواعدُه ثابتة؛ ما يتغيّر هو الصفوف والاختيار. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, view, q, sort],
  )
  return {
    ...result,
    spec,
    view,
    setView,
    q,
    setQ,
    sort,
    setSort,
    /** هل الظاهر غيرُ القائمة كاملةً بترتيبها؟ */
    narrowed: view !== ALL || q.trim() !== '',
    clear: () => {
      setView(ALL)
      setQ('')
    },
  }
}

export type Filter<T> = ReturnType<typeof useFilter<T>>
