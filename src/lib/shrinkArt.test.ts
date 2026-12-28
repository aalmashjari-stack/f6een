import { describe, expect, it } from 'vitest'
import { fitArt } from './shrinkArt'

describe('fitArt', () => {
  it('يردّ رسمة الفئة 2:3 إلى مقاس المشحونة', () => {
    expect(fitArt(1024, 1536)).toEqual({ w: 768, h: 1152 })
  })
  it('يحفظ النسبة في العريضة والطويلة', () => {
    expect(fitArt(1536, 768)).toEqual({ w: 768, h: 384 })
    expect(fitArt(1000, 2304)).toEqual({ w: 500, h: 1152 })
  })
  it('لا يكبّر الصغيرة', () => {
    expect(fitArt(400, 600)).toEqual({ w: 400, h: 600 })
  })
})
