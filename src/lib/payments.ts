import { registerPlugin } from '@capacitor/core'
import { isNativeApp } from './platform'
import { supabase } from './supabase'

/**
 * الدفع على الموقع عبر ماي فاتورة (SPEC §١٣ بند ٢، قرار علي ٢٦ نوفمبر ٢٠٢٦).
 *
 * هذا الملفّ ينادي ولا يقرّر — كما `games.ts`: السعرُ والتحقّقُ وإضافةُ
 * الرصيد كلُّها في القاعدة (`20261126120000_web_payments.sql`)، والقاعدةُ
 * نفسها تسأل ماي فاتورة. فلا مفتاح هنا، ولا ثقة بما في عنوان الرجوع: معرّفُ
 * الشراء فيه يقول «اسأل عن هذا» لا «هذا مدفوع».
 */

/** اسم معامل الرجوع في العنوان — `pay_create` يكتبه بالاسم نفسه. */
export const PAY_PARAM = 'pay'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * السعر بعد كود الخصم بالدينار (ثلاث خانات) — **الحساب نفسه في القاعدة**
 * (`public.discounted`): بالفلس، مقرَّباً نصفاً إلى الأعلى. `pay_create` يحسبه
 * هناك ويرفض بـ`price_changed` إن اختلف عمّا عُرض.
 */
export function discountedPrice(price: string, percent: number): string {
  const fils = Math.round((Math.round(Number(price) * 1000) * (100 - percent)) / 100)
  return (fils / 1000).toFixed(3)
}

export type Pack = { games: number; price: string; was: string | null }

/**
 * الباقات كما في القاعدة الآن — السعر الذي يحاسب به `pay_create` نفسُه، فلا
 * يحتاج تغييرُه بناءً جديداً (طلب علي ٢٨ ديسمبر ٢٠٢٦). null إن تعذّر، فيُعرض
 * الاحتياطيّ المكتوب في `PACKS`.
 */
export async function fetchPacks(): Promise<Pack[] | null> {
  try {
    const { data, error } = await supabase
      .from('purchase_packs')
      .select('games, amount, was_amount')
      .order('games')
    if (error) return null
    return readPacks(data)
  } catch {
    return null
  }
}

/** صفوف القاعدة إلى ما يُعرض — وأيُّ صفٍّ معطوب يُسقط القراءة كلّها إلى الاحتياطيّ. */
export function readPacks(rows: unknown): Pack[] | null {
  if (!Array.isArray(rows) || rows.length === 0) return null
  const packs: Pack[] = []
  for (const r of rows as { games?: unknown; amount?: unknown; was_amount?: unknown }[]) {
    const games = Number(r?.games)
    const amount = Number(r?.amount)
    const was = Number(r?.was_amount ?? 0)
    if (!Number.isInteger(games) || games < 1 || !(amount > 0) || !Number.isFinite(was)) return null
    packs.push({ games, price: amount.toFixed(3), was: was > amount ? was.toFixed(3) : null })
  }
  return packs
}

/** نسبة الخصم كما تُعرض: مقطوعةً إلى الأدنى، بالفلس لا بالكسور العشريّة. */
export function percentOff(price: string, was: string | null): number {
  if (!was) return 0
  const p = Math.round(+price * 1000)
  const w = Math.round(+was * 1000)
  return w > p ? Math.floor(((w - p) * 100) / w) : 0
}

/** وسم الخصم فوق الباقات: «خصم» إن تساوت النسب، و«يصل إلى» إن اختلفت، ولا شيء بلا خصم. */
export function discountLabel(packs: Pack[]): string | null {
  const pct = packs.map((p) => percentOff(p.price, p.was))
  const max = Math.max(...pct)
  if (max <= 0) return null
  return pct.every((x) => x === max) ? `خصم ${max}٪` : `خصم يصل إلى ${max}٪`
}

/** خصمُ الحساب المحفوظ من كودٍ أُضيف (قرار علي ١٣ ديسمبر ٢٠٢٦) — null بلا خصم. */
export async function fetchDiscount(): Promise<{ code: string; percent: number } | null> {
  const { data, error } = await supabase.rpc('my_discount')
  if (error || !data) return null
  return data as { code: string; percent: number }
}

