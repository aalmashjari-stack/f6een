import { useCallback, useEffect, useState } from 'react'
import { stamp } from '../../lib/date'
import { type AdminMessage, deleteMessage, fetchMessages, setMessageStatus } from '../../lib/messages'
import { FilterBar } from '../FilterBar'
import { useFilter } from '../filter'

/**
 * صندوق «تواصل معنا». الحالة ثلاث: جديدة · مقروءة · منتهية — والانتقال
 * بضغطة، فالمدير يفرز بسرعةٍ ولا يقرأ ما ردّ عليه مرّتين.
 */
const STATUS: Record<AdminMessage['status'], string> = { new: 'جديدة', read: 'مقروءة', done: 'منتهية' }

export function Messages() {
  const [rows, setRows] = useState<AdminMessage[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  const f = useFilter(rows, {
    views: (['new', 'read', 'done'] as const).map((st) => ({
      id: st,
      label: STATUS[st],
      test: (m: AdminMessage) => m.status === st,
    })),
    text: (m) => [m.email, m.body],
    placeholder: 'بحث في البريد أو الرسالة',
  })

  const load = useCallback(() => {
    fetchMessages(500)
      .then(setRows)
      .catch((e) => setErr(e instanceof Error ? e.message : 'تعذّرت القراءة'))
  }, [])

  useEffect(load, [load])

  async function mark(m: AdminMessage, status: AdminMessage['status']) {
    /* تفاؤليّ ثم إعادة قراءة: الفرز ضغطاتٌ متتابعة، وانتظار الردّ في كل
       واحدة يجعل اللوحة تبدو عالقة. */
    setRows((r) => r && r.map((x) => (x.id === m.id ? { ...x, status } : x)))
    try {
      await setMessageStatus(m.id, status)
    } catch {
      load()
    }
  }

  async function remove(m: AdminMessage) {
    const head = m.body.length > 80 ? m.body.slice(0, 80) + '…' : m.body
    if (!window.confirm(`مسحُ رسالة ${m.email} نهائيّاً؟\n«${head}»`)) return
    /* لا تفاؤل هنا: الصفّ لا يختفي حتى تؤكّد القاعدة، فالمسح بلا رجعة. */
    setDeleting(m.id)
    try {
      await deleteMessage(m.id)
      setRows((r) => r && r.filter((x) => x.id !== m.id))
    } catch {
      window.alert('تعذّر مسح الرسالة. جرّب مرّة ثانية.')
    } finally {
      setDeleting(null)
    }
  }

  if (err) return <p className="a-err">{err}</p>
  if (!rows) return <p className="a-note">يُحمَّل…</p>
  if (rows.length === 0) return <p className="a-note">لا رسائل.</p>

  return (
    <>
      <FilterBar f={f} />
      <div className="a-card">
        <div className="a-scroll">
          <table className="a-tbl">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>البريد</th>
                <th>الرسالة</th>
                <th>الحالة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {f.shown.map((m) => (
                <tr key={m.id}>
                  <td className="num">{stamp(m.createdAt)}</td>
                  <td className="ltr">{m.email}</td>
                  {/* الرسالة وحدها تلتفّ: بقيّة الأعمدة قصيرة، وnowrap العام
                    يمدّ الجدول بعرض أطول رسالة. */}
                  <td style={{ whiteSpace: 'pre-wrap', minWidth: '22rem' }}>{m.body}</td>
                  <td>
                    <span
                      className={
                        'tag' + (m.status === 'new' ? ' open' : m.status === 'done' ? ' finished' : '')
                      }
                    >
                      {STATUS[m.status]}
                    </span>
                  </td>
                  <td>
                    <div className="a-acts">
                      {m.status !== 'read' && (
                        <button className="a-btn" onClick={() => mark(m, 'read')}>
                          مقروءة
                        </button>
                      )}
                      {m.status !== 'done' && (
                        <button className="a-btn go" onClick={() => mark(m, 'done')}>
                          منتهية
                        </button>
                      )}
                      <a className="a-btn" href={`mailto:${encodeURIComponent(m.email)}`}>
                        ردّ
                      </a>
                      <button className="a-btn danger" disabled={deleting === m.id} onClick={() => remove(m)}>
                        مسح
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
