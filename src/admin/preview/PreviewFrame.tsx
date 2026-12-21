import { useEffect, useState } from 'react'
import { type Action, reducer } from '../../game/reducer'
import { type GameState, STAGE1_CONSULT_MS } from '../../game/session'
import type { Question } from '../../game/types'
import { QuitGame } from '../../components/QuitGame'
import { Stage1Question } from '../../screens/Stage1Question'
import { Stage1Reveal } from '../../screens/Stage1Reveal'
import type { PreviewReply, PreviewShow } from './messages'

/** جلسةٌ بقدر ما تقرؤه الشاشتان: فريقان وسؤالٌ واحد. */
function previewState(q: Question, phase: PreviewShow['phase']): GameState {
  return {
    phase: phase === 'question' ? 'stage1-question' : 'stage1-reveal',
    teams: [
      { id: 0, name: 'الفريق الأول', players: [], score: 50 },
      { id: 1, name: 'الفريق الثاني', players: [], score: 30 },
    ],
    startingTeam: 0,
    s1Index: 0,
    s1Cell: { category: q.category, level: q.level },
    currentCategory: q.category,
    currentQuestion: q,
    timerEndsAt: phase === 'question' && !q.clip ? Date.now() + STAGE1_CONSULT_MS : null,
  } as unknown as GameState
}

const tell = (m: PreviewReply) => window.parent.postMessage(m, window.location.origin)

export function PreviewFrame() {
  const [state, setState] = useState<GameState | null>(null)

  useEffect(() => {
    const onMessage = (e: MessageEvent<PreviewShow>) => {
      if (e.origin !== window.location.origin || e.source !== window.parent || e.data?.t !== 'show') return
      const { q, phase, device } = e.data
      document.documentElement.dataset.device = device
      setState((s) => {
        /* تبديل الجهاز وحده لا يعيد المؤقّت ولا المقطع. */
        const same = s?.currentQuestion?.id === q.id && s.phase === `stage1-${phase}`
        return same ? s : previewState(q, phase)
      })
    }
    window.addEventListener('message', onMessage)
    tell({ t: 'ready' })
    return () => window.removeEventListener('message', onMessage)
  }, [])

  if (!state) return null

  function dispatch(a: Action) {
    /* التنقيط آخرُ ما في السؤال: بعده يعود من أوّله. */
    if (a.t === 'S1_SCORE') {
      setState(previewState(state!.currentQuestion!, 'question'))
      tell({ t: 'phase', phase: 'question' })
      return
    }
    setState((s) => reducer(s, a))
    if (a.t === 'S1_TO_REVEAL') tell({ t: 'phase', phase: 'reveal' })
  }

  return (
    <>
      {state.phase === 'stage1-reveal' ? (
        <Stage1Reveal state={state} dispatch={dispatch} />
      ) : (
        <Stage1Question state={state} dispatch={dispatch} />
      )}
      <QuitGame onQuit={() => {}} />
    </>
  )
}
