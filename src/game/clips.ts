/**
 * سؤالٌ بمقطع — صوتٌ أو فيديو (طلب علي ٢١ ديسمبر ٢٠٢٦، SPEC §٤).
 *
 * المقطع رابطٌ في دلو `clips` لا ملفٌّ في الحزمة: يُضاف من اللوحة فيصل بلا
 * تحديث المتجر. والنوع من لاحقة الملفّ — لا حقلَ ثانياً يختلف عنه.
 */

/** مفتاحٌ لا ملفّ له، تكتبه القاعدة في `image` مع كلّ مقطع: به تتخطّى التطبيقاتُ
    الأقدم السؤالَ بدل أن تعرضه بلا صوت (انظر الهجرة `question_clips`). */
export const CLIP_IMAGE_KEY = 'pic-clip'

export const isVideoClip = (url: string): boolean => /\.mp4$/i.test(url)

/** صورةُ الصفّ كما يراها هذا الإصدار: العلامةُ ليست صورة ما دام المقطعُ معها. */
export const rowImage = (r: { image: string | null; clip?: string | null }): string | null =>
  r.clip && r.image === CLIP_IMAGE_KEY ? null : r.image
