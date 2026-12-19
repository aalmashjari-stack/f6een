import { readGiftLink } from './lib/giftLink'

/** صفحة الكوبون (`gift.html`): تعرض كود الرابط وتنسخه — بلا React ولا قاعدة. */
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

function show() {
  const link = readGiftLink(location.hash)
  el('ok').hidden = !link
  el('bad').hidden = !!link
  const logo = el<HTMLImageElement>('partner')
  logo.hidden = !link?.partner
  el('gift').hidden = !link?.partner
  if (!link) return
  el('code').textContent = link.code
  el('code').style.setProperty('--n', String(link.code.length))
  if (link.partner) {
    logo.src = link.partner.logo
    logo.alt = link.partner.name
    el('gift').textContent = link.partner.gift
  }
}

const copy = el<HTMLButtonElement>('copy')
copy.addEventListener('click', async () => {
  const code = el('code')
  try {
    await navigator.clipboard.writeText(code.textContent ?? '')
    copy.textContent = 'تم نسخ الكود ✓'
  } catch {
    /* متصفّحٌ داخل تطبيقٍ قد يمنع النسخ: يُظلَّل الكود لينسخه بيده. */
    getSelection()?.selectAllChildren(code)
    copy.textContent = 'اضغط على الكود مطوّلاً ثم انسخه'
  }
})

addEventListener('hashchange', show)
show()
