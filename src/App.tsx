import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { GameState, SetupInput, StoredState } from './game/session'
import {
  createSession,
  decodeState,
  notReadyMessage,
  sessionNotReady,
  encodeState,
  isStoredState,
  loadUsedIds,
  persistUsedIds,
  readScoped,
  removeScoped,
  setStorageOwner,
  storageOwner,
  writeScoped,
} from './game/session'
import { reducer, type Action } from './game/reducer'
import { useEmailConfirm, useRecoveryMode, useSession } from './lib/auth'
import { askOnLaunch, refreshPush } from './lib/push'
import {
  closeSessionDurably,
  fetchBalance,
  fetchOpenSession,
  flushPendingClose,
  pendingClose,
  saveSessionState,
  startSession,
  fetchReplaySources,
  startReplay,
} from './lib/games'
import type { ServerSession } from './lib/games'
import { pushUsedIds, syncUsedIds, touchUsedIds } from './lib/usedQuestions'
import { applyCachedBlocked, flushPendingReports, reportQuestion, syncBlocked } from './lib/questionFlags'
import { applyCachedCategories, applyCachedOverlay, syncCategories, syncOverlay } from './lib/questionOverlay'
import { AccountMenu } from './components/AccountMenu'
import { ContactPanel, RulesPanel, ShopPanel, type PayReturn } from './components/SitePanels'
import { GamesPanel } from './components/GamesPanel'
import { createReplaySession } from './game/replay'
import { reconcilePayments, takeReturnedPayment, verifyPayment } from './lib/payments'
import { onStoreTransaction, redeemUnfinished } from './lib/iap'
import { QuitGame } from './components/QuitGame'
import { CrashScreen } from './components/CrashScreen'
import { useWakeLock } from './components/useWakeLock'
import { useTapGuard } from './components/tapGuard'
import { BootHold, Splash } from './screens/Splash'
import { needsOnboard, Onboard } from './screens/Onboard'
import { loadNews, NewCategoryNews, type News } from './components/NewCategoryNews'
import { isNativeApp } from './lib/platform'
import { lockOrientation } from './lib/orientation'
import { Intro } from './screens/Intro'
import { ConfirmEmail } from './screens/ConfirmEmail'
import { ResetPassword } from './screens/ResetPassword'
import { UndoScore } from './components/UndoScore'
import { Setup } from './screens/Setup'
import { Stage1Board } from './screens/Stage1Board'
import { Stage1Letter } from './screens/Stage1Letter'
import { Stage1Charade } from './screens/Stage1Charade'
import { Stage1Question } from './screens/Stage1Question'
import { Stage1Reveal } from './screens/Stage1Reveal'
import { Interval } from './screens/Interval'
import { Stage2Selection } from './screens/Stage2Selection'
import { Stage2Question } from './screens/Stage2Question'
import { Stage2Reveal } from './screens/Stage2Reveal'
import { Stage3 } from './screens/Stage3'
import { Tiebreak } from './screens/Tiebreak'
import { Endgame } from './screens/Endgame'
import { warmQuestionImages } from './lib/preloadImages'

/* قائمة المحجوز المخزّنة تُطبَّق قبل أوّل سحب — عند تحميل الوحدة لا داخل
   أثر: `createSession` قد تُنادى في أوّل رسمة، وأثرٌ يجري بعدها يصل متأخّراً
   بسؤالٍ محجوز في الطابور. */
applyCachedBlocked()
applyCachedOverlay()
applyCachedCategories()

/* حفظ محلي واستئناف خلال ٢٤ ساعة — نافذة الاستكمال (القسم ٩).
   والمفتاح باسم الحساب (`readScoped`): لعبةُ حسابٍ لا تظهر لحسابٍ آخر على
   الجهاز نفسه. */
const SAVE_KEY = 'f6een.session'
const RESUME_WINDOW_MS = 24 * 60 * 60 * 1000

/* يُرفع كلما تغيّر شكل الحالة المحفوظة. جلسة حُفظت بنسخة أقدم تنقصها حقول
   تعتمد عليها النسخة الحالية، فاستئنافها يُسقط التطبيق في منتصف اللعب.
   الأسلم أن تُطرح ويُستأنف من الإعداد — وهذا لا يكلّف لعبة لأن الخصم عند الإنشاء. */
const SAVE_VERSION = 6

interface Saved {
  savedAt: number
  version?: number
  /** صفّ الجلسة على الخادم — الذي خُصمت له لعبة، والذي يُغلَق عند الختام. */
  sessionId?: string | null
  state: StoredState
}

