import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
/* ملفّات اللعبة نفسها وبترتيب `src/main.tsx` — الترتيب يحسم التعادل بين السمات. */
import '../../fonts/cairo.css'
import '../../fonts/baloo.css'
import '../../fonts/brand.css'
import '../../theme.css'
import '../../showtime.css'
import '../../skins/neo.css'
import '../../skins/blocks.css'
import './frame.css'
import { PreviewFrame } from './PreviewFrame'

/* المؤقّت يدقّ في آخر خمس ثوانٍ، والمعاينة صامتة. ليس `setMuted`: ذاك يحفظ الكتم
   فيُسكت اللعبة نفسها على هذا الجهاز. ومقطعُ السؤال لا يمرّ من هنا فيبقى مسموعاً. */
Object.defineProperty(window, 'AudioContext', { value: undefined })
Object.defineProperty(window, 'webkitAudioContext', { value: undefined })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PreviewFrame />
  </StrictMode>,
)
