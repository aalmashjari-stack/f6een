import { describe, expect, it } from 'vitest'
import { APP_STORE, openAppUrl, PLAY_STORE } from './storeLinks'

const at = (userAgent: string, maxTouchPoints = 0) => openAppUrl({ userAgent, maxTouchPoints })

describe('«افتح فطين» في صفحة الكوبون', () => {
  it('متجر الجهاز، والحاسوب إلى الموقع', () => {
    expect(at('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari', 5)).toBe(APP_STORE)
    expect(at('Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome Mobile', 5)).toBe(PLAY_STORE)
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari'
    expect(at(mac, 5)).toBe(APP_STORE)
    expect(at(mac)).toBe('/')
  })
})
