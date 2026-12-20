import { describe, expect, it } from 'vitest'
import { picFit } from './picFit'

describe('الصورة داخل الإطار الثابت', () => {
  it('الأشخاص يُقصّون ولو عرضت صورتهم', () => {
    expect(picFit('https://x.co/art/questions/big-wwe-goldberg.jpg', 1600, 900)).toBe('crop')
    expect(picFit('/assets/celeb-x-Ab12.jpg', 480, 480)).toBe('crop')
  })
  it('العلم والشعار والسلعة كاملة على أبيض، والخريطة والسيّارة كاملتان', () => {
    for (const k of [
      'pic-flag-kw',
      'pic-club-x',
      'product-x',
      'big-product-x',
      'big-kw-logo-arabi',
      'big-kw-zain',
    ])
      expect(picFit(`/assets/${k}.jpg`, 800, 800)).toBe('plain')
    for (const k of ['pic-loc-x', 'pic-car-x']) expect(picFit(`/assets/${k}.jpg`, 800, 800)).toBe('whole')
  })
  it('وما سواها يُقصّ ما لم يضع ثلثها', () => {
    expect(picFit('/a/pic-animal-x.jpg', 720, 1000)).toBe('crop')
    expect(picFit('/a/pic-animal-x.jpg', 1000, 1000)).toBe('crop')
    expect(picFit('/a/pic-animal-x.jpg', 1400, 1000)).toBe('whole')
    expect(picFit('/a/zaman-x.jpg', 440, 1000)).toBe('whole')
  })
})
