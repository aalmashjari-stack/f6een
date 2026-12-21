import { useCallback, useEffect, useRef, useState } from 'react'
import type { Question } from '../game/types'
import type { PreviewDevice, PreviewPhase, PreviewReply, PreviewShow } from './preview/messages'
import questionPreviewCss from './QuestionPreview.css?inline'

/** آيفون أفقيّ (التطبيق أفقيّ كلّه)، وشاشة حاسب. و`edge` حدُّ الجوال المرسوم حوله. */
const DEVICES: Record<PreviewDevice, { label: string; w: number; h: number; edge: number }> = {
  phone: { label: 'الجوال', w: 852, h: 393, edge: 12 },
  site: { label: 'الموقع', w: 1440, h: 810, edge: 0 },
}
const PHASES: Record<PreviewPhase, string> = { question: 'السؤال', reveal: 'الإجابة' }

/** السؤال كما يراه المجلس في الجولة الجماعية (طلب علي ٢١ ديسمبر ٢٠٢٦). */
export function QuestionPreview({ q, onClose }: { q: Question; onClose: () => void }) {
  const [device, setDevice] = useState<PreviewDevice>('phone')
  const [phase, setPhase] = useState<PreviewPhase>('question')
  const [ready, setReady] = useState(false)
  const [scale, setScale] = useState(0)
  const frame = useRef<HTMLIFrameElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const { w, h, edge } = DEVICES[device]

  useEffect(() => {
    const onMessage = (e: MessageEvent<PreviewReply>) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return
      if (e.data?.t === 'ready') setReady(true)
      if (e.data?.t === 'phase') setPhase(e.data.phase)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('message', onMessage)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('message', onMessage)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  useEffect(() => {
    if (!ready) return
    const msg: PreviewShow = { t: 'show', q, phase, device }
    frame.current?.contentWindow?.postMessage(msg, window.location.origin)
  }, [ready, q, phase, device])

  const measure = useCallback(() => {
    const el = stage.current
    if (el) setScale(Math.min(el.clientWidth / (w + edge * 2), el.clientHeight / (h + edge * 2), 1.6))
  }, [w, h, edge])
  useEffect(() => {
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(stage.current!)
    return () => ro.disconnect()
  }, [measure])

  return (
    <div className="qp" role="dialog" aria-modal="true" aria-label="معاينة السؤال">
      <div className="qp-bar">
        <Seg options={DEVICES} value={device} onPick={setDevice} label="الجهاز" />
        <Seg options={PHASES} value={phase} onPick={setPhase} label="الشاشة" />
        <button type="button" className="pv-x" aria-label="إغلاق" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="qp-stage" ref={stage}>
        <iframe
          ref={frame}
          className={device}
          src="./question-preview.html"
          title="شاشة السؤال"
          style={{ width: w, height: h, transform: `translate(-50%, -50%) scale(${scale})` }}
        />
      </div>
      <style>{questionPreviewCss}</style>
    </div>
  )
}

function Seg<K extends string>({
  options,
  value,
  onPick,
  label,
}: {
  options: Record<K, string | { label: string }>
  value: K
  onPick: (k: K) => void
  label: string
}) {
  return (
    <span className="qp-seg" role="group" aria-label={label}>
      {(Object.keys(options) as K[]).map((k) => {
        const o = options[k]
        return (
          <button key={k} type="button" aria-pressed={k === value} onClick={() => onPick(k)}>
            {typeof o === 'string' ? o : o.label}
          </button>
        )
      })}
    </span>
  )
}
