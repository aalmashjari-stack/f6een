import type { ReactNode } from 'react'
import type { Question } from '../game/types'
import { isImageUrl } from '../game/celebs'
import { shippedImage } from '../game/shippedImage'

/**
 * وجهُ الإجابة إلى جانبها — لفافةٌ واحدة تستعملها شاشاتُ الكشف الثلاث.
 *
 * `answerImage` عكسُ `image`: السؤال يبقى نصّاً، والصورةُ لا تظهر إلّا لحظةَ
 * الكشف. فالمواضع التي تعرض إجابةً هي مواضعُ هذا الوجه — كشفُ الجولة
 * الجماعية، وكشفُ الديربي، و«الحق ما تلحق».
 *
 * **ولفافةٌ لا ثلاثُ نسخ**: شرطُ الالتفاف مكتوبٌ هنا وحده، فمن أضاف شاشةَ
 * كشفٍ رابعة يلفّ إجابتها بها ولا ينسخ شرطاً — وهذا أكثرُ ما يُعطب في هذا
 * المشروع: قائمةٌ أو شكلٌ في موضعين يُحدَّث في واحد.
 *
 * وبلا صورة لا يبقى أثر: تُعاد الإجابةُ كما هي، فلا صفٌّ زائد يزيح تنسيقاً
 * قائماً.
 *
 * **ومفتاحٌ لا يعرفه هذا الإصدار يُعامَل كغياب الصورة، لا كصورةٍ مؤقّتة.**
 * الوجوه تُشحن مع التطبيق والمفاتيح تأتي من القاعدة، فنسخةٌ قديمة في جيب
 * لاعبٍ تصلها مفاتيحُ دفعةٍ لم تُشحن فيها بعد (٥٠٠ وجهٍ في ١٤ سبتمبر ٢٠٢٦).
 * دائرةٌ رماديّة بجانب الإجابة تُقرأ عطباً؛ وغيابُها لا يُلاحَظ.
 */
export function AnswerFace({ q, children }: { q: Question; children: ReactNode }) {
  const src = answerFaceSrc(q)
  if (!src) return <>{children}</>
  return (
    <div className="rv-answer-row">
      <img
        className="rv-face"
        src={src}
        alt=""
        onError={(e) => {
          e.currentTarget.style.display = 'none'
        }}
      />
      {children}
    </div>
  )
}

/** مصدر وجه الإجابة أو null — لكشف الجولة الجماعية الذي يضع الوجه بجانب
    البطاقة كلّها لا بجانب الاسم وحده. */
export function answerFaceSrc(q: Question): string | null {
  const key = q.answerImage
  return key ? (isImageUrl(key) ? key : shippedImage(key)) : null
}

/** صورةُ إجابةٍ **كبيرة** كاملةٌ بلا قصّ بدل الوجه الدائريّ (طلب علي ١٨ ديسمبر
    ٢٠٢٦: «الصورة تكون بالجواب كبيرة»). يقولها اسمُ الملفّ — يبدأ بـ`big-` — لا
    قائمةُ فئات: الوجوه القديمة مقصوصةٌ صغيرة تتبكسل لو كُبّرت، ودفعةٌ قادمة
    تختار الشكل باسم صورها. */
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
