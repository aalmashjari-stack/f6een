/** `crop`: تملأ الإطار ويُقصّ الزائد. `whole`: كاملةً، وما حولها نسخةٌ مغبَّشة منها.
    `plain`: كاملةً على أبيض — رسومٌ خلفيّتها بيضاء أصلاً، والتغبيش يلطّخها بلونها. */
export type PicFit = 'crop' | 'whole' | 'plain'

/** عرض الإطار ÷ ارتفاعه — صورة كيرت أنغل (720×1000) التي اعتمدها علي مقاساً. */
export const PIC_RATIO = 0.72

/* الأشخاص: الوجه في الوسط، فالقصّ لا يُضيع الجواب مهما عرضت الصورة. */
const PEOPLE = /^(celeb|pic-face|pic-got|big-wwe)-/
/* ما يضيع جوابُه بقصّ طرفه: علمٌ، شعار، سلعةٌ تُعرَف بشكلها، خريطةٌ، سيّارة. */
const PLAIN =
  /^(pic-(flag|club|logo|beauty|fashion)|(big-)?product|big-kw-(logo|viva|zain|malaga|lazio|karamah|esteghlal|kuwait-qadsia|qadsia-yarmouk|six-clubs|iraq-iran))\b/
const WHOLE = /^pic-(loc|car)-/

/** القصّ هو الأصل (طلب علي)؛ وتبقى كاملةً إن كان القصّ يأكل أكثر من ثلثها. */
export function picFit(src: string, width: number, height: number): PicFit {
  const name = src.split('/').pop() ?? ''
  if (PEOPLE.test(name)) return 'crop'
  if (PLAIN.test(name)) return 'plain'
  if (WHOLE.test(name)) return 'whole'
  const ratio = width / height
  const kept = Math.min(ratio / PIC_RATIO, PIC_RATIO / ratio)
  return kept >= 2 / 3 ? 'crop' : 'whole'
}
