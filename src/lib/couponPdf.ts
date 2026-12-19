import { strToU8, zlibSync } from 'fflate'
import qrcode from 'qrcode-generator'

/**
 * ملفّ المطبعة: كوبونٌ في كلّ صفحة (150×70 مم، وحوله 3 مم زيادة قصّ).
 *
 * الكوبونات لا تختلف إلّا برمز QR. فالتصميم صورةٌ **واحدة** في الملفّ تستعملها كلُّ
 * الصفحات، والرمز وحده يُرسم خطوطاً فوقها: ألفا كوبون بحجم كوبون، وحوافُّ الرمز
 * حادّة مهما كبّرت المطبعة. ولهذا يُكتب الملفّ بيدنا: الطباعة من المتصفّح تتجاهل
 * مقاس الصفحة في سفاري.
 */

/** وحدة التصميم: 10 نقاط = 1 مم. */
export const COUPON = { w: 1500, h: 700, bleed: 30 }
/** مربّع الرمز بهامشه الأبيض، من زاوية الكوبون اليسرى العليا. */
export interface QrBox {
  x: number
  y: number
  size: number
}

/** هامشٌ أبيض حول الرمز بعدد مربّعاته. */
const QUIET = 3

export function qrRuns(text: string): { n: number; runs: [x: number, y: number, w: number][] } {
  const q = qrcode(0, 'M')
  q.addData(text)
  q.make()
  const n = q.getModuleCount()
  const runs: [number, number, number][] = []
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!q.isDark(y, x)) continue
      const from = x
      while (x < n && q.isDark(y, x)) x++
      runs.push([from + QUIET, y + QUIET, x - from])
    }
  return { n: n + QUIET * 2, runs }
}

const PT = 72 / 25.4 / 10 /* نقطة تصميم ← نقطة PDF */
const num = (v: number) => String(Math.round(v * 1e4) / 1e4)

/** `face` صورة JPEG للكوبون كاملاً بزيادة القصّ، بلا مربّعات الرمز. */
export function couponPdf(
  face: { jpeg: Uint8Array; width: number; height: number },
  box: QrBox,
  urls: string[],
): Uint8Array {
  const { w, h, bleed } = COUPON
  const W = (w + bleed * 2) * PT
  const H = (h + bleed * 2) * PT
  const parts: Uint8Array[] = []
  const at: number[] = []
  let size = 0
  const put = (b: Uint8Array) => {
    parts.push(b)
    size += b.length
  }
  const obj = (id: number, dict: string, stream?: Uint8Array) => {
    at[id] = size
    put(strToU8(`${id} 0 obj\n${dict}\n`))
    if (stream) {
      put(strToU8('stream\n'))
      put(stream)
      put(strToU8('\nendstream\n'))
    }
    put(strToU8('endobj\n'))
  }

  put(strToU8('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n', true))
  obj(1, '<</Type/Catalog/Pages 2 0 R>>')
  const inset = [bleed * PT, bleed * PT, W - bleed * PT, H - bleed * PT].map(num).join(' ')
  obj(
    2,
    `<</Type/Pages/Count ${urls.length}/Kids[${urls.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}]` +
      `/MediaBox[0 0 ${num(W)} ${num(H)}]/Resources<</XObject<</F 3 0 R>>>>>>`,
  )
  obj(
    3,
    `<</Type/XObject/Subtype/Image/Width ${face.width}/Height ${face.height}` +
      `/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${face.jpeg.length}>>`,
    face.jpeg,
  )
  urls.forEach((url, i) => {
    const { n, runs } = qrRuns(url)
    const s = (box.size / n) * PT
    const x = (bleed + box.x) * PT
    const y = H - (bleed + box.y) * PT
    const body = zlibSync(
      strToU8(
        `q ${num(W)} 0 0 ${num(H)} 0 0 cm /F Do Q\n` +
          /* ‎#22201C‎ حبر الكوبون نفسه */
          `q ${s.toFixed(6)} 0 0 ${(-s).toFixed(6)} ${num(x)} ${num(y)} cm 0.1333 0.1255 0.1098 rg\n` +
          runs.map(([a, b, c]) => `${a} ${b} ${c} 1 re`).join('\n') +
          '\nf Q',
      ),
    )
    /* TrimBox: أين تقصّ المطبعة — داخل زيادة القصّ. */
    obj(
      4 + i * 2,
      `<</Type/Page/Parent 2 0 R/TrimBox[${inset}]/BleedBox[0 0 ${num(W)} ${num(H)}]/Contents ${5 + i * 2} 0 R>>`,
    )
    obj(5 + i * 2, `<</Filter/FlateDecode/Length ${body.length}>>`, body)
  })

  const start = size
  put(
    strToU8(
      `xref\n0 ${at.length}\n0000000000 65535 f \n` +
        at
          .slice(1)
          .map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)
          .join('') +
        `trailer\n<</Size ${at.length}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF\n`,
    ),
  )
  const out = new Uint8Array(size)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}
