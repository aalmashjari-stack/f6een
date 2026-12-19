/** ما يُعرض للزبون عن الكوبون — في الصفحة ومعاينتها والكوبون المطبوع. */
export interface GiftView {
  code: string
  name: string | null
  logo: string | null
  gift: string | null
  /** 2027/02/28 */
  expires: string | null
}

/**
 * يملأ `gift.html`. تستعمله الصفحة نفسها ومعاينةُ اللوحة (إطارٌ فيه الملفّ نفسه)،
 * فما يراه علي قبل الحفظ هو ما يراه الزبون.
 */
export function fillGiftPage(doc: Document, v: GiftView | null): void {
  const el = <T extends HTMLElement>(id: string) => doc.getElementById(id) as T
  const text = (id: string, s: string | null | undefined) => {
    el(id).textContent = s ?? ''
    el(id).hidden = !s
  }
  el('ok').hidden = !v
  el('bad').hidden = !!v

  const logo = el<HTMLImageElement>('partner')
  logo.hidden = !v?.logo
  if (v?.logo) {
    if (logo.getAttribute('src') !== v.logo) logo.src = v.logo
    logo.alt = v.name ?? ''
  }
  /* بلا شعار: اسم الشركة مكانه. */
  text('pname', v?.logo ? null : v?.name)
  text('gift', v?.gift)
  el('until').hidden = !v?.expires
  el('day').textContent = v?.expires ?? ''
  if (!v) return
  el('code').textContent = v.code
  el('code').style.setProperty('--n', String(v.code.length))
}
