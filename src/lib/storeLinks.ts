export const APP_STORE = 'https://apps.apple.com/app/id6840741489'
export const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.f6een.app'

/**
 * أين يودّي «افتح فطين» من صفحة الكوبون: صفحة التطبيق في متجر الجهاز — فيها «فتح»
 * لمن نزّله و«تحميل» لمن لم ينزّله (طلب علي ١٩ ديسمبر ٢٠٢٦). والحاسوب إلى الموقع.
 *
 * لا رابط `scheme://` يفتح التطبيق مباشرة: جُرّب في سفاري، ومن ليس عنده التطبيق —
 * وهو أغلب زبائن الكوبون — تظهر له «Safari cannot open the page».
 */
export function openAppUrl(nav: { userAgent: string; maxTouchPoints: number }): string {
  if (/android/i.test(nav.userAgent)) return PLAY_STORE
  /* الآيباد يعرّف نفسه ماك، ويفضحه اللمس. */
  if (/iphone|ipad|ipod/i.test(nav.userAgent)) return APP_STORE
  if (/macintosh/i.test(nav.userAgent) && nav.maxTouchPoints > 1) return APP_STORE
  return '/'
}
