/**
 * تصغيرُ صورة الفئة قبل رفعها (علي ٢٧ ديسمبر ٢٠٢٦).
 *
 * كانت تُرفع كما هي: PNG بنحو ميغابايتين يحمّلها اللاعب عند اختيار الفئات،
 * وصور الفئات المشحونة WebP بمقاس 768×1152 ومتوسّطها 138 كيلوبايت. فالمرفوعة
 * تُردّ إلى المقاس والصيغة نفسيهما.
 */
const MAX_W = 768
const MAX_H = 1152
const QUALITY = 0.85

/** المقاس داخل الإطار بالنسبة نفسها — ولا تُكبَّر صورةٌ أصغر منه. */
export function fitArt(w: number, h: number): { w: number; h: number } {
  const k = Math.min(1, MAX_W / w, MAX_H / h)
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

const encode = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, QUALITY))

/**
 * يعيد الصورة مصغَّرة، أو الأصل إن لم يخفّ. وسفاري لا يكتب WebP من اللوحة:
 * يعيد PNG بصمت، فنأخذ نوع الناتج لا النوع المطلوب — والشفافيّة محفوظة فيهما.
 */
export async function shrinkArt(file: File): Promise<File> {
  const bmp = await createImageBitmap(file).catch(() => null)
  if (!bmp) throw new Error('ما قدرنا نقرأ الصورة')
  const { w, h } = fitArt(bmp.width, bmp.height)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bmp.close()
    return file
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const blob = await encode(canvas, 'image/webp')
  if (!blob || blob.size >= file.size) return file
  return new File([blob], file.name, { type: blob.type })
}
