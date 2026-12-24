import { poolByCatLevel } from './bank'
import { LEVELS } from './levels'

/**
 * كم لعبةً بقيت لهذا الحساب في الفئة على اللوح (طلب علي ٢٤ ديسمبر ٢٠٢٦).
 *
 * اللوح يأخذ من كلّ فئةٍ سؤالاً من كلّ مستوى، فسعتُها **أضيق المستويات** لا مجموع
 * الأسئلة: فئةٌ فيها مئة سهلٍ وثلاثة صعبة تُلعب ثلاثاً.
 *
 * **وما يظهر في الديربي والحق ما تلحق خارج الحسبة** (قراره في اليوم نفسه): رقمُ الفئة لا
 * ينقص إلّا بلعبها. والذاكرة لا تحفظ مرحلة السؤال، لكنّ المرحلتين لا تسحبان إلّا سهلاً
 * ومتوسطاً (`DERBY_LEVELS`) — فالصعبُ المستعمَل هو عددُ مرّات لعب الفئة على اللوح، ويصحّ
 * لمن لعب قبل هذه الشارة. ومن أدخل الصعب في المرحلتين يوماً كسر هذا الحساب.
 */
export function gamesLeft(category: string, used: ReadonlySet<string>): number {
  const played = poolByCatLevel(category, 'صعب').filter((q) => used.has(q.id)).length
  const capacity = Math.min(...LEVELS.map((level) => poolByCatLevel(category, level).length))
  return Math.max(0, capacity - played)
}

/** نصّ الشارة، بتمييز العدد العربيّ والأرقام اللاتينيّة. */
export function gamesLeftLabel(n: number): string {
  if (n <= 0) return 'خلصت'
  if (n === 1) return 'باقي لعبة'
  if (n === 2) return 'باقي لعبتين'
  return `باقي ${n} ${n % 100 >= 3 && n % 100 <= 10 ? 'ألعاب' : 'لعبة'}`
}
