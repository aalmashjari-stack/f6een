import { useEffect, useRef, useState } from 'react'
import { isIOSApp, isNativeApp } from '../lib/platform'
import {
  createPayment,
  discountedPrice,
  fetchDiscount,
  openPayment,
  paymentErrorText,
  reconcilePayments,
  type PayStatus,
} from '../lib/payments'
import { sendMessage } from '../lib/messages'
import { buyInStore, loadStoreProducts, playBilling, storeErrorText, type StorePrice } from '../lib/iap'
import { STAGES } from '../game/stages'
import { ExplainerInline } from './ExplainerVideo'
import type { CategoryInfo } from './categoryInfo'
import sitePanelsVeilCss from './SitePanels.Veil.css?inline'
import sitePanelsCategoryInfoPanelCss from './SitePanels.CategoryInfoPanel.css?inline'
import sitePanelsRulesPanelCss from './SitePanels.RulesPanel.css?inline'

/**
 * صفحات القائمة خارج اللعب: «شراء الألعاب» و«شرح اللعبة» و«تواصل معنا».
 *
 * الشراء: **على الموقع يُدفع، وفي التطبيق عرضٌ لا بيع** (SPEC §١٣ بند ٢،
 * علي ٢٦ نوفمبر ٢٠٢٦). على الموقع كلُّ باقةٍ زرٌّ يفتح صفحة ماي فاتورة؛ وفي
 * التطبيق الأصليّ تبقى البطاقات معروضةً وزرّها «قريباً» — آبل تشترط شراءها
 * للمحتوى الرقميّ داخل التطبيق، وقرارُ ذلك لم يُحسم.
 *
 * (تحديث: الآيفون على ماي فاتورة منذ البناء 4، وأندرويد على شراء Google Play
 * منذ ٨ ديسمبر ٢٠٢٦ بقرار علي — الباقات نفسها وسعرها من Google.)
 *
 * والتواصل **نموذجٌ** لا رابط بريد: `mailto:` يفتح تطبيق بريد الجهاز،
 * وأكثر اللاعبين على الجوال بلا حسابٍ مضبوط فيه — فلا الرسالة تصل ولا
 * المرسِل يعلم. النموذج يكتب في القاعدة (`send_message`) ويؤكّد فوراً.
 */

/* الخصم يكبر مع الباقة (علي ٢٩ نوفمبر ٢٠٢٦): كانت اللعبة الواحدة −37٪
   والخمس −36٪ — الأصغر بأكبر خصم. فتغيّر `was` وحده، والمدفوع على حاله:
   سعرُ اللعبة الواحدة 2.000 مضروباً في العدد، والنسب 37 ← 43 ← 52 ← 57
   («عادي خلّه 57» — بعد سقفٍ أوّل عند 50 كسر هذه القاعدة).
   was السعر قبل الخصم يُعرض مشطوباً.
   **price هو ما يُعرض، والمحاسَبُ عليه في `purchase_packs` في القاعدة** —
   `payments.test.ts` يقارن الاثنين، و`pay_create` يرفض إن اختلفا. */
export const DISCOUNT = 57
export const PACKS = [
  { games: 1, was: '2.000', price: '1.250', per: null },
  { games: 2, was: '4.000', price: '2.250', per: '1.125' },
  { games: 5, was: '10.000', price: '4.750', per: '0.950' },
  { games: 10, was: '20.000', price: '8.500', per: '0.850' },
]

export function Veil({
  onClose,
  label,
  children,
}: {
  onClose: () => void
  label: string
  children: React.ReactNode
}) {
  /* إمكانيّة الوصول (تدقيق ٥ أكتوبر L6، ٢٦ نوفمبر ٢٠٢٦): Esc يُغلق، والتركيز
     ينتقل إلى اللوح حين يُفتح فيقرؤه قارئ الشاشة ولا يبقى خلفه. */
  const panel = useRef<HTMLDivElement>(null)
  /* `onClose` دالّةٌ جديدة في كلّ رسم من الأب — في التبعيّات كانت تعيد الأثر
     فتسحب التركيز من خانة «تواصل معنا» مع كلّ حرف. فتُقرأ من مرجع. */
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="sp-veil" onClick={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        className="sp-panel"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sp-head">
          <h2 className="sp-title">{label}</h2>
          <button className="sp-x" onClick={onClose} aria-label="إغلاق">
            ✕
          </button>
        </header>
        {children}
      </div>

      <style>{sitePanelsVeilCss}</style>
    </div>
  )
}