function loadSaved(): { state: GameState; sessionId: string | null } | null {
  try {
    const raw = readScoped(SAVE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as Saved
    if (saved.version !== SAVE_VERSION) {
      removeScoped(SAVE_KEY)
      return null
    }
    if (Date.now() - saved.savedAt > RESUME_WINDOW_MS) {
      removeScoped(SAVE_KEY)
      return null
    }
    /* رقم النسخة يُرفع باليد وقد يُنسى — والبنية لا تُنسى. */
    if (!isStoredState(saved.state)) {
      removeScoped(SAVE_KEY)
      return null
    }
    if (saved.state.phase === 'endgame') return null
    return { state: decodeState(saved.state), sessionId: saved.sessionId ?? null }
  } catch {
    return null
  }
}

function saveSession(state: GameState | null, sessionId: string | null) {
  if (!state) {
    removeScoped(SAVE_KEY)
    return
  }
  const payload: Saved = {
    savedAt: Date.now(),
    version: SAVE_VERSION,
    sessionId,
    state: encodeState(state),
  }
  writeScoped(SAVE_KEY, JSON.stringify(payload))
}

/** تأجيل حفظ الحالة على الخادم — الحفظ المحلّي فوريّ، وهذا يلحق به. */
const SERVER_SAVE_DELAY_MS = 2500

/* **اشتراط الدخول** — أُوقف مؤقّتاً في ٢٧ أغسطس ٢٠٢٦ ثم أُعيد في اليوم نفسه.
 *
 * `false` = يُعرض التعريف ثم يمرّ اللاعب بزرّ «ابدأ» بلا حساب.
 * `true`  = لا لعب بلا حساب، كما يشترط SPEC القسم ٩ (التسجيل إجباريّ،
 *           وعليه تُعلَّق ذاكرة الأسئلة والرصيد).
 *
 * سطرٌ واحد يعيده. ولا يُحذف كود الدخول: المزوّد مضبوط ومُختبَر، والموقوف
 * هو الاشتراط لا الآليّة. ومزامنة ذاكرة الأسئلة تبقى تعمل لمن دخل فعلاً. */
const REQUIRE_LOGIN = true

/**
 * جلسةٌ من الخادم لا تصلح للاستئناف: إغلاقٌ معلَّق لم يبلغه (انقطعت الشبكة
 * عند الختام أو الانسحاب — فلقطته عنده سابقةٌ للنهاية)، أو لقطةٌ بشكلٍ
 * قديم لا يقرؤه هذا الإصدار، أو ختامٌ لم يُغلق. في الأحوال كلّها تبقى
 * «مفتوحة» عند الخادم فيردّها `start_session` في كلّ بدء ولا يبدأ اللاعب
 * لعبةً جديدة أبداً — فتُغلق بحالها ولقطتها إن كانت معلَّقة، والختامُ
 * «مكتملاً» والقديمُ «منسحباً» لأنّه لا سبيل إلى إكماله. والرصيد لا يُمسّ
 * في الأحوال كلّها: الخصم عند الإنشاء (SPEC ٣).
 */
function unresumable(row: ServerSession): { status: 'finished' | 'abandoned'; state?: StoredState } | null {
  const pending = pendingClose()
  if (pending && pending.id === row.id) return { status: pending.status, state: pending.state }
  if (!isStoredState(row.state)) return { status: 'abandoned' }
  return row.state.phase === 'endgame' ? { status: 'finished' } : null
}

export default function App() {
  /* الحالة تُقرأ من المخزن بعد أن يُعرف الحساب لا قبله (انظر أثر الإقلاع
     أدناه): المفتاح باسم الحساب، ولا حساب قبل أن تُقرأ الجلسة. */
  const [state, dispatch] = useReducer(reducer, null)
  /* الاتجاه يتبع الحالة لا الشاشة: لعبةٌ قائمة — من اللوح إلى الختام —
     أفقيّة، وما قبلها وما بعدها طوليّ (قرار علي ١٦ سبتمبر ٢٠٢٦؛ كان «كيف
     أُمسك الجهاز» فعاد الإعدادُ أفقيّاً بعد «لعبة جديدة» والجوالُ ما زال
     مائلاً — فطلبه مفروضاً). الختام مع اللعبة لا مع الإعداد: نتائجُه تُقرأ
     من آخر المجلس على الشاشة العريضة. والآيباد مستثنى في الإضافة نفسها. */
  const inGame = state !== null
  useEffect(() => {
    /* ثمّ ١١ نوفمبر ٢٠٢٦: «ابني تطبيق الايفون نفس الموقع بالضبط بالعرض» — ما
       قبل اللعبة أفقيّ أيضاً، فيرى الآيفون الهيرو والإعداد كما يراهما الموقع
       العريض. */
    lockOrientation('landscape')
    /* وفي المتصفّح: الآيباد الطوليّ يرى ما قبل اللعبة كما يراه التطبيق،
       والبوّابة تعود له من «ابدأ» (علي ٢٧ سبتمبر ٢٠٢٦: «الشكل يطلع نفس
       الموقع»). السمة تُوضع أوّلاً في index.html قبل أوّل رسم؛ والقاعدة
       في theme.css. */
    document.documentElement.toggleAttribute('data-pregame', !inGame)
  }, [inGame])
  /* صفّ الجلسة على الخادم. يُقرأ من الحفظ المحلّي كي ينجو من إغلاق المتصفّح:
     بدونه تبقى الجلسة مفتوحة على الخادم بعد أن تنتهي على الجهاز، فيردّها
     `start_session` بدل أن يبدأ لعبةً جديدة. */
  const [sessionId, setSessionId] = useState<string | null>(null)
  /* هل قُرئ المخزن لهذا الحساب؟ قبلها لا تُرسم شاشة: وإلّا ومضت شاشة الإعداد
     لحظةً قبل أن تُستأنف اللعبة المحفوظة. */
  const [booted, setBooted] = useState(false)
  const [balance, setBalance] = useState<number | null>(null)
  /* شاشة الشعار للتطبيق المثبَّت وحده — انظر `isNativeApp`. في المتصفّح
     تبدأ «منتهية»، فلا يُصيَّر الشعار أصلاً ولا يعمل مؤقّته. */
  const [splashDone, setSplashDone] = useState(!isNativeApp)
  /* تعريف أوّل فتحٍ بعد التحميل — في التطبيق وحده، ومرّةً واحدة (Onboard.tsx).
     يُقرأ قبل أن يكتب التطبيق شيئاً في المخزن. */
  const [onboard, setOnboard] = useState(() => isNativeApp && needsOnboard())
  const [introDone, setIntroDone] = useState(false)
  /* وصلت ذاكرة الأسئلة من الخادم: شارات «باقي كم لعبة» في الإعداد تُعاد قراءتها. */
  const [usedRev, setUsedRev] = useState(0)
  /* «فئة جديدة» فوق الإعداد — مرّةً واحدة في الجهاز، والمحتوى من القاعدة (NewCategoryNews.tsx). */
  const [news, setNews] = useState<News | null>(null)
  useEffect(() => {
    let live = true
    loadNews()
      .then((n) => live && setNews(n))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  /* صفحة القائمة المفتوحة خارج اللعب: شراء الألعاب · حسابي · تواصل معنا.
     واحدة في كل لحظة، وتعيش هنا لأنّ «حسابي» يحتاج الجلسة والرصيد. */
  const [navPage, setNavPage] = useState<'buy' | 'account' | 'rules' | 'games' | 'contact' | null>(null)
  const session = useSession()
  const uid = session?.user.id ?? null
  /* رابطُ الاستعادة: يُفحص نفعُه لا وجودُه — انظر `useRecoveryMode`. */
  const recovery = useRecoveryMode()
  const [recoveryDone, setRecoveryDone] = useState(false)
  /* رابطُ استعادةٍ ميّت يُكمل إلى دخول البريد لا إلى البداية (تدقيق ٥ أكتوبر L2). */
  const [deadRecoveryLink, setDeadRecoveryLink] = useState(false)
  /* رابطُ التأكيد: نجاحُه يدخل اللاعب بلا شاشة، وفشلُه وحده يُعرض. */
  const confirm = useEmailConfirm()
  const [confirmDone, setConfirmDone] = useState(false)
  const leaveSplash = useCallback(() => setSplashDone(true), [])

  useEffect(() => {
    saveSession(state, sessionId)
  }, [state, sessionId])

  /* صورُ ما سيُعرض قريباً تُطلب قبل أن تُعرض — انظر `preloadImages`: صورةُ
     إجابة السؤال القائم، والأسئلةُ الخمسة التالية في طابور «الحق ما تلحق»
     (أسئلتُه متلاحقةٌ تحت ساعةٍ لا تتوقّف). */
  const currentQuestion = state?.currentQuestion
  const s3Queue = state?.s3Queue
  const s3Pos = state?.s3Pos ?? 0
  useEffect(() => {
    warmQuestionImages([currentQuestion, ...(s3Queue?.slice(s3Pos, s3Pos + 5) ?? [])])
  }, [currentQuestion, s3Queue, s3Pos])

  /* ذاكرة الأسئلة عبر الجلسات — سجلّ مستقلّ عن لقطة الاستئناف، ولا يُمحى بانتهاء اللعبة.
     مربوط بالمجموعة وحدها لا بالحالة كلها: وإلا أُعيدت كتابة مئات المعرّفات مع كل ضغطة. */
  const used = state?.usedQuestionIds

  /* ما بلغ الخادمَ فعلاً. يمنع إعادة رفع مئات المعرّفات مع كل سؤال، ويجعل
     الرفعَ الفاشل يُعاد تلقائياً في التغيير التالي لأنّه لا يدخل هنا إلا بعد
     نجاحه. */
  const uploaded = useRef<Set<string>>(new Set())

  /* ما خُتم زمنُه على الخادم من أسئلة **هذه الجلسة** — بمفتاح الجلسة، فسؤالٌ
     عُرض في لعبةٍ ثمّ أُعيد في التالية يُختم مرّتين. */
  const touched = useRef<Set<string>>(new Set())
  const asked = state?.askedQuestionIds

  /* مزامنة أولى عند توفّر الحساب — قبل أي لعبة، فالإعداد يقرأ من التخزين
     المحلّي بعد أن يكون قد اغتنى بما عند الخادم. */
  useEffect(() => {
    if (!uid) {
      uploaded.current = new Set()
      touched.current = new Set()
      return
    }
    let alive = true
    syncUsedIds(uid)
      .then(({ merged }) => {
        if (!alive) return
        uploaded.current = merged
        setUsedRev((v) => v + 1)
      })
      .catch(() => {
        /* بلا إنترنت أو بخطأ خادم: اللعبة تكمل بذاكرتها المحلّية،
           وتُعاد المحاولة عند التشغيل القادم. */
      })
    /* وقائمة المحجوز معها — والمخزّنة منها مطبَّقة قبل هذا السطر أصلاً،
       فالفشل هنا لا يعيد سؤالاً محجوزاً إلى السحب. */
    syncBlocked().catch(() => {})
    /* وطبقة التعديلات معها — سؤالٌ صُحّح في اللوحة يصل الأجهزة هنا. */
    syncOverlay().catch(() => {})
    /* والفئات معها — تصل إلى شبكة اختيار الإعداد عبر إخطار `subscribeBank`. */
    syncCategories().catch(() => {})
    return () => {
      alive = false
    }
  }, [uid])

  useEffect(() => {
    if (!used) return
    /* اتّحادٌ لا استبدال: `used` أُخذت لحظةَ إنشاء اللعبة أو استئنافها، ومزامنةُ
       الإقلاع قد تكتب بعدها ما عند الخادم — فكان السؤال التالي يمحوه، واللعبةُ
       التالية في التشغيل نفسه تُبنى من ذاكرةٍ أقصر فتعيد ما سُمع على جهازٍ آخر.
       وترتيبُ `used` هو الأحدث فيُلحق آخراً. */
    const stored = loadUsedIds()
    persistUsedIds(new Set([...[...stored].filter((id) => !used.has(id)), ...used]))

    /* وبلا جلسة خادم لا رفع: `sessionId` يُفرَغ عند الختام، فكان كلُّ ما
       سُئل يُلمَس ثانيةً بزمنٍ واحد — ثلاثون كتابةً بلا معنى تخلط ترتيب
       «الأقدم استخداماً» على الجهاز التالي. */
    if (!uid || !sessionId) return
    const key = (id: string) => `${sessionId}:${id}`
    const shown = (asked ?? []).filter((id) => !touched.current.has(key(id)))
    const shownSet = new Set(shown)
    const fresh = [...used].filter((id) => !uploaded.current.has(id) && !shownSet.has(id))
    if (shown.length > 0) {
      touchUsedIds(uid, shown)
        .then(() => {
          for (const id of shown) {
            touched.current.add(key(id))
            uploaded.current.add(id)
          }
        })
        .catch(() => {
          /* يبقى خارج `touched` فيُعاد مع السؤال التالي. */
        })
    }
    if (fresh.length === 0) return
    pushUsedIds(uid, fresh)
      .then(() => {
        for (const id of fresh) uploaded.current.add(id)
      })
      .catch(() => {
        /* يبقى خارج `uploaded` فيُعاد رفعه مع السؤال التالي. */
      })
  }, [used, asked, uid, sessionId])

  /* ================== الرصيد والجلسة على الخادم — SPEC ٣ و٩ ================== */

  /* المرجع يُقرأ داخل نداءات غير متزامنة، فيرى الحالة لحظةَ وصول الردّ لا
     لحظةَ انطلاق الطلب — والفرق هو ما يمنع استئنافاً متأخّراً من أن يقتحم
     لعبةً بدأها اللاعب في الأثناء. */
  const stateRef = useRef(state)
  stateRef.current = state

  /* «تراجع» بعد تنقيط الجولة الجماعية (تدقيق ٥ أكتوبر M7): لقطةُ ما قبل
     `S1_SCORE`، تُعاد بـ`RESUME` إن ضُغط خلال أربع ثوانٍ (`UndoScore`). وأيُّ فعلٍ
     آخر يُسقطها — بعده لا تعود اللقطةُ «ما قبل الخطأ» بل ما قبل فعلٍ صحيح. */
  const [undoSnap, setUndoSnap] = useState<GameState | null>(null)
  const dispatchGame = useCallback((a: Action) => {
    setUndoSnap(a.t === 'S1_SCORE' ? stateRef.current : null)
    dispatch(a)
  }, [])
  const dropUndo = useCallback(() => setUndoSnap(null), [])

  /* الشاشة تبقى مستيقظة ما دامت لعبةٌ قائمة — من الإعداد إلى الختام. وستّون
     ثانية تشاورٍ بلا لمسةٍ واحدة هي بالضبط ما يُطفئ الشاشة أمام المجلس. */
  useWakeLock(state !== null)

  /* كلُّ ما يبدّل الزرَّ تحت إصبع الحكم: الطور، والسؤال المعروض، والكشف،
     وبدء المؤقّت، ودور الفريق في الحق ما تلحق. */
  useTapGuard(
    state
      ? [
          state.phase,
          state.currentQuestion?.id ?? '',
          state.s3Pos,
          state.s3Team,
          state.s3Revealed,
          state.timerEndsAt !== null,
        ].join('|')
      : null,
  )

  /**
   * الإقلاع باسم الحساب — قبل كلّ أثرٍ آخر (أثرُ تخطيطٍ فيسبق الآثار كلّها).
   *
   * يضبط صاحب المخزن ثمّ يقرأ لعبته المحفوظة. وحسابٌ يحلّ محلّ حساب ولعبةٌ
   * في الذاكرة: تُطرح قبل أن يراها الثاني — الحفظ المحلّي كان قد كُتب باسم
   * الأوّل، فلا يخسر شيئاً.
   */
  const ownerRef = useRef<string | null | undefined>(undefined)
  const resolved = session !== undefined
  useLayoutEffect(() => {
    if (!resolved) return
    const prev = ownerRef.current
    if (prev !== undefined && prev === uid) return
    ownerRef.current = uid
    setStorageOwner(uid)
    if (prev !== undefined && stateRef.current) {
      setSessionId(null)
      dispatch({ t: 'NEW_GAME' })
    }
    const saved = loadSaved()
    if (saved) {
      setSessionId(saved.sessionId)
      dispatch({ t: 'RESUME', state: saved.state })
    }
    setBooted(true)
  }, [uid, resolved])

  const refreshBalance = useCallback(() => {
    /* الحساب لحظةَ الانطلاق: ردٌّ بطيء لحسابٍ خرج كان يكتب رصيده فوق رصيد
       الذي دخل بعده (كما في `syncUsedIds`). */
    const owner = storageOwner()
    fetchBalance()
      .then((b) => {
        if (storageOwner() === owner) setBalance(b)
      })
      .catch(() => {
        /* يبقى `null` — و«غير معروف» لا يمنع البدء، القاعدة هي التي تمنع. */
      })
  }, [])

  useEffect(() => {
    if (!uid) {
      setBalance(null)
      return
    }
    refreshBalance()
  }, [uid, refreshBalance])

  /* الرجوع من صفحة ماي فاتورة: `?pay=<شراء>` يُقرأ ويُمحى من العنوان أوّلَ
     إقلاع، وتُفتح صفحة الشراء بحالته. والتحقّق ينتظر الحساب — الجلسة تُستعاد
     من التخزين بعد الإقلاع بلحظة. */
  const [payId] = useState(() => (isNativeApp ? null : takeReturnedPayment()))
  const [payReturn, setPayReturn] = useState<PayReturn | null>(payId ? 'checking' : null)
  useEffect(() => {
    if (payId) setNavPage('buy')
  }, [payId])
  useEffect(() => {
    if (!payId || !uid) return
    let alive = true
    verifyPayment(payId)
      .then((r) => {
        if (!alive) return
        setPayReturn(r)
        if (r.status === 'paid') refreshBalance()
      })
      .catch(() => alive && setPayReturn('failed'))
    return () => {
      alive = false
    }
  }, [payId, uid, refreshBalance])

  /* شراءٌ دُفع وأُغلقت صفحته قبل الرجوع يُسوّى عند الدخول — على الموقع
     والتطبيق معاً، فمن اشترى من المتصفّح يجد رصيده في الجوال. */
  useEffect(() => {
    if (!uid) return
    reconcilePayments().then((n) => {
      if (n > 0) refreshBalance()
    })
    /* وشراءُ آبل الذي دُفع ولم يُضف (انقطاعٌ بين الدفع والقاعدة)، وما يصل
       وهو مفتوح («اطلب الإذن» يوافَق عليه لاحقاً). */
    redeemUnfinished().then((n) => {
      if (n > 0) refreshBalance()
    })
    return onStoreTransaction(() => refreshBalance())
  }, [uid, refreshBalance])

  /**
   * السحب للتحديث في الإعداد (التطبيق وحده) — ما يجلبه الإقلاع، بلا إقلاع.
   *
   * المشتريات المعلّقة قبل الرصيد فيُقرأ بعدها. وما يفشل يصعد إلى القرص
   * فيقول إنّ التحديث لم يقع، وما وصل من الباقي يبقى مطبَّقاً.
   */
  const refreshAll = useCallback(async () => {
    const owner = storageOwner()
    await Promise.all([
      syncCategories(),
      syncOverlay(),
      syncBlocked(),
      loadNews().then((n) => {
        if (n) setNews(n)
      }),
      uid &&
        syncUsedIds(uid).then(({ merged }) => {
          if (storageOwner() === owner) uploaded.current = merged
        }),
      uid &&
        Promise.all([reconcilePayments(), redeemUnfinished()])
          .then(() => fetchBalance())
          .then((b) => {
            if (storageOwner() === owner) setBalance(b)
          }),
    ])
  }, [uid])

  /* استئناف جلسة مفتوحة من الخادم — للجهاز الذي لا لقطة محلّية عنده.
     الحفظ المحلّي أسبق لأنّه أحدث دائماً (يُكتب مع كل ضغطة، والخادم مؤجَّل). */
  useEffect(() => {
    if (!uid || stateRef.current) return
    let alive = true
    /* الإغلاق المعلَّق أوّلاً: لو بقي، ردّ الخادمُ جلسةً انتهت على أنّها مفتوحة.
       والبلاغات المعلَّقة بعده — الخادم يقبلها عن جلسةٍ لقطتُها كاملة. */
    flushPendingClose()
      .catch(() => {})
      .then(() => flushPendingReports())
      .catch(() => {})
      .then(() => fetchOpenSession())
      .then((row) => {
        if (!alive || !row || stateRef.current) return
        const close = unresumable(row)
        if (close) {
          /* لا تُستأنف — تُغلق فيُفتح الباب لجلسةٍ جديدة من الإعداد. */
          closeSessionDurably(row.id, close.status, close.state).catch(() => {})
          return
        }
        setSessionId(row.id)
        dispatch({ t: 'RESUME', state: decodeState(row.state) })
      })
      .catch(() => {
        /* بلا شبكة: يبدأ من الإعداد، والجلسة المفتوحة تُردّ إليه في أوّل بدء. */
      })
    return () => {
      alive = false
    }
  }, [uid])

  /* رفع لقطة الحالة مؤجَّلاً: طلبٌ لكل ضغطة حكمٍ إغراقٌ بلا فائدة، والقيمة
     كلّها في آخر لقطة لا في تسلسلها. */
  useEffect(() => {
    if (!sessionId || !state || !uid) return
    const snapshot = state
    const t = setTimeout(() => {
      saveSessionState(sessionId, encodeState(snapshot)).catch(() => {
        /* المحلّي هو الأساس — واللقطة التالية تحمل ما فات هذه. */
      })
    }, SERVER_SAVE_DELAY_MS)
    return () => clearTimeout(t)
  }, [state, sessionId, uid])

  /* الختام يُغلق الجلسة — وبه وحده يستطيع الحساب بدء لعبةٍ بعدها. */
  const closedId = useRef<string | null>(null)
  useEffect(() => {
    if (!sessionId || state?.phase !== 'endgame') return
    const id = sessionId
    setSessionId(null)
    closedId.current = id
    closeSessionDurably(id, 'finished', encodeState(state)).catch(() => {
      /* بقيت معلَّقة محلّياً: تُعاد عند الإقلاع القادم، ولا تُستأنف قبلها. */
    })
  }, [state, sessionId])

  /* إذن الإشعارات عند أوّل فتحٍ للتطبيق (طلب علي ٤ ديسمبر ٢٠٢٦؛ كان بعد أوّل
     لعبةٍ كاملة). مرّةً واحدة في عمر التطبيق (push.ts)، وبعد لحظة كي تظهر
     الشاشة الأولى خلف نافذة النظام، وفي أوّل فتحٍ بعد بطاقات التعريف. والرمز يُسجَّل للحساب حين يدخل (refreshPush). */
  useEffect(() => {
    /* في أوّل فتح ينتظر الطلبُ نهايةَ التعريف، فلا تغطّي نافذةُ النظام بطاقاته. */
    if (onboard) return
    const t = window.setTimeout(() => void askOnLaunch().catch(() => {}), 1200)
    return () => window.clearTimeout(t)
  }, [onboard])

  /* بعد الدخول: إن كان الإذن ممنوحاً يُجدَّد تسجيل الجهاز لهذا الحساب. */
  useEffect(() => {
    if (uid) void refreshPush().catch(() => {})
  }, [uid])

  /**
   * البلاغ يُرفع إلى القاعدة فيُحجز السؤال عن الجميع حتى يراجعه المدير.
   *
   * المرجع يمنع الإرسال مرّتين: الحالة تُرسَم مرّات، والقائمة تُقرأ كاملة في
   * كل مرّة. وفشل الشبكة يُبتلع — البلاغ في صندوقٍ صادر يُعاد عند الإقلاع
   * (`flushPendingReports`)، والحجز المحلّي وقع في لحظة الضغطة.
   */
  const sent = useRef(new Set<string>())
  useEffect(() => {
    if (!uid || !state) return
    for (const id of state.reportedQuestionIds) {
      if (sent.current.has(id)) continue
      sent.current.add(id)
      reportQuestion(id, sessionId ?? closedId.current).catch(() => {
        sent.current.delete(id)
      })
    }
  }, [state, uid, sessionId])

  /**
   * البلاغات تقع **بعد** الإغلاق — زرّ التبليغ في شاشة الختام نفسها.
   *
   * ولحظة الإغلاق تُفرغ `sessionId`، فحفظُ الحالة المؤجَّل لا يعمل بعدها
   * ولا يصل بلاغٌ إلى القاعدة أبداً. هذا الأثر يكتب اللقطة على الجلسة
   * المغلقة (سياسة «التعديل لصاحبها» لا تشترط أن تكون مفتوحة)، فيقرأها
   * `admin_reports` في اللوحة.
   */
  const reported = state?.reportedQuestionIds.length ?? 0
  useEffect(() => {
    if (!closedId.current || reported === 0 || !state) return
    saveSessionState(closedId.current, encodeState(state)).catch(() => {})
    /* العدد وحده هو المحرّك: كل بلاغ يزيده، وتغيّرات الحالة الأخرى بعد
       الختام لا شيء منها يستحقّ طلباً. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reported])

  /**
   * بدء اللعبة — نقطة الخصم الوحيدة.
   *
   * الحالة تُبنى هنا ثمّ تُرسل، لأنّ `start_session` قد يردّ جلسةً مفتوحة
   * سابقةً بدل التي أُرسلت (نافذة الاستكمال) — فما يُعتمد هو ما رجع لا ما ذهب.
   *
   * والخطأ يُترك يصعد إلى شاشة الإعداد: هي صاحبة الزرّ، وهي التي تعرض
   * «انتهى رصيدك» في مكانه.
   */
  const begin = useCallback(
    async (input: SetupInput) => {
      /* **قبل الخصم لا بعده.** الخصم عند الإنشاء ولا يُردّ (SPEC ٣)، وفئةٌ
         خرجت من الصالحة بين رسم الشبكة والضغط تكلّف اللاعب لعبةً كاملة. */
      const notReady = sessionNotReady(input)
      if (notReady) throw new Error(notReadyMessage(notReady))

      const fresh = createSession(input)
      /* بلا حساب لا خصم ولا جلسة خادم — مسار `REQUIRE_LOGIN = false` وحده. */
      if (!uid) {
        dispatch({ t: 'RESUME', state: fresh })
        return
      }
      let row = await startSession(encodeState(fresh))
      const close = unresumable(row)
      if (close) {
        /* جلسةٌ مفتوحة لا تصلح للاستئناف حالت دون الإنشاء: تُغلق ويُعاد
           الطلب مرّةً واحدة — فيُنشئ الخادم الجديدة ويخصم لها. */
        await closeSessionDurably(row.id, close.status, close.state)
        row = await startSession(encodeState(fresh))
        if (unresumable(row)) throw new Error('bad_session')
      }
      setSessionId(row.id)
      dispatch({ t: 'RESUME', state: decodeState(row.state) })
      refreshBalance()
    },
    [uid, refreshBalance],
  )

  /**
   * إعادة لعبةٍ مشتراة — مجّاناً، بفرقها وفئاتها وأسئلتها (علي ١ ديسمبر ٢٠٢٦).
   *
   * تُقرأ لقطات اللعبة وإعاداتها، ويُبنى منها السيناريو (`replay.ts`)، ثمّ
   * `start_replay` تُنشئ الجلسة بلا خصم. وكالبدء: ما يُعتمد ما رجع — جلسةٌ
   * مفتوحة سابقة تُستأنف بدل الإعادة.
   */
  const replay = useCallback(async (sourceId: string) => {
    const fresh = createReplaySession(sourceId, await fetchReplaySources(sourceId))
    let row = await startReplay(sourceId, encodeState(fresh))
    const close = unresumable(row)
    if (close) {
      await closeSessionDurably(row.id, close.status, close.state)
      row = await startReplay(sourceId, encodeState(fresh))
      if (unresumable(row)) throw new Error('bad_session')
    }
    setNavPage(null)
    setSessionId(row.id)
    dispatch({ t: 'RESUME', state: decodeState(row.state) })
  }, [])

  /* الانسحاب يُغلق الجلسة ولا يُعيد الرصيد — «الخصم عند الإنشاء لا عند
     الإتمام» (SPEC ٣). ولو بقيت مفتوحة لعاد إليها أوّل بدءٍ بعدها، فوجد
     اللاعب لعبةً هجرها تُفرض عليه. */
  const quit = useCallback(() => {
    if (sessionId) {
      const snapshot = stateRef.current
      closeSessionDurably(sessionId, 'abandoned', snapshot ? encodeState(snapshot) : undefined).catch(
        () => {},
      )
      setSessionId(null)
    }
    closedId.current = null
    dispatch({ t: 'NEW_GAME' })
  }, [sessionId])

  /* الانتظار قبل أوّل شاشة له سببان لا واحد:
     ١. **التعريف** — الشعار. للتطبيق المثبَّت وحده: يقلع من الصفر في كل مرّة،
        فيعرّف بنفسه. والموقع لا يحتاجه — صاحبه جاء من رابطٍ يعرفه، وشعارُ
        التعريف في الموقع ضريبةٌ على كل فتح بلا مقابل (قرار علي).
     ٢. **قراءة الجلسة** من المخزن، وليست فوريّة — وبدون انتظارها تومض شاشة
        الدخول لحظةً أمام لاعبٍ مسجَّل أصلاً.
     الأول اختياريّ بالمنصّة، والثاني لازمٌ في الاثنين. فحين لا شعار، يُنتظر
     بسطحٍ صامت بلون الهويّة: لا وميض ولا علامة تحميل تُقلق قبل أن يلزم. */
  /* شاشةُ تعيين الكلمة تسبق كلَّ شيء بعد الإقلاع: من فتح رابط الاستعادة جاء
     لهذا، وتركُه على شاشة الإعداد يضيّع الرابط — وصلاحيتُه محدودة. */
  /* رابطُ تأكيد الحساب — بعد الاستعادة في الترتيب ولا يجتمعان: لكلِّ رسالةٍ
     معاملُها. والنجاح يمرّ من هنا صامتاً إلى اللعبة بجلسةٍ مفتوحة. */
  if (confirm !== 'off' && !confirmDone) {
    if (confirm === 'checking') return <BootHold />
    if (confirm === 'failed')
      return (
        <ConfirmEmail
          onDone={() => {
            setConfirmDone(true)
            window.history.replaceState(null, '', window.location.pathname)
            document.documentElement.removeAttribute('data-portrait-ok')
          }}
        />
      )
  }

  if (recovery !== 'off' && !recoveryDone) {
    /* ريثما يُتحقَّق من الرابط: سطحٌ صامت لا شاشةُ دخولٍ تومض ثمّ تُستبدل. */
    if (recovery === 'checking') return <BootHold />
    return (
      <ResetPassword
        failed={recovery === 'failed'}
        onDone={() => {
          setRecoveryDone(true)
          if (recovery === 'failed') setDeadRecoveryLink(true)
          /* المعامل يُمسح من العنوان فلا تعود الشاشة بإعادة تحميل. ومن جاء
             برابطٍ ميّت يقع بعدها على شاشة الدخول، وفيها «نسيت كلمة المرور». */
          window.history.replaceState(null, '', window.location.pathname)
          /* وبوّابةُ الاتجاه تعود: الاستثناء لشاشة كلمة السرّ وحدها، وما
             بعدها لعبةٌ لا تُعرض طولية. */
          document.documentElement.removeAttribute('data-portrait-ok')
        }}
      />
    )
  }

  if (onboard) {
    return (
      <Onboard
        onDone={() => {
          setOnboard(false)
          setSplashDone(true)
        }}
      />
    )
  }

  if (!splashDone || session === undefined || !booted) {
    return isNativeApp ? <Splash onDone={leaveSplash} /> : <BootHold />
  }

  /* التعريف يُعرض لمن لا جلسة له. وحين يكون الدخول موقوفاً يمرّ منه بزرّ
     «ابدأ» بدل المزوّدين — انظر REQUIRE_LOGIN أعلاه. */
  if (!session && !introDone) {
    return (
      <Intro onDone={REQUIRE_LOGIN ? undefined : () => setIntroDone(true)} emailSignin={deadRecoveryLink} />
    )
  }

  if (!state) {
    return (
      <>
        <Setup
          onStart={begin}
          balance={balance}
          onNav={setNavPage}
          onRefresh={isNativeApp ? refreshAll : undefined}
          usedRev={usedRev}
        />
        {news && <NewCategoryNews news={news} onClose={() => setNews(null)} />}
        {/* خارج اللعب فقط — لا إدارة حساب فوق سؤال مؤقّت. والفتح بيد
            قائمة الرأس في شاشة الإعداد. */}
        {session && (
          <AccountMenu
            session={session}
            balance={balance}
            onBalance={setBalance}
            open={navPage === 'account'}
            onClose={() => setNavPage(null)}
          />
        )}
        {navPage === 'buy' && (
          <ShopPanel
            onClose={() => {
              setNavPage(null)
              setPayReturn(null)
            }}
            signedIn={!!uid}
            onSignIn={() => setNavPage('account')}
            returned={payReturn}
            onPaid={refreshBalance}
          />
        )}
        {navPage === 'rules' && <RulesPanel onClose={() => setNavPage(null)} />}
        {navPage === 'games' && uid && <GamesPanel onClose={() => setNavPage(null)} onReplay={replay} />}
        {navPage === 'contact' && (
          <ContactPanel onClose={() => setNavPage(null)} email={session?.user.email ?? undefined} />
        )}
      </>
    )
  }

  /* الشاشة تُحسب ثم تُغلَّف: زرّ الخروج يجب أن يظهر فوق كل شاشة لعب، ووضعه
     هنا يجعله مكاناً واحداً بدل تمريره إلى تسع شاشات. */
  const screen = (() => {
    switch (state.phase) {
      case 'stage1-board':
        return <Stage1Board state={state} dispatch={dispatchGame} />
      case 'stage1-letter':
        return <Stage1Letter state={state} dispatch={dispatchGame} />
      case 'stage1-charade':
        return <Stage1Charade state={state} dispatch={dispatchGame} />
      case 'stage1-question':
        return <Stage1Question state={state} dispatch={dispatchGame} />
      case 'stage1-reveal':
        return <Stage1Reveal state={state} dispatch={dispatchGame} />
      case 'interval':
        return <Interval state={state} dispatch={dispatchGame} />
      case 'stage2-selection':
        return <Stage2Selection state={state} dispatch={dispatchGame} />
      case 'stage2-question':
        return <Stage2Question state={state} dispatch={dispatchGame} />
      case 'stage2-reveal':
        return <Stage2Reveal state={state} dispatch={dispatchGame} />
      case 'stage3-play':
        return <Stage3 state={state} dispatch={dispatchGame} />
      case 'tiebreak':
        return <Tiebreak state={state} dispatch={dispatchGame} />
      case 'endgame':
        return <Endgame state={state} dispatch={dispatchGame} balance={balance} />
      default:
        return <Setup onStart={begin} balance={balance} />
    }
  })()

  return (
    <>
      {/* شاشةُ اللعب تحت شبكة أمان: خطأٌ في الرسم يُعرض بزرّين بدل جذرٍ فارغ. */}
      <CrashScreen onNewGame={quit} charged={sessionId !== null}>
        {screen}
      </CrashScreen>
      {/* الختام فيه «لعبة جديدة» أصلاً، فلا يُزاحَم بزرٍّ ثانٍ يفعل الشيء نفسه. */}
      {state.phase !== 'endgame' && <QuitGame onQuit={quit} charged={sessionId !== null} />}
      {undoSnap && (
        <UndoScore
          onUndo={() => {
            dispatch({ t: 'RESUME', state: undoSnap })
            setUndoSnap(null)
          }}
          onExpire={dropUndo}
        />
      )}
    </>
  )
}
