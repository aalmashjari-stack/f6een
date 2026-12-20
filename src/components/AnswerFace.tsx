import type { Question } from '../game/types'
import { celebSrc, isImageUrl } from '../game/celebs'
import { shippedImage } from '../game/shippedImage'

/** صورةُ الإجابة أو null. `answerImage` عكسُ `image`: السؤال نصٌّ والصورةُ لا تظهر
    إلّا لحظةَ الكشف. ومفتاحٌ لا يعرفه هذا الإصدار كغياب الصورة لا كصورةٍ مؤقّتة:
    الصور تُشحن مع التطبيق والمفاتيح من القاعدة، فتصل نسخةً أقدم منها. */
export function answerFaceSrc(q: Question): string | null {
  const key = q.answerImage
  return key ? (isImageUrl(key) ? key : shippedImage(key)) : null
}

/** صورةُ إجابةٍ كاملة (اسمُ ملفّها يبدأ بـ`big-`): وحدها تحلّ محلَّ صورة السؤال
    بعد الكشف — انظر `revealedQuestion`. */
export function isBigAnswerPic(src: string): boolean {
  return /(^|\/)big-[^/]*$/.test(src)
}

/** سؤالُ صورةٍ له صورةُ إجابةٍ كبيرة: بعد الكشف تحلّ الكاملةُ محلَّ المظلّلة (طلب
    علي ٢٠ ديسمبر ٢٠٢٦: «في الجواب حط الصورة كاملة من غير التظليل»). وتُرفع
    `answerImage` معها وإلّا ظهرت الصورةُ نفسها ثانيةً وجهاً بجانب الاسم. وما
    سوى ذلك يعود كما هو. */
export function revealedQuestion(q: Question): Question {
  const full = q.image ? answerFaceSrc(q) : null
  return full && isBigAnswerPic(full) ? { ...q, image: full, answerImage: undefined } : q
}

/** الصورة التي ترافق الإجابة: صورةُ السؤال إن كان مصوَّراً، وإلّا صورةُ الإجابة. */
export function revealPic(q: Question): string | null {
  const r = revealedQuestion(q)
  return r.image ? celebSrc(r.image) : answerFaceSrc(r)
}