/**
 * نبذة الفئة وسؤالها المثال — من علامة (i) على بطاقتها في الإعداد (طلب علي
 * ٢٤ سبتمبر ٢٠٢٦). والجواب مخفيٌّ حتى يُطلب: المثال يُقرأ على المجلس، فيحزر
 * من يحزر قبل أن يُكشف. وفئات الصور لا جواب لها هنا — سؤالُها بلا صورته
 * وصفٌ للشكل لا سؤال.
 */
export function CategoryInfoPanel({
  name,
  info,
  onClose,
}: {
  name: string
  info: CategoryInfo
  onClose: () => void
}) {
  const [shown, setShown] = useState(false)
  return (
    <Veil onClose={onClose} label={name}>
      <p className="cip-brief">{info.brief}</p>
      {info.question && (
        <div className="cip-sample">
          <span className="cip-tag">مثال</span>
          <p className="cip-q">{info.question}</p>
          {info.answer &&
            (shown ? (
              <p className="cip-a">{info.answer}</p>
            ) : (
              <button className="cip-reveal" onClick={() => setShown(true)}>
                اكشف الإجابة
              </button>
            ))}
        </div>
      )}
      <style>{sitePanelsCategoryInfoPanelCss}</style>
    </Veil>
  )
}

/**
 * شرح اللعبة — لوحةٌ تُفتح من القائمة (٣ سبتمبر ٢٠٢٦، طلب علي).
 *
 * شرحُ كلّ مرحلة هو **جملة `STAGES` نفسُها** التي في التعريف والإعداد
 * (١٧ سبتمبر ٢٠٢٦، علي: «اكتب الشرح نفسه في قائمة شرح اللعبة») — كان
 * لهذه اللوحة نصٌّ أطول من عندها، فصار المجلس يقرأ صياغتين لقاعدةٍ
 * واحدة. والأرقام في الجملة من ثوابت المحرّك لا مكتوبةً بيد، للسبب الذي
 * يشرحه `game/stages.ts`.
 */
export function RulesPanel({ onClose }: { onClose: () => void }) {
  return (
    <Veil onClose={onClose} label="شرح اللعبة">
      <p className="sp-note">
        فريقان، شاشةٌ واحدة، وشخصٌ يشغّلها كحكم. <b>ثلاث مراحل</b> بالترتيب، والنقاط تتراكم إلى الختام.
      </p>

      <div className="sp-stages">
        {STAGES.map((st, i) => (
          <article key={st.name} className="sp-stage">
            <span className="sp-sn" aria-hidden="true">
              {i + 1}
            </span>
            <div className="sp-sbody">
              <h3 className="sp-sname">{st.name}</h3>
              <p className="sp-sdesc">{st.desc}</p>
            </div>
          </article>
        ))}
      </div>

      {/* فيديو الشرح (علي ١ أكتوبر ٢٠٢٦): خرج من الإعداد بعد الدخول — في التطبيق
          ثمّ الموقع — فمكانه هنا تحت المراحل (علي: «حطّ الفيديو تحت البطاقات»). */}
      <div className="sp-video">
        <ExplainerInline />
      </div>

      <style>{sitePanelsRulesPanelCss}</style>
    </Veil>
  )
}

/** نتيجة الرجوع من صفحة الدفع، تُعرض في رأس الصفحة. */
export type PayReturn = 'checking' | 'failed' | { status: PayStatus; games: number }

