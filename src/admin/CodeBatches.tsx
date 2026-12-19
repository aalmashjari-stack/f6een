import { useState } from 'react'
import { day } from '../lib/date'
import { type AdminBatch, createBatch, listBatchCodes, listBatches, stopBatch } from '../lib/admin'
import { useLoad, wholeNumber } from './shared'

const errText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

/**
 * دفعات الأكواد — لتعاونٍ مع مشروع: مئات الأكواد، كلٌّ منها لحسابٍ واحد.
 *
 * والدفعة سطرٌ واحد لا مئتا سطر: كم استُخدم منها، وتنزيلُ أكوادها، وإيقافُها.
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
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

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
      setMsg({ ok: true, text: `أُنشئت الدفعة (${n}) — نزّل أكوادها من سطرها` })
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
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `أكواد-فطين-${b.owner}.csv`
      a.click()
      URL.revokeObjectURL(url)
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
          <label htmlFor="b-owner">المشروع</label>
          <input id="b-owner" className="a-in" value={owner} onChange={(e) => setOwner(e.target.value)} />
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
        <button className="a-btn go" type="submit" disabled={busy || !owner.trim() || !prefix.trim()}>
          {busy ? '…' : 'إنشاء الدفعة'}
        </button>
        {msg && <p className={msg.ok ? 'a-ok' : 'a-err'}>{msg.text}</p>}
      </form>

      {err && <p className="a-err">{err}</p>}
      {!err && !data && <p className="a-note">…</p>}
      {data && data.length === 0 && <p className="a-note">لا دفعات بعد.</p>}
      {data && data.length > 0 && (
        <div className="a-card a-scroll">
          <table className="a-tbl">
            <thead>
              <tr>
                <th>المشروع</th>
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
                <BatchRow key={b.id} batch={b} onDownload={() => download(b)} onToggle={() => toggle(b)} />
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
  onDownload,
  onToggle,
}: {
  batch: AdminBatch
  onDownload: () => void
  onToggle: () => void
}) {
  /* الإيقاف بضغطتين: أكوادٌ في يد زبائن. والتشغيل بواحدة. */
  const [armed, setArmed] = useState(false)
  const stopped = b.stopped_at !== null
  const dead = b.expires_at !== null && new Date(b.expires_at) < new Date()

  return (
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
  )
}
