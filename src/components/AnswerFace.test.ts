import { describe, expect, it } from 'vitest'
import { isBigAnswerPic } from './AnswerFace'

describe('صورة الإجابة الكبيرة', () => {
  const art = 'https://x.supabase.co/storage/v1/object/public/art/questions/'
  it('يقولها اسم الملفّ وحده', () => {
    expect(isBigAnswerPic(art + 'big-wwe-kane.jpg')).toBe(true)
    expect(isBigAnswerPic(art + 'pic-face-kane.jpg')).toBe(false)
    expect(isBigAnswerPic('https://x.co/big-folder/kane.jpg')).toBe(false)
  })
})