function returnText(r: PayReturn): string {
  if (r === 'checking') return 'نتحقّق من الدفع…'
  if (r === 'failed') return 'تعذّر التحقّق من الدفع الآن — سيُضاف رصيدك تلقائياً إن تمّ'
  if (r.status === 'paid')
    return `تمّ الدفع — أُضيفت ${r.games === 1 ? 'لعبة واحدة' : r.games === 2 ? 'لعبتان' : `${r.games} ألعاب`} إلى رصيدك`
  if (r.status === 'canceled') return 'لم يكتمل الدفع، ولم يُخصم شيء'
  return 'الدفع قيد المعالجة — سيُضاف رصيدك تلقائياً حين يكتمل'
}

export function ShopPanel({
  onClose,
  signedIn,
  onSignIn,
  returned,
  onPaid,
}: {
  onClose: () => void
  signedIn: boolean
  onSignIn: () => void
  returned?: PayReturn | null
  /** بعد دفعٍ في التطبيق أُضيف رصيده — ليُحدَّث الرصيد المعروض. */
  onPaid?: () => void
}) {
  const [busy, setBusy] = useState<number | null>(null)
  const [err, setErr] = useState<string | null>(null)
  /* نتيجةُ الدفع في التطبيق — يُسوّى حين يُغلق اللاعب صفحة الدفع، لا برجوعٍ
     بعنوان كما في الموقع. */
  const [appResult, setAppResult] = useState<PayReturn | null>(null)
  /* الدفع بماي فاتورة في الموقع والآيفون كما هو (قرار علي ٦ ديسمبر ٢٠٢٦، البناء
     4 — بعلمه أنّ آبل تشترط شراءها في 3.1.1). أندرويد يبقى على كود الهدية. */
  const canPay = !isNativeApp || isIOSApp
  const shown = appResult ?? returned

  /* أندرويد: الأسعار من Google Play (قرار علي ٨ ديسمبر ٢٠٢٦). لا شيء = السلع لم
     تُنشأ بعد في Play Console، فيبقى العرض القديم «الدفع يُفتح قريباً». */
  const [store, setStore] = useState<Map<number, StorePrice> | 'loading' | 'error'>(
    playBilling ? 'loading' : new Map(),
  )
  useEffect(() => {
    if (!playBilling) return
    let alive = true
    loadStoreProducts()
      .then((m) => alive && setStore(m))
      .catch(() => alive && setStore('error'))
    return () => {
      alive = false
    }
  }, [])
  const storePay = store instanceof Map && store.size > 0
  /* سعر Google بعملة متجر اللاعب كما يكتبه. والخصم والسعر المشطوب بالدينار فلا
     يظهران إلّا حين يطابق سعرُ Google سعرَ الموقع نفسه (اللاعب في الكويت). */
  const sameAsSite = (p: { games: number; price: string }) => {
    const sp = storePay ? (store as Map<number, StorePrice>).get(p.games) : undefined
    return !sp || (sp.currency === 'KWD' && sp.price !== undefined && Math.abs(sp.price - +p.price) < 0.001)
  }
  const showPacks = store !== 'loading' && store !== 'error'

  /* كود الخصم المحفوظ للحساب (قرار علي ١٣ ديسمبر ٢٠٢٦) — على الدفع بماي فاتورة
     وحده (الموقع والآيفون). والسعر هنا عرضٌ: `pay_create` يحسبه في القاعدة ويقارن. */
  const [discount, setDiscount] = useState<{ code: string; percent: number } | null>(null)
  useEffect(() => {
    if (!canPay || !signedIn) return
    let alive = true
    fetchDiscount().then((d) => alive && setDiscount(d))
    return () => {
      alive = false
    }
  }, [canPay, signedIn])
  const priceOf = (p: { price: string }) => (discount ? discountedPrice(p.price, discount.percent) : p.price)

  async function buyFromStore(games: number) {
    if (busy !== null) return
    if (!signedIn) {
      onSignIn()
      return
    }
    setBusy(games)
    setErr(null)
    setAppResult(null)
    try {
      const r = await buyInStore(games)
      if (r.status === 'credited') {
        setAppResult({ status: 'paid', games: r.games })
        onPaid?.()
      } else if (r.status === 'pending') {
        setAppResult({ status: 'pending', games })
      }
    } catch (e) {
      setErr(storeErrorText(e instanceof Error ? e.message : ''))
    }
    setBusy(null)
  }

  async function buy(games: number, amount: string) {
    if (busy !== null) return
    if (!signedIn) {
      onSignIn()
      return
    }
    setBusy(games)
    setErr(null)
    setAppResult(null)
    let url: string
    try {
      url = await createPayment(games, amount)
    } catch (e) {
      setErr(paymentErrorText(e instanceof Error ? e.message : ''))
      setBusy(null)
      return
    }
    await openPayment(url)
    /* هنا في التطبيق وحده — الموقع غادر الصفحة. */
    setAppResult('checking')
    const added = await reconcilePayments()
    if (added > 0) {
      setAppResult({ status: 'paid', games: added })
      onPaid?.()
    } else {
      setAppResult(null)
    }
    setBusy(null)
  }

  return (
    <Veil onClose={onClose} label="شراء الألعاب">
      {shown && (
        <p
          className={'sp-return' + (typeof shown === 'object' && shown.status === 'paid' ? ' ok' : '')}
          role="status"
        >
          {returnText(shown)}
        </p>
      )}
      {showPacks && !storePay && discount ? (
        <span className="sp-off">
          كود <bdi dir="ltr">{discount.code}</bdi>: خصم {discount.percent}٪ إضافي
        </span>
      ) : (
        showPacks && PACKS.every(sameAsSite) && <span className="sp-off">خصم يصل إلى {DISCOUNT}٪</span>
      )}
      {showPacks && (
        <div className="sp-packs">
          {PACKS.map((p) => {
            const sp = storePay ? (store as Map<number, StorePrice>).get(p.games) : undefined
            if (storePay && !sp) return null
            const same = sameAsSite(p)
            const price = storePay ? p.price : priceOf(p)
            const per = p.games === 1 ? null : price === p.price ? p.per : (+price / p.games).toFixed(3)
            const body = (
              <>
                <span className="sp-count">
                  {p.games === 1 ? 'لعبة واحدة' : p.games === 2 ? 'لعبتان' : `${p.games} ألعاب`}
                </span>
                {same && <span className="sp-pct">−{Math.floor((1 - +price / +p.was) * 100)}٪</span>}
                {same && <s className="sp-was">{p.was}</s>}
                <span className="sp-price">
                  {sp ? (
                    sp.displayPrice
                  ) : (
                    <>
                      {price} <small>د.ك</small>
                    </>
                  )}
                </span>
                {same && per && <span className="sp-per">اللعبة بـ {per}</span>}
              </>
            )
            const cls = 'sp-pack' + (p.games === 5 ? ' hot' : '')
            return storePay ? (
              <button
                key={p.games}
                type="button"
                className={cls + ' sp-buy'}
                disabled={busy !== null}
                onClick={() => buyFromStore(p.games)}
              >
                {body}
                <span className="sp-cta">{busy === p.games ? 'لحظة…' : 'اشترِ'}</span>
              </button>
            ) : canPay ? (
              <button
                key={p.games}
                type="button"
                className={cls + ' sp-buy'}
                disabled={busy !== null}
                onClick={() => buy(p.games, price)}
              >
                {body}
                <span className="sp-cta">{busy === p.games ? 'لحظة…' : 'اشترِ'}</span>
              </button>
            ) : (
              <div key={p.games} className={cls}>
                {body}
              </div>
            )
          })}
        </div>
      )}
      {err && (
        <p className="sp-err" role="alert">
          {err}
        </p>
      )}
      {storePay ? (
        <p className="sp-note sp-terms">
          {/* بلا سطر الاسترداد: الاسترداد في Google Play عند Google (كما كان في شراء آبل). */}
          بالشراء توافق على{' '}
          <a href="https://f6een.com/terms" target="_blank" rel="noopener">
            الشروط والأحكام
          </a>
          .
        </p>
      ) : store === 'loading' ? (
        <span className="sp-soon">لحظة…</span>
      ) : store === 'error' ? (
        <p className="sp-err" role="alert">
          تعذّر تحميل الأسعار — حاول مرّة ثانية
        </p>
      ) : canPay ? (
        <p className="sp-note sp-terms">
          {/* السطر الأخير وحده، في الموقع والتطبيق (علي ٢ ديسمبر ٢٠٢٦: «شيل جملة اللعبة جلسة
              بمراحلها الثلاث… و اترك اخر سطر» ثمّ «نفس الشي في التطبيق»). */}
          بالشراء توافق على{' '}
          <a href="https://f6een.com/terms" target="_blank" rel="noopener">
            الشروط والأحكام
          </a>
          ، ولا يُسترد المبلغ إلّا لخطأٍ منّا.
        </p>
      ) : (
        <>
          <span className="sp-soon">الدفع يُفتح قريباً</span>
          <p className="sp-note">
            حالياً تُضاف الألعاب بـ<b>كود هدية</b> من صفحة «حسابي».
          </p>
        </>
      )}
    </Veil>
  )
}

