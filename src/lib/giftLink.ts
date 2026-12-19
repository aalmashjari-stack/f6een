import jimmis from '../../assets/partners/jimmis.png'

/**
 * رابط كوبون المشروع: `f6een.com/gift#JIMMIS-4K7` — رمزُ QR على كلّ كوبون.
 *
 * الكود بعد ‎#‎ فلا يصل الخادم ولا سجلّاته. وما تعرضه الصفحة عن المشروع (شعاره
 * وهديّته) من هذه القائمة لا من الرابط: من كتب رابطاً بيده لا يصنع به عرضاً باسمنا.
 */
export interface GiftPartner {
  name: string
  logo: string
  /** ما يمنحه الكود كما يُكتب على الكوبون — يطابق نوع الدفعة في اللوحة. */
  gift: string
}

/** المفتاح «بداية الكود» كما كُتبت في اللوحة. */
const PARTNERS = new Map<string, GiftPartner>([
  ['JIMMIS', { name: "JIMMI'S", logo: jimmis, gift: 'لعبة مجانية' }],
])

/** يقرأ الكود من `location.hash`. وما ليس بشكل كود دفعةٍ يُردّ null فلا يُعرض. */
export function readGiftLink(hash: string): { code: string; partner: GiftPartner | null } | null {
  let raw = hash.replace(/^#/, '')
  try {
    raw = decodeURIComponent(raw)
  } catch {
    return null
  }
  const code = raw.trim().toUpperCase()
  const m = /^([A-Z0-9]{2,12})-[A-Z2-9]{3,4}$/.exec(code)
  if (!m) return null
  return { code, partner: PARTNERS.get(m[1]) ?? null }
}
