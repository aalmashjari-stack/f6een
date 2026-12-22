import type { Question } from '../../game/types'

export type PreviewPhase = 'question' | 'reveal'
export type PreviewDevice = 'phone' | 'site'

/** من اللوحة إلى الإطار. */
export interface PreviewShow {
  t: 'show'
  q: Question
  phase: PreviewPhase
  device: PreviewDevice
}

/** من الإطار إلى اللوحة: جهز للاستقبال، أو ضُغط زرٌّ داخله فتبدّلت الشاشة. */
export type PreviewReply = { t: 'ready' } | { t: 'phase'; phase: PreviewPhase }