/** حدّ القاعدة نفسه — يُفرض هناك، ويُعرض هنا كي لا يفاجئ الكاتبَ رفضٌ متأخّر. */
const MAX_BODY = 4000

export function ContactPanel({ onClose, email }: { onClose: () => void; email?: string }) {
  const [body, setBody] = useState('')
  const [from, setFrom] = useState(email ?? '')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !body.trim()) return
    setBusy(true)
    setErr(null)
    try {
      await sendMessage(body, from)
      setSent(true)
    } catch (e2) {
      /* رسائل القاعدة تُترجم هنا: نصّها إنجليزيّ تقنيّ لا يُعرض للاعب. */
      const m = e2 instanceof Error ? e2.message : ''
      setErr(
        m.includes('too_many_messages')
          ? 'وصلتنا رسائلك — أمهلنا ساعةً قبل رسالةٍ أخرى'
          : m.includes('invalid_email')
            ? 'البريد غير صالح'
            : m.includes('not_authenticated')
              ? 'سجّل دخولك أولاً لتصلنا رسالتك'
              : 'تعذّر الإرسال، تحقّق من اتصالك',
      )
      setBusy(false)
    }
  }

  /* بعد الإرسال تُستبدل الشاشة كلّها: إبقاءُ النموذج مملوءاً يُغري بضغطةٍ
     ثانية، وهي رسالةٌ مكرّرة تُحسب على سقف الساعة. */
  if (sent) {
    return (
      <Veil onClose={onClose} label="تواصل معنا">
        <p className="sp-done">وصلتنا رسالتك</p>
        <p className="sp-note">سنقرأها ونردّ عليك على بريدك.</p>
        <button className="sp-send" onClick={onClose}>
          تمام
        </button>
      </Veil>
    )
  }

  return (
    <Veil onClose={onClose} label="تواصل معنا">
      <p className="sp-note">ملاحظة، مشكلة، أو فكرة — اكتبها وسنردّ عليك.</p>

      <form className="sp-form" onSubmit={submit}>
        <label className="sp-field">
          <span>بريدك للردّ</span>
          <input
            className="sp-in"
            type="email"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            placeholder="you@example.com"
            dir="ltr"
          />
        </label>

        <label className="sp-field">
          <span>رسالتك</span>
          <textarea
            className="sp-in sp-area"
            value={body}
            maxLength={MAX_BODY}
            onChange={(e) => setBody(e.target.value)}
            placeholder="اكتب هنا…"
            rows={5}
            required
          />
        </label>

        {err && (
          <p className="sp-err" role="alert">
            {err}
          </p>
        )}

        <button className="sp-send" type="submit" disabled={busy || !body.trim()}>
          {busy ? 'يُرسل…' : 'أرسل'}
        </button>
      </form>
    </Veil>
  )
}
