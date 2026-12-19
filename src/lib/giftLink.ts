/**
 * رابط كوبون الشركة المتعاونة: `f6een.com/gift#JIMMIS-4K7.A1B2` — رمزُ QR على كلّ كوبون.
 *
 * الكود بعد ‎#‎ فلا يصل الخادم ولا سجلّاته، ووسمُ الدفعة بعد النقطة: به تعرف الصفحة
 * الهديّة والتاريخ بلا سؤال القاعدة عن الكود نفسه (`gift_page`). وبلا وسم تظهر
 * الشركة والكود وحدهما.
 */
export interface GiftLink {
  code: string
  prefix: string
  tag: string | null
}

/** يقرأ `location.hash`. وما ليس بشكل كود دفعةٍ يُردّ null فلا يُعرض. */
export function readGiftLink(hash: string): GiftLink | null {
  let raw = hash.replace(/^#/, '')
  try {
    raw = decodeURIComponent(raw)
  } catch {
    return null
  }
  const m = /^(([A-Z0-9]{2,12})-[A-Z2-9]{3,4})(?:\.([0-9A-F]{4}))?$/.exec(raw.trim().toUpperCase())
  return m && { code: m[1], prefix: m[2], tag: m[3] ?? null }
}

/** الرابط المطبوع في QR — وقارئُه `readGiftLink`، ويقارنهما الاختبار. */
export const giftUrl = (code: string, tag: string | null) =>
  `https://f6een.com/gift#${code}${tag ? `.${tag}` : ''}`

/** الهديّة كما تُكتب للزبون: «لعبة مجانية»، «خصم 20%». */
export function giftLabel(g: { games: number | null; percent: number | null }): string {
  if (g.percent !== null) return `خصم ${g.percent}%`
  const n = g.games ?? 1
  if (n === 1) return 'لعبة مجانية'
  if (n === 2) return 'لعبتان مجانيتان'
  return n <= 10 ? `${n} ألعاب مجانية` : `${n} لعبة مجانية`
}

/** يوم الانتهاء بتوقيت الكويت أينما كان الجهاز: 2027/02/28. */
export function giftDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait' })
    .format(new Date(iso))
    .replace(/-/g, '/')
}
