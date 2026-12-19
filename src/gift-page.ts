import { giftDay, giftLabel, readGiftLink } from './lib/giftLink'
import { fillGiftPage, type GiftView } from './lib/giftPage'
import { openAppUrl } from './lib/storeLinks'

/**
 * صفحة الكوبون (`gift.html`): تعرض كود الرابط وتنسخه — بلا React ولا عميل القاعدة.
 *
 * الكود يظهر فوراً من الرابط، والشركة وهديّتها تلحقان من القاعدة. فإن تعذّر الطلب
 * بقي ما جاء الزبون لأجله: كودُه وخطواتُه.
 */
interface Partner {
  name: string
  logo: string | null
  games: number | null
  percent: number | null
  expires_at: string | null
}

async function loadPartner(prefix: string, tag: string | null): Promise<Partner | null> {
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/rpc/gift_page`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ p_prefix: prefix, p_tag: tag }),
  })
  return r.ok ? ((await r.json()) as Partner | null) : null
}

async function show() {
  const hash = location.hash
  const link = readGiftLink(hash)
  if (!link) return fillGiftPage(document, null)
  const bare: GiftView = { code: link.code, name: null, logo: null, gift: null, expires: null }
  fillGiftPage(document, bare)

  const p = await loadPartner(link.prefix, link.tag).catch(() => null)
  if (!p || location.hash !== hash) return
  const known = p.games !== null || p.percent !== null
  fillGiftPage(document, {
    ...bare,
    name: p.name,
    logo: p.logo,
    gift: known ? giftLabel(p) : null,
    expires: p.expires_at ? giftDay(p.expires_at) : null,
  })
}

const copy = document.getElementById('copy') as HTMLButtonElement
copy.addEventListener('click', async () => {
  const code = document.getElementById('code') as HTMLElement
  try {
    await navigator.clipboard.writeText(code.textContent ?? '')
    copy.textContent = 'تم نسخ الكود ✓'
  } catch {
    /* متصفّحٌ داخل تطبيقٍ قد يمنع النسخ: يُظلَّل الكود لينسخه بيده. */
    getSelection()?.selectAllChildren(code)
    copy.textContent = 'اضغط على الكود مطوّلاً ثم انسخه'
  }
})

for (const a of document.querySelectorAll<HTMLAnchorElement>('a.go')) a.href = openAppUrl(navigator)

addEventListener('hashchange', () => void show())
void show()
