import { describe, expect, it } from 'vitest'
// @ts-expect-error — وحدةُ الخادم بلا أنواع
import { appLinkReply } from '../../appLink.mjs'
import { APP_STORE, openAppUrl, PLAY_STORE } from './storeLinks'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari'
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome Mobile'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari'
const at = (userAgent: string, maxTouchPoints = 0) => openAppUrl({ userAgent, maxTouchPoints })

/** من ليس عنده التطبيق: أين يحطّ رابط الصفحة بعد تحويل الخادم؟ */
function lands(link: string, userAgent: string) {
  const u = new URL(link)
  return appLinkReply({ host: u.host, url: u.pathname + u.search, userAgent }).headers.Location
}

describe('«افتح فطين» في صفحة الكوبون', () => {
  it('الآيفون والآيباد بلا التطبيق ← App Store', () => {
    expect(lands(at(IPHONE, 5), IPHONE)).toBe(APP_STORE)
    expect(lands(at(MAC, 5), MAC)).toBe(APP_STORE)
  })
  it('أندرويد: التطبيق، وبديله Play', () => {
    const link = at(ANDROID, 5)
    expect(link).toMatch(/^intent:.*;package=com\.f6een\.app;/)
    expect(decodeURIComponent(link)).toContain(PLAY_STORE)
    expect(lands('https://app.f6een.com/open', ANDROID)).toBe(PLAY_STORE)
  })
  it('الحاسوب إلى الموقع', () => {
    expect(at(MAC)).toBe('/')
    expect(lands('https://app.f6een.com/open', MAC)).toBe('https://f6een.com/')
  })
})

describe('عنوان app.f6een.com', () => {
  it('لا يمسّ الموقع نفسه', () => {
    expect(appLinkReply({ host: 'f6een.com', url: '/open', userAgent: IPHONE })).toBeNull()
    expect(appLinkReply({})).toBeNull()
  })
  it('ملفّ آبل بلا تحويل، ويعرّف التطبيق ومسار الفتح', () => {
    const r = appLinkReply({ host: 'app.f6een.com', url: '/.well-known/apple-app-site-association' })
    expect(r.status).toBe(200)
    expect(r.headers['Content-Type']).toBe('application/json')
    const [d] = JSON.parse(r.body).applinks.details
    expect(d.appIDs).toEqual(['8P4B62L4C6.com.f6een.app'])
    expect(d.components[0]['/']).toBe(new URL(at(IPHONE, 5)).pathname)
  })
})
