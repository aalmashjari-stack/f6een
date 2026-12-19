export const APP_STORE = 'https://apps.apple.com/app/id6840741489'
export const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.f6een.app'

/**
 * أين يودّي «افتح فطين» من صفحة الكوبون (طلب علي ١٩ ديسمبر ٢٠٢٦): من عنده التطبيق
 * (1.4 فما فوق) يفتح له، وغيره إلى متجر جهازه، والحاسوب إلى الموقع.
 *
 * - الآيفون: رابطٌ عاديّ على `app.f6een.com` يلتقطه التطبيق (Universal Link)، وإلّا
 *   حوّله الخادم إلى المتجر (`appLink.mjs`). لا `f6een://`: جُرّب في سفاري، ومن ليس
 *   عنده التطبيق — أغلب زبائن الكوبون — تظهر له «Safari cannot open the page».
 * - أندرويد: `intent:` يحمل البديل معه، فلا خطأ.
 */
export function openAppUrl(nav: { userAgent: string; maxTouchPoints: number }): string {
  if (/android/i.test(nav.userAgent)) {
    return `intent://open#Intent;scheme=f6een;package=com.f6een.app;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE)};end`
  }
  /* الآيباد يعرّف نفسه ماك، ويفضحه اللمس. */
  const ios =
    /iphone|ipad|ipod/i.test(nav.userAgent) || (/macintosh/i.test(nav.userAgent) && nav.maxTouchPoints > 1)
  return ios ? 'https://app.f6een.com/open?ios' : '/'
}
