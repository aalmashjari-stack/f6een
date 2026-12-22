import type { Question } from '../game/types'
import { revealPic } from './AnswerFace'
import { ClipPlayer } from './ClipPlayer'

/** فيديو الإجابة في موضع صورتها (طلب علي ٢٢ ديسمبر ٢٠٢٦)، والصورةُ إن وُجدت غلافُه.
    يُشغَّل بضغطة كمقطع السؤال. و«الحق ما تلحق» لا تعرضه: ساعتُها لا تقف. */
export function answerVideo(q: Question) {
  if (!q.answerClip) return undefined
  return (
    <ClipPlayer key={q.id + '-answer'} src={q.answerClip} replay={false} poster={revealPic(q) ?? undefined} />
  )
}