/** يبدأ الشراء ويُرجع رابط صفحة الدفع. `amount` هو ما رآه اللاعب — يُقارَن هناك بالسعر الحقّ. */
export async function createPayment(games: number, amount: string): Promise<string> {
  const { data, error } = await supabase.rpc('pay_create', {
    p_games: games,
    p_amount: Number(amount),
    /* التطبيق لا عنوان ويب له يُرجع إليه: صفحةٌ ثابتة على الموقع تقول «ارجع». */
    p_return_url: isNativeApp ? NATIVE_RETURN_URL : `${location.origin}/`,
  })
  if (error) throw new Error(error.message)
  if (typeof data !== 'string' || !data.startsWith('https://')) throw new Error('bad_payment_url')
  return data
}

/** رجوع التطبيق من ماي فاتورة — `public/paid.html`، وpay_create لا يقبل إلّا f6een.com. */
const NATIVE_RETURN_URL = 'https://f6een.com/paid'

/** صفحة الدفع الأصليّة — `PayPagePlugin.swift` في iOS و`PayPagePlugin.java` في أندرويد. */
const PayPage = registerPlugin<{
  open(o: { url: string; returnUrl: string }): Promise<{ result: 'returned' | 'closed' }>
}>('F6eenPayPage')

/**
 * يفتح صفحة الدفع. الموقع ينتقل إليها ويرجع بـ`?pay=`. والتطبيق (آيفون منذ
 * البناء 4، قرار علي ٦ ديسمبر ٢٠٢٦ بعلمه بخطر 3.1.1) يفتحها في صفحةٍ داخله
 * بملء الشاشة بلا شريط سفاري (طلبه: «كما في سين جيم وقولبها»)، تُغلق وحدها
 * حين ترجع ماي فاتورة إلى `NATIVE_RETURN_URL` أو بزرّ ✕ — ثمّ يُسوّى الشراء
 * بـ`reconcilePayments`، فلا حاجة لمعرّفه هنا.
 */
export async function openPayment(url: string): Promise<void> {
  if (!isNativeApp) {
    location.assign(url)
    return new Promise(() => {})
  }
  await PayPage.open({ url, returnUrl: NATIVE_RETURN_URL }).catch(() => {})
}

export type PayStatus = 'paid' | 'pending' | 'canceled'

/** بعد الرجوع من صفحة الدفع: تسأل القاعدةُ ماي فاتورة، وتضيف الرصيد إن دُفع. */
export async function verifyPayment(id: string): Promise<{ status: PayStatus; games: number }> {
  const { data, error } = await supabase.rpc('pay_verify', { p_purchase: id })
  if (error) throw new Error(error.message)
  return data as { status: PayStatus; games: number }
}

/**
 * تسويةُ شراءٍ معلّق — دفع ثمّ أغلق الصفحة قبل أن يرجع. تُنادى عند كلّ دخول
 * (الموقع والتطبيق)، ولا نداء خارجيّ إن لم يكن عنده معلّق. تُرجع عدد الألعاب
 * التي أُضيفت، وتبتلع الفشل: هي تتمّة لا شرط.
 */
export async function reconcilePayments(): Promise<number> {
  const { data, error } = await supabase.rpc('pay_reconcile')
  if (error) return 0
  return typeof data === 'number' ? data : 0
}

/**
 * يقرأ معرّف الشراء من عنوان الرجوع ويمحوه من العنوان فوراً — فتحديثُ
 * الصفحة لا يعيد التحقّق، والرابطُ المنسوخ لا يحمله.
 */
export function takeReturnedPayment(): string | null {
  const url = new URL(location.href)
  const id = url.searchParams.get(PAY_PARAM)
  if (id === null) return null
  url.searchParams.delete(PAY_PARAM)
  /* ماي فاتورة تُلحق paymentId؛ لا نحتاجه — القاعدة تسأل برقم الفاتورة المحفوظ. */
  url.searchParams.delete('paymentId')
  url.searchParams.delete('Id')
  history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  return UUID.test(id) ? id : null
}

/** رسائل القاعدة إلى نصٍّ يُعرض — نصّها الخام إنجليزيّ تقنيّ. */
export function paymentErrorText(message: string): string {
  if (message.includes('not_authenticated')) return 'سجّل دخولك أولاً'
  if (message.includes('price_changed')) return 'تغيّرت الأسعار — راجع السعر الجديد ثمّ اشترِ'
  if (message.includes('discount_in_use'))
    return 'خصمك محجوز لباقة ثانية فتحت دفعها — ادفعها، أو جرّب بعد 20 دقيقة'
  if (message.includes('too_many_payments')) return 'محاولات كثيرة — جرّب بعد دقائق'
  if (message.includes('payments_not_configured')) return 'الدفع غير متاح الآن'
  return 'تعذّر فتح صفحة الدفع، تحقّق من اتصالك'
}
