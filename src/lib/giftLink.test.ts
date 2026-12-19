import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readGiftLink } from './giftLink'

describe('رابط الكوبون', () => {
  it('يقرأ الكود ويعرف المشروع من بدايته', () => {
    const r = readGiftLink('#JIMMIS-4K7')
    expect(r?.code).toBe('JIMMIS-4K7')
    expect(r?.partner?.name).toBe("JIMMI'S")
  })
  it('حروف صغيرة وأربع خانات', () => {
    expect(readGiftLink('#jimmis-22fw')?.code).toBe('JIMMIS-22FW')
  })
  it('مشروعٌ بلا شعار: الكود يظهر وحده', () => {
    expect(readGiftLink('#KFC-9WX')).toEqual({ code: 'KFC-9WX', partner: null })
    expect(readGiftLink('#CONSTRUCTOR-9WX')?.partner).toBeNull()
  })
  it('ما ليس كوداً لا يُعرض', () => {
    for (const h of ['', '#', '#hello', '#<b>x</b>-4K7', '#JIMMIS-4K7 اتصل بنا', '#%E0%A4%A']) {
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
