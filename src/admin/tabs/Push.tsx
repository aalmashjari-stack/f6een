import { useState } from 'react'
import { stamp } from '../../lib/date'
import { supabase } from '../../lib/supabase'
import { isNativeApp } from '../../lib/platform'
import { useLoad } from '../shared'
import { FilterBar } from '../FilterBar'
import { useFilter } from '../filter'

/**
 * لسان «الإشعارات» — إعلانٌ من المدير العامّ إلى كلّ من فعّل الإشعارات في
 * تطبيق الآيفون (المرحلة الأولى، طلب علي ١ ديسمبر ٢٠٢٦).
 *
 * الإرسالُ لا يُستردّ: يصل إلى جوالات الناس فوراً — فالزرّ بضغطتين، والثانية
 * تسمّي عدد الأجهزة. والسجلّ تحته بالأرقام كما ردّت آبل.
 */
interface Overview {
  devices: number
  users: number
  log: {
    id: number
    title: string
    body: string
    sent_at: string
    targets: number
    delivered: number
    failed: number
  }[]
}

/* في التطبيق الأصليّ أصلُ اللوحة capacitor://localhost، فالخادم بعنوانه الكامل. */
const PUSH_URL = isNativeApp ? 'https://f6een.com/api/push' : '/api/push'

const ERRORS: Record<string, string> = {
  not_super: 'للمدير العامّ وحده',
  not_configured: 'مفتاح APNs غير مضبوط في Railway',
  bad_key: 'مفتاح APNs في Railway لا يُقرأ',
  bad_message: 'العنوان والنصّ مطلوبان (120 و500 حرف على الأكثر)',
  no_session: 'انتهت الجلسة — أعد الدخول',
}

export function Push() {
  const { data, err, reload } = useLoad<Overview>(async () => {
    const { data, error } = await supabase.rpc('admin_push_overview')
    if (error) throw error
    return data as Overview
  })
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function send() {
    setBusy(true)
    setMsg(null)
    try {
      const { data: s } = await supabase.auth.getSession()
      const r = await fetch(PUSH_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${s.session?.access_token ?? ''}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: title.trim(), body: body.trim() }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(ERRORS[j.error] ?? `تعذّر الإرسال (${r.status})`)
      setMsg({
        ok: true,
        text:
          `وصل إلى ${j.delivered} من ${j.targets}` +
          (j.dead ? ` · ${j.dead} جهازاً لم يعد مسجّلاً (حُذف)` : '') +
          (j.failed ? ` · ${j.failed} تعذّر (${(j.reasons ?? []).join('، ')})` : ''),
      })
      setTitle('')
      setBody('')
      reload()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر الإرسال' })
    } finally {
      setBusy(false)
      setArmed(false)
    }
  }

  const f = useFilter(data?.log, {
    views: [
      { id: 'ok', label: 'وصل كلّه', test: (l) => l.failed === 0 },
      { id: 'failed', label: 'فيه تعذّر', test: (l) => l.failed > 0 },
    ],
    text: (l) => [l.title, l.body],
    placeholder: 'بحث في العنوان أو النصّ',
  })

  const ready = title.trim() && body.trim() && title.trim().length <= 120 && body.trim().length <= 500

  return (
    <>
      {err && <p className="a-err">{err}</p>}
      {data && (
        <p className="a-note">
          {data.devices} جهازاً مسجّلاً لـ{data.users} حساباً
        </p>
      )}

      <form
        className="a-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (armed) void send()
          else setArmed(true)
        }}
      >
        <div className="a-field">
          <label htmlFor="p-title">العنوان</label>
          <input
            id="p-title"
            className="a-in"
            value={title}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value)
              setArmed(false)
            }}
          />
        </div>
        <div className="a-field" style={{ flex: '1 1 22rem' }}>
          <label htmlFor="p-body">النصّ</label>
          <input
            id="p-body"
            className="a-in"
            value={body}
            maxLength={500}
            onChange={(e) => {
              setBody(e.target.value)
              setArmed(false)
            }}
          />
        </div>
        <button className={'a-btn ' + (armed ? 'danger' : 'go')} type="submit" disabled={busy || !ready}>
          {busy ? '…' : armed ? `تأكيد الإرسال إلى ${data?.devices ?? 'كلّ'} جهازاً` : 'إرسال'}
        </button>
        {msg && <p className={msg.ok ? 'a-ok' : 'a-err'}>{msg.text}</p>}
      </form>

      {data && data.log.length === 0 && <p className="a-note">لم يُرسل إعلانٌ بعد.</p>}
      {data && data.log.length > 0 && <FilterBar f={f} />}
      {data && data.log.length > 0 && (
        <div className="a-card a-scroll">
          <table className="a-tbl">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>العنوان</th>
                <th>النصّ</th>
                <th>وصل</th>
                <th>تعذّر</th>
              </tr>
            </thead>
            <tbody>
              {f.shown.map((l) => (
                <tr key={l.id}>
                  <td className="num">{stamp(l.sent_at)}</td>
                  <td>{l.title}</td>
                  <td style={{ whiteSpace: 'pre-wrap', minWidth: '18rem' }}>{l.body}</td>
                  <td className="num">
                    {l.delivered}/{l.targets}
                  </td>
                  <td className="num">{l.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
