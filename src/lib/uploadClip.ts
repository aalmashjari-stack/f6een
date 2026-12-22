import { supabase } from './supabase'

/** رفع مقاطع الأسئلة إلى دلو `clips`. الحراسة في القاعدة: الرفع للمدير وحده. */

const MAX_BYTES = 20 * 1024 * 1024
export const MAX_CLIP_SECONDS = 60

/* النوع من اللاحقة لا من `file.type`: المتصفّحات تسمّي m4a بثلاثة أسماء. */
const TYPES: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4' }

/** مدّة الملفّ بالثواني، وخطأٌ إن كان المتصفّح لا يشغّله — فلا يُرفع ما لا يُسمع. */
function clipSeconds(file: File, video: boolean): Promise<number> {
  return new Promise((resolve, reject) => {
    const el = document.createElement(video ? 'video' : 'audio')
    const url = URL.createObjectURL(file)
    const done = (fn: () => void) => {
      URL.revokeObjectURL(url)
      fn()
    }
    el.preload = 'metadata'
    el.onloadedmetadata = () => done(() => resolve(el.duration))
    el.onerror = () => done(() => reject(new Error('الملفّ لا يشتغل في المتصفّح')))
    el.src = url
  })
}

export async function uploadClip(file: File, videoOnly = false): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const contentType = TYPES[ext]
  if (videoOnly && ext !== 'mp4') throw new Error('فيديو الإجابة ملفّ MP4')
  if (!contentType) throw new Error('المقطع MP3 أو M4A أو MP4')
  if (file.size > MAX_BYTES) throw new Error('حجم المقطع فوق عشرين ميغابايت')
  if ((await clipSeconds(file, ext === 'mp4')) > MAX_CLIP_SECONDS + 0.5)
    throw new Error(`المقطع أطول من ${MAX_CLIP_SECONDS} ثانية`)

  /* اسمٌ فريد بلا اسم الملفّ الأصليّ: ذاك يحمل اسم الأغنية، والرابط يُرى. */
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await supabase.storage
    .from('clips')
    .upload(path, new Blob([file], { type: contentType }), { contentType, cacheControl: '31536000' })
  if (error) throw new Error(error.message)
  return supabase.storage.from('clips').getPublicUrl(path).data.publicUrl
}
