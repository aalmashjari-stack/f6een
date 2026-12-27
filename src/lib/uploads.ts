import { shrinkArt } from './shrinkArt'
import { supabase } from './supabase'

/**
 * رفع الصور إلى دلو `art` — صور الفئات وصور أسئلة المشاهير.
 *
 * الكتابة محروسة في القاعدة لا هنا: سياسات `storage.objects` تشترط
 * `is_admin()`، فمن نادى هذه الدالّة بلا صلاحية رُدّ من الخادم.
 *
 * والقراءة عامّة: الرابط يُعرض بوسم `img` على شاشة المجلس، ورمزٌ موقّت
 * ينتهي في منتصف جلسة يترك صورة مكسورة.
 */

/** حدٌّ فوق حاجة الشاشة بكثير — البطاقة أعرضها ٣٤٠ بكسلاً، والسؤال ٧٢٠. */
const MAX_BYTES = 4 * 1024 * 1024

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/**
 * يرفع ويُرجع الرابط العامّ.
 *
 * الاسم يحمل ختماً زمنياً: الاستبدال باسمٍ ثابت يُبقي الصورة القديمة في
 * ذاكرة المتصفّحات والوسطاء، فيرى اللاعب القديمة أياماً بعد التبديل.
 *
 * وصور `categories/` تُصغَّر قبل الرفع، فالحدُّ يُقاس على الناتج لا على الأصل.
 */
export async function uploadArt(original: File, folder: ArtFolder): Promise<string> {
  if (!EXT[original.type]) throw new Error('الصورة JPG أو PNG أو WebP')
  const file = folder === 'categories' ? await shrinkArt(original) : original
  const ext = EXT[file.type]
  if (file.size > MAX_BYTES) throw new Error('حجم الصورة فوق أربعة ميغابايت')

  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await supabase.storage.from('art').upload(path, file, {
    contentType: file.type,
    cacheControl: '31536000',
  })
  if (error) throw new Error(error.message)

  return supabase.storage.from('art').getPublicUrl(path).data.publicUrl
}

/**
 * يرفع ملفّ دفعةٍ إلى `questions/` **باسمه نفسه** — فالرابط معروفٌ قبل الرفع،
 * وتُكتب الدفعة به بلا نسخ روابط. وبهذا تصل الصور الجديدة بلا تحديث المتجر
 * (علي ١٧ ديسمبر ٢٠٢٦). الاسم لا يُستبدل: صورةٌ معدَّلة تُرفع باسمٍ جديد،
 * فالقديمة محفوظةٌ سنةً عند المتصفّحات. يردّ `exists` لما رُفع قبلاً.
 */
export async function uploadNamedArt(file: File): Promise<'uploaded' | 'exists'> {
  if (!/^[a-z0-9-]+\.(jpg|png|webp)$/.test(file.name))
    throw new Error('اسم الملفّ أحرفٌ إنجليزيّة صغيرة وأرقام و«-» وحدها')
  if (!EXT[file.type]) throw new Error('الصورة JPG أو PNG أو WebP')
  if (file.size > MAX_BYTES) throw new Error('حجم الصورة فوق أربعة ميغابايت')

  const { error } = await supabase.storage.from('art').upload(`questions/${file.name}`, file, {
    contentType: file.type,
    cacheControl: '31536000',
  })
  if (!error) return 'uploaded'
  if (/already exists|duplicate/i.test(error.message)) return 'exists'
  throw new Error(error.message)
}

export type ArtFolder = 'categories' | 'questions' | 'partners'

export interface ArtFile {
  /** المسار داخل الدلو — `questions/1789…-abc.jpg`. */
  path: string
  url: string
  bytes: number
  createdAt: string
}

/**
 * ما في مجلّدٍ من الدلو، الأحدث أوّلاً.
 *
 * **لماذا تُعرض المرفوعات أصلاً:** الصورة تُرفع من نموذج السؤال، لكنّ
 * إزالتها منه تمسح الحقل وتترك الملفّ في التخزين، وحذفُ السؤال كذلك.
 * فتتراكم ملفّاتٌ لا يشير إليها شيء، وحذفُها لا يمرّ إلّا من هنا: القاعدة
 * ترفض المسح المباشر من `storage.objects` (`protect_delete`) — وقع فعلاً
 * ١٩ سبتمبر ٢٠٢٦ — ولا طريق غير Storage API بجلسة مدير.
 */
export async function listArt(folder: ArtFolder): Promise<ArtFile[]> {
  /* صفحةً صفحة: `list` تقف عند الحدّ بصمت، فما بعد الألف في `questions/`
     كان لا يُرى ولا يُنظَّف والعنوان يعدّ ألفاً (مراجعة ٢٥ سبتمبر ٢٠٢٦). */
  const PAGE = 1000
  const all: NonNullable<Awaited<ReturnType<ReturnType<typeof supabase.storage.from>['list']>>['data']> = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage.from('art').list(folder, {
      limit: PAGE,
      offset,
      sortBy: { column: 'created_at', order: 'desc' },
    })
    if (error) throw new Error(error.message)
    all.push(...(data ?? []))
    if (!data || data.length < PAGE) break
  }
  return all
    .filter((f) => f.id)
    .map((f) => {
      const path = `${folder}/${f.name}`
      return {
        path,
        url: supabase.storage.from('art').getPublicUrl(path).data.publicUrl,
        bytes: Number((f.metadata as { size?: number } | null)?.size ?? 0),
        createdAt: f.created_at ?? '',
      }
    })
}

/** يمسح ملفّاً واحداً؛ الحراسة في سياسة `art: admin deletes`. */
export async function deleteArt(path: string): Promise<void> {
  const { data, error } = await supabase.storage.from('art').remove([path])
  if (error) throw new Error(error.message)
  /* الحذف بلا صلاحية لا يُخطئ — يعيد قائمةً فارغة. فالقياس بالعدد لا
     بغياب الخطأ (الفخّ نفسه في `profiles`، انظر ذاكرة Supabase). */
  if (!data || data.length === 0) throw new Error('لم يُحذف — لا صلاحية أو الملفّ غير موجود')
}
