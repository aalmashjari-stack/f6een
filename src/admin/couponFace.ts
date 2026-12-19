import bgUrl from '../../assets/partners/coupon-bg.jpg'
import f6eenUrl from '../../assets/f6een-logo.png'
import balooUrl from '../fonts/baloo-bhaijaan-2/BalooBhaijaan2-wght.ttf'
import { COUPON, type QrBox, qrRuns } from '../lib/couponPdf'

/** وجه الكوبون المعتمد (علي ١٩ ديسمبر ٢٠٢٦) مرسوماً على canvas — للمعاينة والمطبعة. */
export interface CouponFace {
  name: string
  logo: string | null
  gift: string
  /** 2027/02/28 */
  expires: string | null
}

const INK = '#22201C'
const ORANGE = '#E8542F'
const { w: W, h: H, bleed: B } = COUPON
/* الجهة الصفراء 500 يساراً، والكلام 1000 يميناً ومركزه 1000. */
const STUB = 500
const CX = 1000
const COL = 700

let font: Promise<unknown> | null = null
const loadFont = () =>
  (font ??= new FontFace('F6eenCoupon', `url(${balooUrl})`, { weight: '400 800' }).load().then((f) => {
    document.fonts.add(f)
  }))

async function picture(url: string): Promise<ImageBitmap> {
  /* no-store: النسخة المخزّنة من وسم img بلا ترخيص CORS، فيرفضها canvas. */
  const r = await fetch(url, url.startsWith('blob:') ? undefined : { cache: 'no-store' })
  if (!r.ok) throw new Error('تعذّر تحميل الشعار')
  return createImageBitmap(await r.blob())
}

