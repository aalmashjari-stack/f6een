import { createClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import { finishRecovery, openRecovery } from './recoverySession'

/** عميلا Supabase الحقيقيّان على خادمِ دخولٍ مزيّف — فيُرى أيُّ جلسةٍ تُحفظ فعلاً. */
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const token = (sub: string) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`
const user = (id: string) => ({ id, email: `${id}@example.com`, aud: 'authenticated' })
const session = (id: string) => ({
  access_token: token(id),
  refresh_token: `r-${id}`,
  token_type: 'bearer',
  expires_in: 3600,
  user: user(id),
})

let rejectPassword = false
const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input)
  const json = (body: object, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  if (url.includes('/verify')) {
    const good = String(init?.body).includes('good')
    return good ? json(session('other')) : json({ code: 'otp_expired', msg: 'expired' }, 403)
  }
  if (url.includes('/user')) {
    if (init?.method === 'PUT' && rejectPassword) return json({ code: 'weak_password', msg: 'weak' }, 422)
    const jwt = new Headers(init?.headers).get('Authorization')!.split('.')[1]
    return json(user(JSON.parse(Buffer.from(jwt, 'base64url').toString()).sub))
  }
  return json({}, 404)
}

let n = 0
const client = () =>
  createClient('https://auth.test', 'key', {
    global: { fetch: fakeFetch },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: `t${++n}`,
    },
  })
const who = async (c: ReturnType<typeof client>) => (await c.auth.getSession()).data.session?.user.id ?? null

let main: ReturnType<typeof client>
let temp: ReturnType<typeof client>

beforeEach(async () => {
  rejectPassword = false
  main = client()
  temp = client()
  const { access_token, refresh_token } = session('me')
  await main.auth.setSession({ access_token, refresh_token })
})

describe('رابط الاستعادة', () => {
  it('فتحُه لا يبدّل الحساب المفتوح', async () => {
    expect(await openRecovery(temp, 'good')).toBe(true)
    expect(await who(temp)).toBe('other')
    expect(await who(main)).toBe('me')
  })

  it('يدخل الحساب بعد حفظ الكلمة وحده', async () => {
    await openRecovery(temp, 'good')
    await finishRecovery(temp, main, 'new-password')
    expect(await who(main)).toBe('other')
  })

  it('كلمةٌ مرفوضة تُرمى، والحساب المفتوح كما هو', async () => {
    await openRecovery(temp, 'good')
    rejectPassword = true
    await expect(finishRecovery(temp, main, 'x')).rejects.toThrow('weak')
    expect(await who(main)).toBe('me')
  })

  it('رابطٌ ميّت لا ينفع ولا يمسّ شيئاً', async () => {
    expect(await openRecovery(temp, 'dead')).toBe(false)
    expect(await who(main)).toBe('me')
  })
})
