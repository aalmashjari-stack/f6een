import { useEffect, useState } from 'react'
import { day } from '../lib/date'
import {
  type AdminBatch,
  createBatch,
  listBatchCodes,
  listBatches,
  setGiftPartner,
  stopBatch,
} from '../lib/admin'
import { uploadArt } from '../lib/uploads'
import { giftDay, giftLabel, giftUrl } from '../lib/giftLink'
import { couponPdf } from '../lib/couponPdf'
import { GiftPreview } from './GiftPreview'
import { printFace } from './couponFace'
import { useLoad, wholeNumber } from './shared'

const errText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

const PREFIX = /^[A-Z0-9]{2,12}$/

function saveFile(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  /* بعد مهلة: سفاري يقرأ الرابط بعد النقرة، وإلغاؤه فوراً يُسقط التنزيل. */
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** زرّ اختيار صورة، يظهر عليه اسم ما اختير. */
function LogoPicker({ label, busy, onPick }: { label: string; busy?: boolean; onPick: (f: File) => void }) {
  return (
    <label className="a-btn gift-file">
      {busy ? '…' : label}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label="شعار الشركة"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onPick(f)
          e.target.value = ''
        }}
      />
    </label>
  )
}

/**
 * دفعات الأكواد — لتعاونٍ مع مشروع: مئات الأكواد، كلٌّ منها لحسابٍ واحد.
 *
 * والدفعة سطرٌ واحد لا مئتا سطر: كم استُخدم منها، وتنزيلُ أكوادها، وإيقافُها.
 * ولكلّ شركةٍ صفحتها وكوبونها بشعارها (طلب علي ١٩ ديسمبر ٢٠٢٦): تُعاينان قبل
 * الإنشاء، ومن سطر الدفعة يُنزَّل ملفّ المطبعة.
 */
