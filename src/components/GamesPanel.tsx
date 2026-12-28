import { useEffect, useState } from 'react'
import { day } from '../lib/date'
import { fetchMyGames, replayable, type GameSummary } from '../lib/games'
import { Veil } from './SitePanels'
import gamesPanelCss from './SitePanels.GamesPanel.css?inline'

/**
 * «ألعابي» — من القائمة بجانب «شرح اللعبة» (علي ١ ديسمبر ٢٠٢٦).
 *
 * ألعاب الحساب المشتراة المكتملة من الأحدث، ولكلٍّ زرٌّ يعيدها بفئاتها وأسئلتها
 * وفرقها (`replay.ts`) مجّاناً. والمجّانيّة (هديّة التسجيل والأكواد) لا تُعرض ولا
 * نتيجتها — قرار علي ٢٨ ديسمبر ٢٠٢٦ — فالقائمة الفارغة تقول «المشتراة»: كانت
 * تقول «لا ألعاب بعد» لمن أكمل ألعاباً مجّانيّة فيظنّها ضاعت.
 */
export function GamesPanel({
  onClose,
  onReplay,
}: {
  onClose: () => void
  onReplay: (id: string) => Promise<void>
}) {
  const [games, setGames] = useState<GameSummary[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    fetchMyGames()
      /* القائمة ما يُعاد وحده: المكتملة المشتراة (علي ٢ ديسمبر ٢٠٢٦). */
      .then((g) => alive && setGames(g.filter(replayable)))
      .catch(() => alive && setErr('تعذّرت قراءة ألعابك — تحقّق من الاتصال'))
    return () => {
      alive = false
    }
  }, [])

  const again = (id: string) => {
    setBusy(id)
    setErr(null)
    onReplay(id).catch((e: unknown) => {
      setBusy(null)
      setErr(e instanceof Error && /[؀-ۿ]/.test(e.message) ? e.message : 'تعذّرت الإعادة — حاول مرّة أخرى')
    })
  }

  return (
    <Veil onClose={onClose} label="ألعابي">
      {err && <p className="gp-err">{err}</p>}
      {games === null && !err && <p className="sp-note">…</p>}
      {games !== null && games.length === 0 && (
        <p className="sp-note">هنا تظهر ألعابك المشتراة بعد ما تكتمل.</p>
      )}
      {games !== null && games.length > 0 && (
        <ul className="gp-list">
          {games.map((g) => (
            <GameRow key={g.id} game={g} busy={busy} onAgain={again} />
          ))}
        </ul>
      )}
      <style>{gamesPanelCss}</style>
    </Veil>
  )
}

const STATUS: Record<GameSummary['status'], string> = {
  open: 'لم تكتمل بعد',
  finished: 'مكتملة',
  abandoned: 'منسحبة',
}

function GameRow({
  game,
  busy,
  onAgain,
}: {
  game: GameSummary
  busy: string | null
  onAgain: (id: string) => void
}) {
  const teams = game.teams
  const top =
    teams && teams.length === 2 && teams[0].score !== teams[1].score
      ? teams[0].score > teams[1].score
        ? 0
        : 1
      : -1
  /* التعادل يُقال صراحةً: غياب اللون يحتمل «تعادلا» ويحتمل «لم تُنقَّط». */
  const tie = game.status === 'finished' && teams?.length === 2 && teams[0].score === teams[1].score

  return (
    <li className="gp-row">
      <div className="gp-main">
        <div className="gp-top">
          <span className="gp-date">{day(game.createdAt)}</span>
          <span className="gp-tag">
            {STATUS[game.status]}
            {tie ? ' · تعادل' : ''}
          </span>
        </div>
        {teams && teams.length === 2 && (
          <div className="gp-teams">
            {teams.map((t, i) => (
              <span key={i} className={'gp-team' + (i === top ? ' win' : '')}>
                {i > 0 && <span className="gp-sep">·</span>}
                <span>{t.name}</span>
                <span className="gp-score">{t.score}</span>
              </span>
            ))}
          </div>
        )}
      </div>
      {replayable(game) && (
        <button className="gp-again" disabled={busy !== null} onClick={() => onAgain(game.id)}>
          {busy === game.id ? '…' : 'العبها مرّة ثانية'}
        </button>
      )}
    </li>
  )
}
