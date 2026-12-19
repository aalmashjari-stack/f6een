import { describe, expect, it } from 'vitest'
import { type FilterSpec, applyFilter, plain } from './filter'

type R = { who: string; st: 'paid' | 'pending'; n: number }
const rows: R[] = [
  { who: 'أسماء', st: 'paid', n: 1 },
  { who: 'سارة', st: 'pending', n: 3 },
  { who: 'ساره 24', st: 'paid', n: 2 },
]
const spec: FilterSpec<R> = {
  views: [
    { id: 'paid', label: 'مدفوع', test: (r) => r.st === 'paid' },
    { id: 'pending', label: 'معلّق', test: (r) => r.st === 'pending' },
  ],
  text: (r) => [r.who],
  sorts: [
    { id: 'new', label: 'الأحدث' },
    { id: 'n', label: 'الأكثر', by: (a, b) => b.n - a.n },
  ],
}

describe('فلترة قوائم اللوحة', () => {
  it('«الكلّ» يعيد القائمة بترتيبها', () => {
    expect(applyFilter(rows, spec, { view: '', q: '', sort: 'new' }).shown).toEqual(rows)
  })
  it('الحالة وحدها تبقى', () => {
    const r = applyFilter(rows, spec, { view: 'paid', q: '', sort: 'new' })
    expect(r.shown.map((x) => x.n)).toEqual([1, 2])
    expect(r.counts.get('pending')).toBe(1)
  })
  it('الأعداد بعد البحث، والتاء والهاء والأرقام سواء', () => {
    const r = applyFilter(rows, spec, { view: '', q: 'سارة', sort: 'n' })
    expect(r.shown.map((x) => x.n)).toEqual([3, 2])
    expect(r.counts.get('paid')).toBe(1)
    expect(applyFilter(rows, spec, { view: '', q: '٢٤', sort: '' }).total).toBe(1)
  })
  it('الترتيب لا يمسّ القائمة الأصليّة', () => {
    applyFilter(rows, spec, { view: '', q: '', sort: 'n' })
    expect(rows.map((x) => x.n)).toEqual([1, 3, 2])
  })
  it('التشكيل والهمزة لا يُحسبان', () => expect(plain('إِسْلام')).toBe('اسلام'))
})
