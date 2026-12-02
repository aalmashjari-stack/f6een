import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { supabase } from './supabase'

/**
 * شراء آبل داخل التطبيق — طلب علي ٢٩ نوفمبر ٢٠٢٦ (SPEC §١٣ بند ٢).
 *
 * الإضافة الأصليّة في `ios/App/App/StorePlugin.swift` تشتري وتسلّم المعاملة
 * الموقَّعة؛ والقاعدة (`iap_redeem` في `20261129120000_apple_iap.sql`) تتحقّق
 * منها وتضيف الرصيد. وهذا الملفّ يصل بينهما — كما `payments.ts`: ينادي ولا
 * يقرّر. والمعاملة لا تُنهى عند آبل إلّا بعد أن تقول القاعدة إنّها أُضيفت.
 *
 * على آيفون وآيباد وحدهما: أندرويد بلا شراءٍ بعد، والموقع على ماي فاتورة.
 */
export const iapAvailable = Capacitor.getPlatform() === 'ios'

/** معرّف السلعة في App Store Connect لكلّ باقة — ونسختها في القاعدة (`iap_products`)
 *  يقارنها `iap.test.ts`. */
export const IAP_PRODUCTS: Record<number, string> = {
  1: 'com.f6een.app.games1',
  2: 'com.f6een.app.games2',
  5: 'com.f6een.app.games5',
  10: 'com.f6een.app.games10',
}

type Tx = { jws: string; transactionId: string; productId?: string }

interface StorePlugin {
  products(o: { ids: string[] }): Promise<{ products: { id: string; displayPrice: string; price: number }[] }>
  purchase(o: {
    id: string
    account: string
  }): Promise<{ status: 'purchased' | 'pending' | 'cancelled' } & Partial<Tx>>
  unfinished(): Promise<{ transactions: Tx[] }>
  finish(o: { transactionId: string }): Promise<void>
  addListener(event: 'transaction', cb: (t: Tx) => void): Promise<PluginListenerHandle>
}

const store = registerPlugin<StorePlugin>('F6eenStore')

/**
 * أسعار آبل المعروضة لكلّ باقة (بعملة متجر اللاعب كما تكتبها آبل). باقةٌ لم
 * تُنشأ بعد في App Store Connect لا تظهر — وإن لم تظهر أيّ واحدة بقي العرض
 * القديم «الدفع يُفتح قريباً».
 */
export async function loadAppleProducts(): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  if (!iapAvailable) return out
  const byId = new Map(Object.entries(IAP_PRODUCTS).map(([g, id]) => [id, Number(g)]))
  /* مهلة: `Product.products` قد لا يرجع أبداً (لا حساب متجر في الجهاز، أو شبكة
     معلّقة) فيبقى لوح الشراء على «لحظة…» بلا نهاية. بعدها يُرمى فيعرض اللوحُ
     «تعذّر تحميل الأسعار — حاول مرّة ثانية». */
  const { products } = await Promise.race([
    store.products({ ids: Object.values(IAP_PRODUCTS) }),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('products_timeout')), 15_000)),
  ])
  for (const p of products) {
    const g = byId.get(p.id)
    if (g) out.set(g, p.displayPrice)
  }
  return out
}

type Redeemed = { status: 'credited' | 'already'; games: number }

async function redeem(t: Tx): Promise<Redeemed> {
  const { data, error } = await supabase.rpc('iap_redeem', { p_jws: t.jws })
  if (error) throw new Error(error.message)
  /* أُضيفت (الآن أو من قبل) — فتُنهى عند آبل، وإلّا عادت مع كلّ فتح. */
  await store.finish({ transactionId: t.transactionId })
  return data as Redeemed
}

export type AppleBuy = { status: 'credited' | 'pending' | 'cancelled'; games: number }

export async function buyWithApple(games: number): Promise<AppleBuy> {
  const id = IAP_PRODUCTS[games]
  if (!id) throw new Error('unknown_pack')
  const { data } = await supabase.auth.getSession()
  const uid = data.session?.user.id
  if (!uid) throw new Error('not_authenticated')

  const r = await store.purchase({ id, account: uid })
  if (r.status !== 'purchased') return { status: r.status, games }
  /* دُفع ولم تصل المعاملة — تبقى غير منتهية عند آبل وتُسوّى عند الفتح. */
  if (!r.jws || !r.transactionId) throw new Error('redeem_failed no_transaction')
  /* بعد هذا السطر دُفع المبلغ — فالفشل يُوسَم ليقول للاعب إنّ رصيده آتٍ لا ضائع. */
  try {
    const done = await redeem({ jws: r.jws, transactionId: r.transactionId })
    return { status: 'credited', games: done.games }
  } catch (e) {
    throw new Error(`redeem_failed ${e instanceof Error ? e.message : ''}`)
  }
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

/** معاملاتٌ تصل وهي مفتوحة (`Transaction.updates`) — تُضاف وتُبلَّغ بعدد ألعابها. */
export function onAppleTransaction(cb: (games: number) => void): () => void {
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

/** رسائل الشراء إلى نصٍّ يُعرض. */
export function appleErrorText(message: string): string {
  if (message.includes('not_authenticated')) return 'سجّل دخولك أولاً'
  if (message.includes('iap_wrong_account')) return 'هذا الشراء لحسابٍ آخر'
  if (message.includes('redeem_failed'))
    return 'تمّ الدفع ولم يُضف الرصيد بعد — سيُضاف تلقائياً عند فتح التطبيق'
  return 'تعذّر إتمام الشراء، حاول مرّة أخرى'
}
