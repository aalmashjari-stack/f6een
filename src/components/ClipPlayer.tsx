import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { isVideoClip } from '../game/clips'
import clipPlayerCss from './ClipPlayer.css?inline'

/** ارتفاعات أعمدة الموجة (نسبةً مئويّة) — رسمٌ ثابت لا تحليلٌ للصوت؛ وتمتلئ مع تقدّمه. */
const BARS = [28, 46, 70, 52, 88, 62, 40, 76, 100, 68, 44, 82, 58, 92, 64, 36, 72, 50, 84, 60, 34, 54, 30]

type Status = 'idle' | 'loading' | 'playing' | 'failed'

/**
 * مشغّل مقطع السؤال — زرٌّ واحد: شغّل، وبعده «أعد المقطع». بطاقةٌ في موضع
 * الصورة (`PicLayout`)، و`compact` زرٌّ صغير حين تأخذ صورةُ الإجابة ذلك الموضع.
 *
 * **لا يشتغل من نفسه**: المجلس صاخبٌ لحظةَ فتح الخليّة، والحكم يضغط حين يسكتون.
 * ولا يتبع زرّ كتم المؤثّرات: المقطعُ هو السؤال لا زينةٌ له.
 *
 * `onDone` عند أوّل نهايةٍ للمقطع، وعند «ابدأ الوقت» إن تعذّر تشغيله — فلا تقف
 * الجلسة على شبكةٍ مقطوعة.
 */
export function ClipPlayer({
  src,
  compact = false,
  onDone,
  replay = !onDone,
  poster,
}: {
  src: string
  compact?: boolean
  onDone?: () => void
  /** سُمع من قبل، فأوّلُ ما يُكتب «أعد المقطع». */
  replay?: boolean
  /** غلاف الفيديو قبل تشغيله. */
  poster?: string
}) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [played, setPlayed] = useState(replay)
  const [progress, setProgress] = useState(0)
  const [ratio, setRatio] = useState(16 / 9)
  const video = isVideoClip(src)

  useEffect(() => {
    const el = ref.current
    return () => el?.pause()
  }, [])

  function press() {
    const el = ref.current
    if (!el) return
    if (status === 'playing' || status === 'loading') {
      el.pause()
      setStatus('idle')
      setProgress(0)
      return
    }
    /* بعد فشل التحميل لا يعيد `play` المحاولة وحده. */
    if (el.error) el.load()
    el.currentTime = 0
    setStatus('loading')
    /* `AbortError` إيقافٌ منّا قبل أن يبدأ، لا عطل. */
    el.play().catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setStatus('failed')
    })
  }

  const media = {
    ref,
    src,
    preload: 'auto',
    onPlaying: () => setStatus('playing'),
    onWaiting: () => setStatus((s) => (s === 'playing' ? 'loading' : s)),
    /* فشلُ التحميل المسبق صامت: يُقال حين يُضغط الزرّ، وقد تعود الشبكة قبلها. */
    onError: () => setStatus((s) => (s === 'loading' || s === 'playing' ? 'failed' : s)),
    /* أربع مرّاتٍ في الثانية تكفي أعمدةً تمتلئ واحداً واحداً. */
    onTimeUpdate: () => {
      const el = ref.current
      if (el?.duration) setProgress(el.currentTime / el.duration)
    },
    onEnded: () => {
      setStatus('idle')
      setProgress(0)
      setPlayed(true)
      onDone?.()
    },
  } as const

  const busy = status === 'playing' || status === 'loading'
  const label =
    status === 'loading'
      ? 'لحظة…'
      : status === 'playing'
        ? 'أوقف المقطع'
        : status === 'failed'
          ? 'حاول مرّة ثانية'
          : played
            ? 'أعد المقطع'
            : 'شغّل المقطع'

  const icon = (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {busy ? (
        <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
      ) : played && status !== 'failed' ? (
        <path d="M12 5V1.5L6.5 6.5 12 11.5V8a5 5 0 1 1-5 5H4a8 8 0 1 0 8-8z" />
      ) : (
        <path d="M7.5 4.5v15l12.5-7.5z" />
      )}
    </svg>
  )
  const failed = status === 'failed' && (
    <div className="clip-failed" role="alert">
      تعذّر تشغيل المقطع — تأكّد من الإنترنت
      {onDone && (
        <button type="button" className="clip-skip" onClick={onDone}>
          ابدأ الوقت
        </button>
      )}
    </div>
  )

  if (compact)
    return (
      <div className="clip-mini">
        <audio {...media} />
        <button type="button" className="clip-mini-btn" onClick={press}>
          {icon}
          <span>{label}</span>
        </button>
        <style>{clipPlayerCss}</style>
      </div>
    )

  return (
    <div
      className={'clip-card ' + (video ? 'video' : 'pic-frame audio') + (busy ? ' busy' : '')}
      style={video ? ({ '--ar': ratio } as CSSProperties) : undefined}
    >
      {video ? (
        <video
          {...media}
          className="clip-video"
          poster={poster}
          playsInline
          disableRemotePlayback
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            if (v.videoWidth && v.videoHeight) setRatio(v.videoWidth / v.videoHeight)
          }}
        />
      ) : (
        <audio {...media} />
      )}
      <button type="button" className="clip-hit" onClick={press} aria-label={label}>
        <span className="clip-dot">{icon}</span>
        {!video && (
          <span className="clip-wave" dir="ltr" aria-hidden="true">
            {BARS.map((h, i) => (
              <i
                key={i}
                className={i < Math.round(progress * BARS.length) ? 'on' : undefined}
                style={{ height: h + '%' }}
              />
            ))}
          </span>
        )}
        <span className="clip-label">{label}</span>
      </button>
      {failed}
      <style>{clipPlayerCss}</style>
    </div>
  )
}
