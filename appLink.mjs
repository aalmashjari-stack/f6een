/**
 * `app.f6een.com` — عنوانُ فتح التطبيق مباشرة (طلب علي ١٩ ديسمبر ٢٠٢٦، من النسخة 1.4).
 *
 * من عنده التطبيق لا يصل طلبُه إلى هنا: النظام يلتقط `/open` ويفتح التطبيق. ومن ليس
 * عنده (أو عنده نسخةٌ أقدم) يُحوَّل إلى متجر جهازه. والعنوان منفصلٌ عن f6een.com
 * لأنّ آبل لا تفتح التطبيق من رابطٍ على نطاق الصفحة نفسه.
 */
const APP_HOST = 'app.f6een.com'
const APP_STORE = 'https://apps.apple.com/app/id6840741489'
const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.f6een.app'

/* تقرؤه خوادم آبل عند تنزيل التطبيق — بلا تحويل، وبنوع JSON مع أنّه بلا لاحقة. */
const ASSOCIATION = JSON.stringify({
  applinks: {
    details: [{ appIDs: ['8P4B62L4C6.com.f6een.app'], components: [{ '/': '/open' }] }],
  },
})

/** ردُّ الطلب إن كان لهذا العنوان، وإلّا null فيكمل الخادم كعادته. */
export function appLinkReply({ host = '', url = '/', userAgent = '' }) {
  if (host.toLowerCase().replace(/:\d+$/, '') !== APP_HOST) return null
  const [path, query = ''] = url.split('?')
  if (path === '/.well-known/apple-app-site-association') {
    return {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
      body: ASSOCIATION,
    }
  }
  let to = 'https://f6een.com/'
  if (path === '/open') {
    /* الآيباد يعرّف نفسه ماك، فتقولها الصفحة: `?ios`. */
    const ios = query === 'ios' || /iphone|ipad|ipod/i.test(userAgent)
    if (/android/i.test(userAgent)) to = PLAY_STORE
    else if (ios) to = APP_STORE
  }
  return { status: 302, headers: { Location: to, 'Cache-Control': 'no-store' }, body: '' }
}
