import { describe, expect, it } from 'vitest'
import type { Question } from '../game/types'
import { isBigAnswerPic, revealedQuestion } from './AnswerFace'

describe('صورة الإجابة الكبيرة', () => {
  const art = 'https://x.supabase.co/storage/v1/object/public/art/questions/'
  it('يقولها اسم الملفّ وحده', () => {
    expect(isBigAnswerPic(art + 'big-wwe-kane.jpg')).toBe(true)
    expect(isBigAnswerPic(art + 'pic-face-kane.jpg')).toBe(false)
    expect(isBigAnswerPic('https://x.co/big-folder/kane.jpg')).toBe(false)
  })
})

describe('سؤال الصورة بعد الكشف', () => {
  const art = 'https://x.supabase.co/storage/v1/object/public/art/questions/'
  const base: Question = {
    id: 'X1',
    category: 'منتجات',
    level: 'سهل',
    topic: '',
    question: 'ما هذا المنتج؟',
    answer: 'نوتيلا',
    image: art + 'product-nutella.jpg',
  }
  it('الكاملة تحلّ محلَّ المظلّلة ولا تتكرّر وجهاً', () => {
    const r = revealedQuestion({ ...base, answerImage: art + 'big-product-nutella.jpg' })
    expect(r.image).toBe(art + 'big-product-nutella.jpg')
    expect(r.answerImage).toBeUndefined()
  })
  it('وما سواها يعود كما هو', () => {
    const face = { ...base, answerImage: art + 'pic-face-kane.jpg' }
    const text = { ...base, image: undefined, answerImage: art + 'big-wwe-kane.jpg' }
    expect(revealedQuestion(base)).toBe(base)
    expect(revealedQuestion(face)).toBe(face)
    expect(revealedQuestion(text)).toBe(text)
  })
})
