import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))
const { IAP_PRODUCTS } = await import('./iap')
const { PACKS } = await import('../components/SitePanels')

/**
 * معرّفات سلع آبل في موضعين: التطبيق (`IAP_PRODUCTS`) يشتري بها، والقاعدة
 * (`iap_products`) تعرف بها كم لعبةً تضيف. اختلافُهما = لاعبٌ يدفع ولا يُضاف
 * له شيء (`iap_unknown_product`). يُقرأ آخر إدراجٍ في الهجرات.
 */
function dbProducts(): Map<string, number> {
  const dir = join(import.meta.dirname, '../../supabase/migrations')
  let last: string | null = null
  for (const f of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    const m = /insert into public\.iap_products[^;]*;/i.exec(readFileSync(join(dir, f), 'utf8'))
    if (m) last = m[0]
  }
  if (!last) throw new Error('no iap_products insert found')
  return new Map([...last.matchAll(/\('([^']+)',\s*(\d+)\)/g)].map(([, id, g]) => [id, Number(g)]))
}

describe('سلع آبل', () => {
  it('ما يشتريه التطبيق تعرفه القاعدة بعدد ألعابه نفسه', () => {
    const db = dbProducts()
    expect(db.size).toBe(Object.keys(IAP_PRODUCTS).length)
    for (const [g, id] of Object.entries(IAP_PRODUCTS)) expect(db.get(id), id).toBe(Number(g))
  })

  it('لكلّ باقةٍ معروضة سلعةٌ عند آبل', () => {
    for (const p of PACKS) expect(IAP_PRODUCTS[p.games], `باقة ${p.games}`).toBeDefined()
  })
})
