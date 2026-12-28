import { useEffect, useState } from 'react'
import { fetchPlayersInsights, type PlayersInsights as Data } from '../../lib/admin'
import { day, stamp } from '../../lib/date'
import { Bars, pct, Section, Stat } from '../insightParts'

/**
 * «اللاعبون والشراء» أعلى لسان الإحصائيات — طلب علي ٢٥ ديسمبر ٢٠٢٦: أين
 * نخسر الناس بين التسجيل والدفع، ومن حاول ولم يكمل، ومن نفد رصيده، ومن رجع.
 *
 * يُقرأ وحده (`admin_players`): إن تعذّر بقيت بقيّة اللسان كما هي.
 */

const games = (n: number) => (n === 1 ? 'لعبة' : n === 2 ? 'لعبتان' : n <= 10 ? `${n} ألعاب` : `${n} لعبة`)
const kwd = (n: number) => Number(n).toFixed(3)

/** `at`: لحظةُ قراءة اللسان — تتبدّل مع «تحديث» فيُقرأ القسم معه. */
export function PlayersInsights({ excludeAdmins, at }: { excludeAdmins: boolean; at: string }) {
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    fetchPlayersInsights(excludeAdmins)
      .then((d) => {
        if (!live) return
        setData(d)
        setErr(null)
      })
      .catch((e) => live && setErr(e instanceof Error ? e.message : 'تعذّرت القراءة'))
    return () => {
      live = false
    }
  }, [excludeAdmins, at])

  if (err || !data)
    return (
      <Section title="اللاعبون والشراء">
        <p className={err ? 'a-err' : 'a-note'}>{err ?? '…'}</p>
      </Section>
    )

  const f = data.funnel
  const b = data.balance
  const steps: [string, number][] = [
    ['سجّل', f.accounts],
    ['لعب أوّل لعبة', f.played],
    ['كمّل لعبة', f.finished],
    ['لعب مرّة ثانية', f.again],
    ['حاول يشتري', f.tried],
    ['دفع', f.paid],
  ]

  return (
    <>
      <h2 className="ins-h2">اللاعبون والشراء</h2>
      <Section title="رحلة اللاعب" note="عدد الحسابات في كلّ خطوة، ونسبتها من كلّ المسجّلين.">
        <Bars
          keepOrder
          rows={steps.map(([label, n]) => ({
            label,
            value: n,
            display: `${n} · ${pct(n, f.accounts)}`,
            title: `${label}: ${n} من ${f.accounts} حساباً`,
          }))}
        />
      </Section>

      <Section title="الرصيد">
        <div className="a-tiles">
          <Stat n={b.out_unpaid} label="خلّص رصيده ولم يشترِ" sub="يناسبه خصم" />
          <Stat n={b.never_played} label="لم يلعب أبداً" sub="وعنده رصيد — يناسبه تذكير" />
          <Stat n={b.idle} label="انقطع" sub="عنده رصيد ولم يلعب منذ 14 يوماً" />
          <Stat n={b.active} label="يلعب" sub="عنده رصيد ولعب في آخر 14 يوماً" />
        </div>
      </Section>

      <div className="ins-grid">
        <Section title="الباقات" note="محاولات الشراء على الموقع (ماي فاتورة)، وما دُفع منها.">
          {data.packs.length === 0 ? (
            <p className="a-note">لا محاولات بعد.</p>
          ) : (
            <table className="ins-tbl">
              <thead>
                <tr>
                  <th>الباقة</th>
                  <th>محاولة</th>
                  <th>دُفعت</th>
                  <th>د.ك</th>
                </tr>
              </thead>
              <tbody>
                {data.packs.map((p) => (
                  <tr key={p.games}>
                    <td>{games(p.games)}</td>
                    <td className="num">{p.tries}</td>
                    <td className="num">{p.paid}</td>
                    <td className="num">{kwd(p.kwd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        <Section title="الرجوع حسب أسبوع التسجيل" note="«رجع» = لعب في يومٍ آخر بعد أوّل يوم لعب فيه.">
          <table className="ins-tbl">
            <thead>
              <tr>
                <th>أسبوع</th>
                <th>سجّل</th>
                <th>لعب</th>
                <th>رجع</th>
                <th>دفع</th>
              </tr>
            </thead>
            <tbody>
              {data.weeks.map((w) => (
                <tr key={w.week}>
                  <td className="num">{w.week.slice(5).replace('-', '/')}</td>
                  <td className="num">{w.accounts}</td>
                  <td className="num">{w.played}</td>
                  <td className="num">
                    {w.back} {w.played > 0 && <small>{pct(w.back, w.played)}</small>}
                  </td>
                  <td className="num">{w.paid}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Section
        title={`حاول وما كمل (${data.stuck_total})`}
        note="فتح صفحة الدفع ولم يدفع بعدها. الباقة والمبلغ لآخر محاولة."
      >
        {data.stuck.length === 0 ? (
          <p className="a-note">لا أحد.</p>
        ) : (
          <div className="ins-rows">
            {data.stuck.map((s) => (
              <div key={s.email ?? s.last} className="ins-row ins-stuck">
                <span className="ins-mail">{s.email ?? '—'}</span>
                <span>
                  {games(s.games)} · <span className="num">{kwd(s.amount)}</span>
                </span>
                <span className="num">{s.tries === 1 ? 'محاولة' : `${s.tries} محاولات`}</span>
                <span className="a-muted" title={stamp(s.last)}>
                  {day(s.last)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  )
}
