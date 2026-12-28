import { useEffect, useRef, useState } from 'react'
import {
  createPayment,
  discountLabel,
  discountedPrice,
  fetchDiscount,
  fetchPacks,
  openPayment,
  paymentErrorText,
  percentOff,
  reconcilePayments,
  type Pack,
  type PayStatus,
} from '../lib/payments'
import { sendMessage } from '../lib/messages'
import { STAGES } from '../game/stages'
import { ExplainerInline } from './ExplainerVideo'
import type { CategoryInfo } from './categoryInfo'
import sitePanelsVeilCss from './SitePanels.Veil.css?inline'
import sitePanelsCategoryInfoPanelCss from './SitePanels.CategoryInfoPanel.css?inline'
import sitePanelsRulesPanelCss from './SitePanels.RulesPanel.css?inline'

/**
 * صفحات القائمة خارج اللعب: «شراء الألعاب» و«شرح اللعبة» و«تواصل معنا».
 *
 * الشراء بماي فاتورة في الموقع والآيفون (قرار علي ٦ ديسمبر ٢٠٢٦، بعلمه أنّ آبل
 * تشترط شراءها في 3.1.1) وأندرويد (١٦ ديسمبر ٢٠٢٦: «نفس نسخة الآيفون 1.3 بالضبط»؛
 * كان بشراء Google Play حتى قُبل التطبيق في المتجر).
 */

/* الخصم يكبر مع الباقة (علي ٢٩ نوفمبر ٢٠٢٦): كانت اللعبة الواحدة −37٪
   والخمس −36٪ — الأصغر بأكبر خصم. فتغيّر `was` وحده، والمدفوع على حاله:
   سعرُ اللعبة الواحدة 2.000 مضروباً في العدد، والنسب 37 ← 43 ← 52 ← 57
   («عادي خلّه 57» — بعد سقفٍ أوّل عند 50 كسر هذه القاعدة).
   ثمّ 75٪ على كلّ الباقات (علي ٢٨ ديسمبر ٢٠٢٦): كلّ لعبة بـ0.500، فالخصم متساوٍ.
   والتطبيقات المنزَّلة ترسل السعر السابق، و`pay_create` يقبله ويحاسب بهذا.
   was السعر قبل الخصم يُعرض مشطوباً.
   **وهذه احتياطيّةٌ منذ ٢٨ ديسمبر ٢٠٢٦**: المعروض يُقرأ من `purchase_packs` في
   القاعدة (`fetchPacks`)، وهذه حين تتعذّر القراءة وحدها. `payments.test.ts`
   يقارنها بآخر هجرة. */
export const PACKS: Pack[] = [
  { games: 1, was: '2.000', price: '0.500' },
  { games: 2, was: '4.000', price: '1.000' },
  { games: 5, was: '10.000', price: '2.500' },
  { games: 10, was: '20.000', price: '5.000' },
]

/** كم ننتظر أسعار القاعدة قبل أن نعرض الاحتياطيّ. */
const PACKS_WAIT_MS = 4000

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
  const image = shown ? (info.answerImage ?? info.image) : info.image
  /* الوصف بين القوسين بديلُ الصورة لتطبيقٍ أقدم لا يعرضها — ومعها حشوٌ يكشف. */
  const question = info.image ? info.question?.replace(/\s*\([^()]*\)\s*$/, '') : info.question
  return (
    <Veil onClose={onClose} label={name}>
      <p className="cip-brief">{info.brief}</p>
      {info.question && (
        <div className="cip-sample">
          <span className="cip-tag">مثال</span>
          {image && <img className="cip-pic" src={image} alt="" />}
          <p className="cip-q">{question}</p>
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
  const shown = appResult ?? returned

  /* كود الخصم المحفوظ للحساب (قرار علي ١٣ ديسمبر ٢٠٢٦). والسعر هنا عرضٌ: `pay_create` يحسبه في القاعدة ويقارن. */
  const [discount, setDiscount] = useState<{ code: string; percent: number } | null>(null)
  useEffect(() => {
    if (!signedIn) return
    let alive = true
    fetchDiscount().then((d) => alive && setDiscount(d))
    return () => {
      alive = false
    }
  }, [signedIn])
  /* null = لم تصل بعد: الأسعار تُخفى لحظةً بدل أن يظهر سعرٌ ثمّ يتبدّل. */
  const [packs, setPacks] = useState<Pack[] | null>(null)
  useEffect(() => {
    let alive = true
    const fallback = setTimeout(() => setPacks((p) => p ?? PACKS), PACKS_WAIT_MS)
    fetchPacks().then((p) => {
      if (!alive) return
      clearTimeout(fallback)
      setPacks((now) => p ?? now ?? PACKS)
    })
    return () => {
      alive = false
      clearTimeout(fallback)
    }
  }, [])
  const label = packs && discountLabel(packs)
  const priceOf = (p: { price: string }) => (discount ? discountedPrice(p.price, discount.percent) : p.price)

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
      const m = e instanceof Error ? e.message : ''
      /* السعر أو الخصم تغيّر والصفحة مفتوحة: يُقرآن من جديد ليُرى ما سيُدفع. */
      if (m.includes('price_changed')) {
        const [p, d] = await Promise.all([fetchPacks(), fetchDiscount()])
        if (p) setPacks(p)
        setDiscount(d)
      }
      setErr(paymentErrorText(m))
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
      {discount ? (
        <span className="sp-off">
          كود <bdi dir="ltr">{discount.code}</bdi>: خصم {discount.percent}٪ إضافي
        </span>
      ) : (
        label && <span className="sp-off">{label}</span>
      )}
      <div className="sp-packs" aria-busy={!packs} style={packs ? undefined : { visibility: 'hidden' }}>
        {(packs ?? PACKS).map((p) => {
          const price = priceOf(p)
          const per = p.games === 1 ? null : (+price / p.games).toFixed(3)
          const pct = percentOff(price, p.was)
          return (
            <button
              key={p.games}
              type="button"
              className={'sp-pack' + (p.games === 5 ? ' hot' : '') + ' sp-buy'}
              disabled={busy !== null || !packs}
              onClick={() => buy(p.games, price)}
            >
              <span className="sp-count">
                {p.games === 1 ? 'لعبة واحدة' : p.games === 2 ? 'لعبتان' : `${p.games} ألعاب`}
              </span>
              {pct > 0 && <span className="sp-pct">−{pct}٪</span>}
              {p.was && <s className="sp-was">{p.was}</s>}
              <span className="sp-price">
                {price} <small>د.ك</small>
              </span>
              {per && <span className="sp-per">اللعبة بـ {per}</span>}
              <span className="sp-cta">{busy === p.games ? 'لحظة…' : 'اشترِ'}</span>
            </button>
          )
        })}
      </div>
      {err && (
        <p className="sp-err" role="alert">
          {err}
        </p>
      )}
      <p className="sp-note sp-terms">
        {/* السطر الأخير وحده، في الموقع والتطبيق (علي ٢ ديسمبر ٢٠٢٦: «شيل جملة اللعبة جلسة
            بمراحلها الثلاث… و اترك اخر سطر» ثمّ «نفس الشي في التطبيق»). */}
        بالشراء توافق على{' '}
        <a href="https://f6een.com/terms" target="_blank" rel="noopener">
          الشروط والأحكام
        </a>
        ، ولا يُسترد المبلغ إلّا لخطأٍ منّا.
      </p>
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