export function CodeBatches({ onChanged }: { onChanged: () => void }) {
  const { data, err, reload } = useLoad<AdminBatch[]>(listBatches)
  const [owner, setOwner] = useState('')
  const [prefix, setPrefix] = useState('')
  const [count, setCount] = useState('100')
  const [kind, setKind] = useState<'games' | 'percent'>('games')
  /* عدد الألعاب أو النسبة — بحسب النوع. */
  const [games, setGames] = useState('1')
  const [expires, setExpires] = useState('')
  const [logo, setLogo] = useState<{ file: File; url: string } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => () => void (logo && URL.revokeObjectURL(logo.url)), [logo])

  const pre = prefix.trim().toUpperCase()
  /* شركةٌ سبقت لها دفعة: شعارها محفوظٌ ببداية الكود. */
  const saved = data?.find((b) => b.prefix === pre)?.logo ?? null
  const gift = wholeNumber(games)

  async function create(e: React.FormEvent) {
    e.preventDefault()
    const n = wholeNumber(count)
    const g = wholeNumber(games)
    if (!/^[a-z0-9]{2,12}$/i.test(prefix.trim())) {
      setMsg({ ok: false, text: 'بداية الكود: من 2 إلى 12 حرفاً إنجليزيّاً أو رقماً، بلا مسافات' })
      return
    }
    if (n === null || n < 1 || n > 2000) {
      setMsg({ ok: false, text: 'عدد الأكواد: رقم صحيح من 1 إلى 2000' })
      return
    }
    if (kind === 'percent' && (g === null || g < 1 || g > 90)) {
      setMsg({ ok: false, text: 'نسبة الخصم: رقم صحيح من 1 إلى 90' })
      return
    }
    if (g === null || g < 1) {
      setMsg({ ok: false, text: 'عدد الألعاب: رقم صحيح من 1 فأكثر' })
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      /* الشركة قبل الدفعة: إن فشل رفع الشعار لا تبقى أكوادٌ بلا صفحة. */
      await setGiftPartner(prefix, owner, logo ? await uploadArt(logo.file, 'partners') : null)
      await createBatch({
        prefix,
        count: n,
        games: kind === 'games' ? g : null,
        percent: kind === 'percent' ? g : null,
        expires: expires || null,
        owner,
      })
      setOwner('')
      setPrefix('')
      setLogo(null)
      setMsg({ ok: true, text: `أُنشئت الدفعة (${n}) — نزّل كوبوناتها من سطرها` })
      reload()
      onChanged()
    } catch (e2) {
      setMsg({ ok: false, text: errText(e2, 'تعذّر الإنشاء') })
    } finally {
      setBusy(false)
    }
  }

  async function download(b: AdminBatch) {
    setMsg(null)
    try {
      const codes = await listBatchCodes(b.id)
      /* BOM ليقرأ إكسل العربيّة. والأكواد حروفٌ وأرقامٌ وشرطة فلا تحتاج اقتباساً. */
      const csv =
        '\uFEFF' +
        ['الكود,الحالة', ...codes.map((c) => `${c.code},${c.used ? 'مستخدم' : 'جديد'}`)].join('\r\n')
      saveFile(csv, 'text/csv;charset=utf-8', `أكواد-فطين-${b.owner}.csv`)
    } catch (e) {
      setMsg({ ok: false, text: errText(e, 'تعذّر التنزيل') })
    }
  }

  async function toggle(b: AdminBatch) {
    setMsg(null)
    try {
      await stopBatch(b.id, b.stopped_at === null)
      reload()
    } catch (e) {
      setMsg({ ok: false, text: errText(e, 'تعذّر التغيير') })
    }
  }

  return (
    <>
      <form className="a-form" onSubmit={create}>
        <div className="a-field">
          <label htmlFor="b-owner">اسم الشركة (يظهر للزبون)</label>
          <input
            id="b-owner"
            className="a-in"
            value={owner}
            maxLength={60}
            onChange={(e) => setOwner(e.target.value)}
          />
        </div>
        <div className="a-field">
          <label htmlFor="b-prefix">بداية الكود</label>
          <input
            id="b-prefix"
            className="a-in ltr"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
            placeholder="JIMMIS"
            maxLength={12}
          />
        </div>
        <div className="a-field">
          <label htmlFor="b-count">عدد الأكواد</label>
          <input
            id="b-count"
            className="a-num"
            value={count}
            onChange={(e) => setCount(e.target.value)}
            inputMode="numeric"
          />
        </div>
        <div className="a-field">
          <label htmlFor="b-kind">النوع</label>
          <select
            id="b-kind"
            className="a-in"
            value={kind}
            onChange={(e) => {
              const k = e.target.value as 'games' | 'percent'
              setKind(k)
              setGames(k === 'games' ? '1' : '20')
            }}
          >
            <option value="games">ألعاب مجانية</option>
            <option value="percent">خصم ٪</option>
          </select>
        </div>
        <div className="a-field">
          <label htmlFor="b-games">{kind === 'games' ? 'ألعاب لكل كود' : 'النسبة ٪'}</label>
          <input
            id="b-games"
            className="a-num"
            value={games}
            onChange={(e) => setGames(e.target.value)}
            inputMode="numeric"
          />
        </div>
        <div className="a-field">
          <label htmlFor="b-exp">ينتهي</label>
          <input
            id="b-exp"
            className="a-in"
            type="date"
            value={expires}
            onChange={(e) => setExpires(e.target.value)}
          />
        </div>
        <div className="a-field">
          <label>الشعار</label>
          <LogoPicker
            label={logo ? logo.file.name.slice(0, 24) : saved ? 'تغيير الشعار المحفوظ' : 'اختر صورة'}
            onPick={(file) => setLogo({ file, url: URL.createObjectURL(file) })}
          />
        </div>
        <button className="a-btn go" type="submit" disabled={busy || !owner.trim() || !prefix.trim()}>
          {busy ? '…' : 'إنشاء الدفعة'}
        </button>
        {msg && <p className={msg.ok ? 'a-ok' : 'a-err'}>{msg.text}</p>}
      </form>

      {owner.trim() && PREFIX.test(pre) && gift !== null && gift > 0 && (
        <>
          <p className="a-note">معاينة — الكود هنا مثال</p>
          <GiftPreview
            code={`${pre}-4K7`}
            tag="0000"
            face={{
              name: owner.trim(),
              logo: logo?.url ?? saved,
              gift: giftLabel(
                kind === 'games' ? { games: gift, percent: null } : { games: null, percent: gift },
              ),
              expires: expires ? expires.replace(/-/g, '/') : null,
            }}
          />
        </>
      )}

      {err && <p className="a-err">{err}</p>}
      {!err && !data && <p className="a-note">…</p>}
      {data && data.length === 0 && <p className="a-note">لا دفعات بعد.</p>}
      {data && data.length > 0 && (
        <div className="a-card a-scroll">
          <table className="a-tbl">
            <thead>
              <tr>
                <th>الشركة</th>
                <th>استُخدم</th>
                <th>يمنح</th>
                <th>دفعوا</th>
                <th>ينتهي</th>
                <th>أُنشئ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((b) => (
                <BatchRow
                  key={b.id}
                  batch={b}
                  open={open === b.id}
                  onOpen={() => setOpen(open === b.id ? null : b.id)}
                  onDownload={() => download(b)}
                  onToggle={() => toggle(b)}
                  onSaved={reload}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function BatchRow({
  batch: b,
  open,
  onOpen,
  onDownload,
  onToggle,
  onSaved,
}: {
  batch: AdminBatch
  open: boolean
  onOpen: () => void
  onDownload: () => void
  onToggle: () => void
  onSaved: () => void
}) {
  /* الإيقاف بضغطتين: أكوادٌ في يد زبائن. والتشغيل بواحدة. */
  const [armed, setArmed] = useState(false)
  const stopped = b.stopped_at !== null
  const dead = b.expires_at !== null && new Date(b.expires_at) < new Date()

  return (
    <>
      <tr>
        <td>
          <b>{b.owner}</b>
        </td>
        <td>
          {b.redeemed} من {b.total}
        </td>
        <td>{b.percent !== null ? `خصم ${b.percent}٪` : b.games === 1 ? 'لعبة' : `${b.games} ألعاب`}</td>
        <td>
          {b.percent === null ? (
            <span className="muted">—</span>
          ) : b.paid_count ? (
            `${b.paid_count} · ${Number(b.paid_amount).toFixed(3)} د.ك`
          ) : (
            '0'
          )}
        </td>
        <td>
          {b.expires_at ? day(b.expires_at) : '—'}
          {(stopped || dead) && (
            <>
              {' '}
              <span className="tag abandoned">{stopped ? 'موقوفة' : 'منتهية'}</span>
            </>
          )}
        </td>
        <td className="num">{day(b.created_at)}</td>
        <td className="a-actions">
          <button className="a-btn" aria-expanded={open} onClick={onOpen}>
            {open ? 'إغلاق' : 'الصفحة والكوبون'}
          </button>
          <button className="a-btn" onClick={onDownload}>
            تنزيل الأكواد
          </button>
          <button
            className={stopped ? 'a-btn' : 'a-btn danger'}
            onClick={() => {
              if (stopped || armed) {
                setArmed(false)
                onToggle()
              } else setArmed(true)
            }}
          >
            {stopped ? 'تشغيل' : armed ? 'تأكيد الإيقاف' : 'إيقاف'}
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7}>
            <BatchCoupon batch={b} dead={stopped || dead} onSaved={onSaved} />
          </td>
        </tr>
      )}
    </>
  )
}

/** صفحة الدفعة وكوبونها: معاينةٌ، وتغيير الشعار، وملفّ المطبعة. */
function BatchCoupon({ batch: b, dead, onSaved }: { batch: AdminBatch; dead: boolean; onSaved: () => void }) {
  const [busy, setBusy] = useState<'logo' | 'pdf' | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const face = {
    name: b.owner,
    logo: b.logo,
    gift: giftLabel(b),
    expires: b.expires_at ? giftDay(b.expires_at) : null,
  }

  async function run(what: 'logo' | 'pdf', job: () => Promise<string>) {
    setBusy(what)
    setMsg(null)
    try {
      setMsg({ ok: true, text: await job() })
    } catch (e) {
      setMsg({ ok: false, text: errText(e, 'تعذّر التنفيذ') })
    } finally {
      setBusy(null)
    }
  }

  const changeLogo = (file: File) =>
    run('logo', async () => {
      await setGiftPartner(b.prefix, b.owner, await uploadArt(file, 'partners'))
      onSaved()
      return 'تغيّر الشعار في الصفحة وفي كل دفعات الشركة'
    })

  const coupons = () =>
    run('pdf', async () => {
      if (dead) throw new Error('الدفعة موقوفة أو منتهية — كوبوناتها لا تعمل')
      /* الجديد وحده: لا يُطبع كودٌ استُخدم. */
      const codes = (await listBatchCodes(b.id)).filter((c) => !c.used).map((c) => c.code)
      if (!codes.length) throw new Error('كل أكواد الدفعة مستخدمة')
      /* دفعةٌ أُنشئت قبل صفحات الشركات: تُسجَّل شركتها قبل أن يُطبع رابطها. */
      await setGiftPartner(b.prefix, b.owner, null)
      const { image, box } = await printFace(face)
      const pdf = couponPdf(
        image,
        box,
        codes.map((c) => giftUrl(c, b.tag)),
      )
      saveFile(pdf as BlobPart, 'application/pdf', `كوبونات-فطين-${b.owner}.pdf`)
      return `${codes.length} كوبون، كل كوبون في صفحة (150×70 مم مع 3 مم للقص)`
    })

  return (
    <>
      <div className="gift-tools">
        <button className="a-btn go" disabled={busy !== null} onClick={coupons}>
          {busy === 'pdf' ? 'جارٍ التجهيز…' : 'تنزيل الكوبونات للمطبعة'}
        </button>
        <LogoPicker
          label={b.logo ? 'تغيير الشعار' : 'إضافة الشعار'}
          busy={busy === 'logo'}
          onPick={changeLogo}
        />
        {msg && <span className={msg.ok ? 'a-ok' : 'a-err'}>{msg.text}</span>}
      </div>
      <GiftPreview face={face} code={`${b.prefix}-4K7`} tag={b.tag} />
    </>
  )
}