/** يرسم الكوبون ويردّ موضع الرمز. `qr` للمعاينة؛ وملفّ المطبعة يرسم رموزه بنفسه. */
export async function drawCoupon(
  canvas: HTMLCanvasElement,
  face: CouponFace,
  opt: { scale: number; bleed: boolean; qr?: string },
): Promise<QrBox> {
  const [, bg, own, partner] = await Promise.all([
    loadFont(),
    picture(bgUrl),
    picture(f6eenUrl),
    face.logo ? picture(face.logo) : null,
  ])
  const edge = opt.bleed ? B : 0
  canvas.width = Math.round((W + edge * 2) * opt.scale)
  canvas.height = Math.round((H + edge * 2) * opt.scale)
  const c = canvas.getContext('2d')
  if (!c) throw new Error('تعذّر رسم الكوبون')
  c.scale(opt.scale, opt.scale)
  c.translate(edge, edge)
  c.imageSmoothingQuality = 'high'
  c.direction = 'rtl'
  c.textAlign = 'center'

  const setFont = (px: number, weight: number) => (c.font = `${weight} ${px}px F6eenCoupon`)
  /* خطّ الأساس داخل سطرٍ ارتفاعه lh يبدأ من top — كما يوزّعه CSS. */
  const base = (top: number, lh: number) => {
    const m = c.measureText('ف')
    return top + lh / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2
  }
  const fit = (s: string, px: number, weight: number, max: number) => {
    setFont(px, weight)
    const wide = c.measureText(s).width
    if (wide > max) setFont((px * max) / wide, weight)
  }
  const box = (x: number, y: number, w: number, h: number, r: number, line: number, fill: string) => {
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fillStyle = INK
    c.fill()
    c.beginPath()
    c.roundRect(x + line, y + line, w - line * 2, h - line * 2, r - line)
    c.fillStyle = fill
    c.fill()
  }

  c.drawImage(bg, STUB, -B, W - STUB + B, H + B * 2)

  /* ── جهة الكلام: عمودٌ موسَّط عموديّاً فوق هامشٍ سفليّ 24 ── */
  const ownW = partner ? 262 : 210
  const ownH = (ownW * own.height) / own.width
  /* المساحة واحدة لا الارتفاع: بارتفاعٍ واحد كان المربّع (برجر كنج) ثلث العريض. */
  const k = partner
    ? Math.min(
        Math.sqrt((303 * 118) / (partner.width * partner.height)),
        340 / partner.width,
        190 / partner.height,
      )
    : 0
  const pw = partner ? partner.width * k : 0
  const ph = partner ? partner.height * k : 0
  const rowH = Math.max(ownH, ph)
  const top = partner ? rowH : ownH + 26 + 54.6
  const col = top + 44 + 168 + 54 + 49.4 + 12 + 36.4
  let y = (H - 24 - col) / 2

  if (partner) {
    c.drawImage(own, CX + COL / 2 - ownW, y + (rowH - ownH) / 2, ownW, ownH)
    const px = CX - COL / 2
    const py = y + (rowH - ph) / 2
    c.save()
    c.beginPath()
    c.roundRect(px, py, pw, ph, 20)
    c.clip()
    c.drawImage(partner, px, py, pw, ph)
    c.restore()
  } else {
    c.drawImage(own, CX - ownW / 2, y, ownW, ownH)
    /* FSI/PDI: اسمٌ لاتينيّ لا يقلب السطر. */
    const from = `هدية من \u2068${face.name}\u2069`
    fit(from, 42, 700, COL)
    c.fillStyle = INK
    c.fillText(from, CX, base(y + ownH + 26, 54.6))
  }
  y += top + 44

  c.beginPath()
  c.roundRect(CX - COL / 2, y + 10, COL, 168, 26)
  c.fillStyle = INK
  c.fill()
  box(CX - COL / 2, y, COL, 168, 26, 7, ORANGE)
  setFont(112, 800)
  const giftBase = base(y + 7 + 30, 112)
  fit(face.gift, 112, 800, COL - 70)
  c.fillStyle = '#fff'
  c.fillText(face.gift, CX, giftBase)
  y += 168 + 54

  /* ثلاث قطع: العنوان برتقاليّ أثقل، فيُقاس كلٌّ بخطّه ويُرصّ من اليمين. */
  const line: [string, number, string][] = [
    ['سجّل في ', 700, INK],
    ['f6een.com', 800, ORANGE],
    [' وأضف الكود في «حسابي»', 700, INK],
  ]
  const widths = line.map(([s, wt]) => {
    setFont(38, wt)
    return c.measureText(s).width
  })
  let x = CX + widths.reduce((a, b) => a + b, 0) / 2
  const lineBase = base(y, 49.4)
  c.textAlign = 'right'
  line.forEach(([s, wt, color], i) => {
    setFont(38, wt)
    c.fillStyle = color
    c.fillText(s, x, lineBase)
    x -= widths[i]
  })
  c.textAlign = 'center'
  y += 49.4 + 12

  const small = `يُستخدم الكود مرة واحدة${face.expires ? ` · صالح حتى \u2066${face.expires}\u2069` : ''}`
  setFont(28, 600)
  c.fillStyle = INK
  c.fillText(small, CX, base(y, 36.4))

  /* ── الجهة الصفراء ── */
  c.fillStyle = '#FFCE3C'
  c.fillRect(-B, -B, STUB + B, H + B * 2)
  c.strokeStyle = INK
  c.lineWidth = 6
  c.setLineDash([12, 6])
  c.beginPath()
  c.moveTo(STUB - 3, -B)
  c.lineTo(STUB - 3, H + B)
  c.stroke()
  c.setLineDash([])

  const mid = (STUB - 6) / 2
  const qy = (H - (340 + 26 + 40.8)) / 2
  box(mid - 170, qy, 340, 340, 22, 7, '#fff')
  setFont(34, 700)
  c.fillStyle = INK
  c.fillText('امسح الرمز واحصل على الكود', mid, base(qy + 340 + 26, 40.8))

  const qrBox: QrBox = { x: mid - 163, y: qy + 7, size: 326 }
  if (opt.qr) {
    const { n, runs } = qrRuns(opt.qr)
    const s = qrBox.size / n
    /* مسارٌ واحد: مستطيلاتٌ منفصلة تترك خيوطاً بيضاء بين الصفوف. */
    c.beginPath()
    for (const [a, b, len] of runs) c.rect(qrBox.x + a * s, qrBox.y + b * s, len * s, s)
    c.fill()
  }
  return qrBox
}

/** وجه المطبعة: 600 نقطة في البوصة. */
export async function printFace(face: CouponFace) {
  const canvas = document.createElement('canvas')
  const box = await drawCoupon(canvas, face, { scale: 600 / 254, bleed: true })
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.95))
  if (!blob) throw new Error('تعذّر رسم الكوبون')
  return {
    box,
    image: {
      jpeg: new Uint8Array(await blob.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
    },
  }
}
