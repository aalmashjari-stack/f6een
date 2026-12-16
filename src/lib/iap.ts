import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { supabase } from './supabase'

/**
 * مشتريات المتاجر القديمة — تسويةٌ لا بيع.
 *
 * لوح الشراء على ماي فاتورة في كلّ مكان: الآيفون منذ البناء 4 (قرار علي ٦
 * ديسمبر ٢٠٢٦) وأندرويد منذ 1.3 (١٦ ديسمبر ٢٠٢٦، وكان بشراء Google Play في 1.0).
 * ويبقى هنا ما اشتُري بآبل أو Google ولم يُضف بعد: الإضافة الأصليّة (StorePlugin
 * في المنصّتين) تسلّم المعاملة الموقَّعة، والقاعدة (`iap_redeem` و`play_redeem`)
 * تتحقّق منها وتضيف الرصيد، ولا تُنهى عند المتجر إلّا بعد ذلك.
 */
const platform = Capacitor.getPlatform()
export const iapAvailable = platform === 'ios' || platform === 'android'

/** معرّف السلعة في App Store Connect وPlay Console (المعرّف نفسه) لكلّ باقة — ونسختها في القاعدة (`iap_products`)
 *  يقارنها `iap.test.ts`. */
export const IAP_PRODUCTS: Record<number, string> = {
  1: 'com.f6een.app.games1',
  2: 'com.f6een.app.games2',
  5: 'com.f6een.app.games5',
  10: 'com.f6een.app.games10',
}

/** معاملةٌ من المتجر: `jws` من آبل، أو `data`+`sig` من Google (`transactionId` = purchaseToken). */
type Tx = { jws?: string; data?: string; sig?: string; transactionId: string; productId?: string }

interface StorePlugin {
  unfinished(): Promise<{ transactions: Tx[] }>
  finish(o: { transactionId: string }): Promise<void>
  addListener(event: 'transaction', cb: (t: Tx) => void): Promise<PluginListenerHandle>
}

const store = registerPlugin<StorePlugin>('F6eenStore')

type Redeemed = { status: 'credited' | 'already'; games: number }

async function redeem(t: Tx): Promise<Redeemed> {
  const { data, error } = t.jws
    ? await supabase.rpc('iap_redeem', { p_jws: t.jws })
    : await supabase.rpc('play_redeem', { p_data: t.data, p_sig: t.sig })
  if (error) throw new Error(error.message)
  /* أُضيفت (الآن أو من قبل) — فتُنهى عند المتجر، وإلّا عادت مع كلّ فتح (وGoogle
     تردّ المبلغ إن لم يُستهلَك الشراء خلال ثلاثة أيّام). */
  await store.finish({ transactionId: t.transactionId })
  return data as Redeemed
}

/**
 * معاملاتٌ دُفعت ولم تُضف — انقطعت الشبكة بين الدفع والقاعدة، أو اكتمل
 * «اطلب الإذن» لاحقاً. تُنادى عند كلّ دخول، وتُرجع عدد الألعاب المضافة الآن،
 * وتبتلع الفشل: ما لم يُضف يبقى غير منتهٍ ويُعاد في المرّة القادمة.
 */
export async function redeemUnfinished(): Promise<number> {
  if (!iapAvailable) return 0
  let added = 0
  try {
    const { transactions } = await store.unfinished()
    for (const t of transactions) {
      try {
        const r = await redeem(t)
        if (r.status === 'credited') added += r.games
      } catch {
        /* معاملةٌ لحسابٍ آخر أو شبكةٌ مقطوعة — تبقى لمرّةٍ قادمة. */
      }
    }
  } catch {
    /* الإضافة غير متاحة (بناءٌ قديم) — لا شيء يُسوّى. */
  }
  return added
}

/** معاملاتٌ تصل وهي مفتوحة (`Transaction.updates`، أو شراءٌ معلَّق اكتمل عند Google)
 *  — تُضاف وتُبلَّغ بعدد ألعابها. */
export function onStoreTransaction(cb: (games: number) => void): () => void {
  if (!iapAvailable) return () => {}
  const handle = store.addListener('transaction', (t) => {
    redeem(t)
      .then((r) => r.status === 'credited' && cb(r.games))
      .catch(() => {})
  })
  return () => {
    handle.then((h) => h.remove()).catch(() => {})
  }
}
