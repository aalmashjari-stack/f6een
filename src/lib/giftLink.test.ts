import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { couponPdf, qrRuns } from './couponPdf'
import { giftDay, giftLabel, giftUrl, readGiftLink } from './giftLink'

describe('رابط الكوبون', () => {
  it('ما يُطبع في QR تقرؤه الصفحة', () => {
    const hash = new URL(giftUrl('JIMMIS-4K7', 'A1B2')).hash
    expect(readGiftLink(hash)).toEqual({ code: 'JIMMIS-4K7', prefix: 'JIMMIS', tag: 'A1B2' })
  })
  it('بلا وسم، وبحروف صغيرة وأربع خانات', () => {
    expect(readGiftLink('#jimmis-22fw')).toEqual({ code: 'JIMMIS-22FW', prefix: 'JIMMIS', tag: null })
  })
  it('الهديّة بالفصحى ومطابقة العدد', () => {
    const games = (games: number) => giftLabel({ games, percent: null })
    expect([1, 2, 3, 11].map(games)).toEqual([
      'لعبة مجانية',
      'لعبتان مجانيتان',
      '3 ألعاب مجانية',
      '11 لعبة مجانية',
    ])
    expect(giftLabel({ games: null, percent: 20 })).toBe('خصم 20%')
  })
  it('نهاية اليوم بالكويت لا تنقلب إلى الغد', () => {
    expect(giftDay('2027-02-28T20:59:59Z')).toBe('2027/02/28')
  })
  it('ما ليس كوداً لا يُعرض', () => {
    for (const h of [
      '',
      '#',
      '#hello',
      '#<b>x</b>-4K7',
      '#JIMMIS-4K7 اتصل بنا',
      '#JIMMIS-4K7.zz',
      '#%E0%A4%A',
    ]) {
      expect(readGiftLink(h)).toBeNull()
    }
  })
  it('خطوات الصفحة بأسماء الأزرار نفسها في «حسابي»', () => {
    const root = join(import.meta.dirname, '../..')
    const html = readFileSync(join(root, 'gift.html'), 'utf8')
    const menu = readFileSync(join(root, 'src/components/AccountMenu.tsx'), 'utf8')
    for (const label of ['كود هدية', 'إضافة', 'حسابي']) {
      expect(html).toContain(`«${label}»`)
      expect(menu).toContain(label)
    }
    expect(html).toContain('href="/terms"')
  })
})

describe('ملفّ المطبعة', () => {
  it('صفحةٌ لكلّ كود، والتصميم مرّة واحدة، وفهرس الكائنات يصيبها', () => {
    const urls = Array.from({ length: 50 }, (_, i) => giftUrl(`JIMMIS-${String(i + 220)}`, 'A1B2'))
    const pdf = couponPdf(
      { jpeg: new Uint8Array(1000), width: 10, height: 5 },
      { x: 84, y: 154, size: 326 },
      urls,
    )
    const s = Buffer.from(pdf).toString('latin1')
    expect(s.match(/\/Type\/Page\//g)).toHaveLength(50)
    expect(s.match(/\/DCTDecode/g)).toHaveLength(1)
    const at = [...s.matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]))
    expect(at).toHaveLength(103)
    at.forEach((o, i) => expect(s.slice(o, o + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)))
  })
  it('الرمز بهامشٍ أبيض من كلّ جهة', () => {
    const { n, runs } = qrRuns(giftUrl('JIMMIS-4K7', 'A1B2'))
    for (const [x, y, w] of runs) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(3)
      expect(Math.max(x + w, y + 1)).toBeLessThanOrEqual(n - 3)
    }
  })
})
