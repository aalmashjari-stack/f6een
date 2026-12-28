import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DISCOUNT, PACKS } from '../components/SitePanels'

/**
 * السعر في موضعين: المعروض (`PACKS`) والمحاسَب عليه (`purchase_packs` في
 * القاعدة). `pay_create` يرفض الشراء إن اختلفا — فاختلافُهما يعني متجراً لا
 * يبيع شيئاً. هذا الاختبار يمسكه قبل النشر: يقرأ آخر هجرةٍ تكتب الباقات.
 */
function dbPacks(): Map<number, string> {
  const dir = join(import.meta.dirname, '../../supabase/migrations')
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
  let last: string | null = null
  for (const f of files) {
    const sql = readFileSync(join(dir, f), 'utf8')
    const m = /insert into public\.purchase_packs[^;]*;/i.exec(sql)
    if (m) last = m[0]
  }
  if (!last) throw new Error('no purchase_packs insert found')
  return new Map([...last.matchAll(/\((\d+),\s*([\d.]+)\)/g)].map(([, g, a]) => [Number(g), a]))
}

describe('أسعار الشراء', () => {
  it('المعروض هو المحاسَب عليه', () => {
    const db = dbPacks()
    expect(db.size).toBe(PACKS.length)
    for (const p of PACKS) expect(db.get(p.games), `باقة ${p.games}`).toBe(p.price)
  })

  /* بلاغ علي ٢٩ نوفمبر ٢٠٢٦: «مايصير باقة عليها ٣٧٪ والأكبر عليها ٣٦٪».
     المشطوبُ سعرُ اللعبة الواحدة مضروباً في العدد؛ والخصم متساوٍ منذ ٢٨
     ديسمبر (75٪ على الكلّ)، والممنوع أن تصغر النسبة في الأكبر؛ والنسبة كما تُعرض (مقطوعةً) هي ما يُقارَن بالوسم. */
  it('المشطوب بسعر اللعبة الواحدة، والخصم لا يصغر مع الباقة', () => {
    const one = +PACKS[0].was
    for (const p of PACKS) expect(+p.was, `باقة ${p.games}`).toBeCloseTo(one * p.games, 3)
    const pct = PACKS.map((p) => Math.floor((1 - +p.price / +p.was) * 100))
    for (let i = 1; i < pct.length; i++)
      expect(pct[i], `باقة ${PACKS[i].games}`).toBeGreaterThanOrEqual(pct[i - 1])
    expect(Math.max(...pct)).toBe(DISCOUNT)
  })
})

describe('سعر كود الخصم', () => {
  it('يطابق public.discounted في القاعدة: بالفلس ونصفاً إلى الأعلى', async () => {
    const { discountedPrice } = await import('./payments')
    /* round(amount*1000*(100-p)/100)/1000 في Postgres — النصف يبتعد عن الصفر. */
    const sql = (amount: string, p: number) =>
      (Math.round((Math.round(+amount * 1000) * (100 - p)) / 100) / 1000).toFixed(3)
    for (const pack of PACKS)
      for (const p of [1, 5, 10, 15, 20, 25, 33, 50, 90])
        expect(discountedPrice(pack.price, p), `${pack.price} −${p}٪`).toBe(sql(pack.price, p))
    expect(discountedPrice('1.250', 20)).toBe('1.000')
    expect(discountedPrice('1.250', 15)).toBe('1.063')
    expect(discountedPrice('8.500', 20)).toBe('6.800')
  })
})
