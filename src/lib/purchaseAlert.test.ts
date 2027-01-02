import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

/**
 * تنبيه تيليغرام مع كلّ شراء، على Postgres حقيقيّ (PGlite) بهجرات الشراء
 * نفسها — لا محاكاةٌ تعيد كتابة منطقها. والمزيَّف هو الخارج وحده: Vault،
 * وامتداد http (ردّ ماي فاتورة ومحقّقَي آبل وGoogle)، وnet.http_post (الطابور).
 */
const migration = (name: string) =>
  readFileSync(resolve(__dirname, '../../supabase/migrations', `${name}.sql`), 'utf8').replace(
    /^create extension[^;]*;/gim,
    '',
  )

const UID = '00000000-0000-4000-8000-000000000001'
const EMAIL = 'player@example.com'

const PRELUDE = `
  create role anon; create role authenticated;
  create schema auth; create schema vault; create schema extensions; create schema net;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select '${UID}'::uuid $$;
  create table public.profiles (id uuid primary key, games_balance integer not null default 0);
  create function public.is_super() returns boolean language sql stable as $$ select true $$;
  create function public.is_admin() returns boolean language sql stable as $$ select true $$;
  create table public.admins (id uuid primary key);
  create table public.sessions (user_id uuid, paid boolean, replay_of uuid);
  create table public.gift_codes (
    code text primary key, games integer default 1, max_redemptions integer, expires_at timestamptz,
    owner text, created_at timestamptz default now(), redeemed_total integer not null default 0);
  create table public.gift_redemptions (code text, user_id uuid);
  create table public.gift_redeem_attempts (user_id uuid, at timestamptz default now());
  create function public.admin_gift_codes() returns void language sql as $$ $$;
  create table vault.decrypted_secrets (name text primary key, decrypted_secret text);

  create type extensions.http_header as (field text, value text);
  create function extensions.http_header(text, text) returns extensions.http_header
    language sql as $$ select row($1, $2)::extensions.http_header $$;
  create type extensions.http_request as
    (method text, uri text, headers extensions.http_header[], content_type text, content text);
  create type extensions.http_response as
    (status integer, content_type text, headers extensions.http_header[], content text);
  create function extensions.http_set_curlopt(text, text) returns boolean language sql as $$ select true $$;
  create table public.fake_replies (pattern text, content text);
  create table public.fake_calls (id bigserial, uri text, body jsonb);
  create function extensions.http(q extensions.http_request) returns extensions.http_response
    language sql as $$
      insert into public.fake_calls (uri, body) values (q.uri, q.content::jsonb);
      select row(200, 'application/json', null,
        coalesce((select content from public.fake_replies where q.uri like pattern limit 1), '{}')
      )::extensions.http_response $$;

  create table net.sent (id bigserial, url text, body jsonb);
  create table net.broken (yes boolean);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
      headers jsonb default '{}', timeout_milliseconds integer default 5000)
    returns bigint language plpgsql as $$
    declare n bigint;
    begin
      if exists (select 1 from net.broken) then raise exception 'pg_net down: %', url; end if;
      insert into net.sent (url, body) values (http_post.url, http_post.body) returning id into n;
      return n;
    end $$;
`

/** جزءُ آبل من هجرة التدقيق — بقيّتها تعتمد على جداول الأكواد. */
const applePart = () => {
  const sql = migration('20261129170000_security_audit_fixes_2')
  return sql.slice(
    sql.indexOf('create table public.iap_sandbox_users'),
    sql.indexOf('create table public.deleted_accounts'),
  )
}

let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(PRELUDE)
  await db.exec(migration('20261126120000_web_payments'))
  await db.exec(migration('20261126140000_web_payments_2xx'))
  await db.exec(migration('20261129120000_apple_iap'))
  await db.exec(applePart())
  await db.exec(migration('20261201150000_purchase_receipts'))
  await db.exec(migration('20261208120000_play_billing'))
  await db.exec(migration('20261213170000_discount_codes'))
  await db.exec(migration('20261213190000_discount_fixes'))
  await db.exec(migration('20261227180000_purchase_telegram'))
  await db.exec(migration('20261227200000_purchase_telegram_details'))
  await db.exec(migration('20261227220000_play_test_purchases'))
  await db.exec(migration('20261228210000_price_75'))
  await db.exec(migration('20261228233000_price_back'))
  await db.exec(migration('20261229000000_live_prices'))
  await db.exec(migration('20261229140000_price_75_again'))
  await db.exec(migration('20270102200000_discount_single_invoice'))
  await db.exec(migration('20270102210000_discount_wait_5_minutes'))
}, 60_000)

beforeEach(async () => {
  await db.exec(`
    truncate public.purchases, public.apple_purchases, public.play_purchases, public.profiles,
      public.fake_replies, public.fake_calls, vault.decrypted_secrets, net.sent, net.broken, public.admins, auth.users cascade;
    insert into auth.users values ('${UID}', '${EMAIL}');
    insert into public.profiles values ('${UID}', 0);
    insert into vault.decrypted_secrets values
      ('telegram_sales_token', 'TOKEN'), ('telegram_sales_chat', '42'),
      ('myfatoorah_api_key', 'k'), ('myfatoorah_base_url', 'https://api.myfatoorah.com');
  `)
})

const texts = async () =>
  (await db.query<{ t: string }>(`select body ->> 'text' as t from net.sent order by id`)).rows.map(
    (r) => r.t,
  )
const balance = async () =>
  (await db.query<{ b: number }>(`select games_balance as b from public.profiles`)).rows[0].b
const reply = (pattern: string, body: unknown) =>
  db.query(`insert into public.fake_replies values ($1, $2)`, [pattern, JSON.stringify(body)])

/** شراءٌ معلّق في ماي فاتورة، وردُّها عليه «مدفوع». */
async function invoice(code: string | null = null, status = 'Paid') {
  const amount = code ? '3.800' : '4.750'
  const { rows } = await db.query<{ id: string }>(
    `insert into public.purchases (user_id, games, amount, code, list_amount, invoice_id)
     values ($1, 5, $2, $3, 4.750, '777') returning id`,
    [UID, amount, code],
  )
  await reply('%GetPaymentStatus', {
    IsSuccess: true,
    Data: {
      InvoiceStatus: status,
      InvoiceValue: Number(amount),
      CustomerReference: rows[0].id,
      InvoiceTransactions: [{ TransactionStatus: 'Succss', PaymentGateway: 'KNET' }],
    },
  })
  return rows[0].id
}
/** وقتٌ داخل الشهر الجاري مهما كان يومُ تشغيل الاختبار. */
const NOW = Date.now()
const kuwait = (ms: number) =>
  new Date(ms + 3 * 3600_000).toISOString().slice(0, 16).replace('T', ' ').replaceAll('-', '/')

const settle = (id: string) => db.query(`select public.pay_settle($1)`, [id])

const apple = async (over: object = {}) => {
  await reply('%apple/verify', {
    payload: {
      bundleId: 'com.f6een.app',
      type: 'Consumable',
      appAccountToken: UID,
      environment: 'Production',
      productId: 'com.f6een.app.games2',
      transactionId: 'A1',
      price: 6990,
      currency: 'USD',
      purchaseDate: NOW,
      ...over,
    },
  })
  return db.query(`select public.iap_redeem('jws')`)
}

const play = async (over: object = {}) => {
  await reply('%google/verify', {
    payload: {
      packageName: 'com.f6een.app',
      purchaseState: 0,
      purchaseToken: 'P1',
      orderId: 'GPA.1',
      obfuscatedAccountId: UID,
      productId: 'com.f6een.app.games1',
      purchaseTime: NOW,
      ...over,
    },
  })
  return db.query(`select public.play_redeem('d', 's')`)
}

describe('تنبيه تيليغرام مع كلّ شراء', () => {
  it('ماي فاتورة: رسالةٌ واحدة، وإعادةُ التسوية لا تكرّرها', async () => {
    const id = await invoice()
    await settle(id)
    await settle(id)
    await db.query(`select public.pay_reconcile()`)
    const all = await texts()
    expect(all).toHaveLength(1)
    expect(all[0]).toMatch(
      /^💰 شراء جديد في فطين\nالباقة: 5 ألعاب\nالمبلغ: 4\.750 د\.ك\nالدفع: ماي فاتورة — KNET\nرقم الفاتورة: 777\nالإيميل: player@example\.com\nالوقت: \d{4}\/\d\d\/\d\d \d\d:\d\d\n\nمجموع هذا الشهر: 4\.750 د\.ك \(عدد المشتريات: 1\)$/,
    )
    expect(await balance()).toBe(5)
  })

  it('كود الخصم يظهر مع السعر قبله', async () => {
    await settle(await invoice('EID20'))
    const [t] = await texts()
    expect(t).toContain('المبلغ: 3.800 د.ك (قبل الخصم 4.750)')
    expect(t).toContain('كود الخصم: EID20')
  })

  it('ما لم يُدفع لا يُرسِل', async () => {
    await settle(await invoice(null, 'Pending'))
    await db.exec(`delete from public.fake_replies; delete from public.purchases`)
    await settle(await invoice(null, 'Canceled'))
    expect(await texts()).toEqual([])
  })

  it('آبل: رسالةٌ واحدة بالسعر والعملة وتوقيت الكويت، والمعاملةُ المكرّرة والاسترداد لا يرسلان', async () => {
    await apple()
    await apple()
    await db.exec(`update public.apple_purchases set revoked_at = now()`)
    expect(await texts()).toEqual([
      `💰 شراء جديد في فطين\nالباقة: لعبتان\nالمبلغ: 6.99 USD\nالدفع: App Store\nرقم الفاتورة: A1\nالإيميل: ${EMAIL}\nالوقت: ${kuwait(NOW)}\n\nمجموع هذا الشهر: 6.99 USD (عدد المشتريات: 1)`,
    ])
    expect(await balance()).toBe(2)
  })

  it('Google Play: رسالةٌ واحدة ولو أُعيد الشراء', async () => {
    await play()
    await play()
    const all = await texts()
    expect(all).toHaveLength(1)
    expect(all[0]).toContain('الباقة: لعبة واحدة')
    expect(all[0]).toContain('الدفع: Google Play')
    expect(all[0]).toContain('رقم الفاتورة: GPA.1')
  })

  it('التجريبيّ مُعلَّم في المسارات الثلاثة', async () => {
    await apple({ environment: 'Sandbox' })
    await play({ orderId: undefined })
    await db.exec(`update vault.decrypted_secrets set decrypted_secret = 'https://apitest.myfatoorah.com'
                   where name = 'myfatoorah_base_url'`)
    await settle(await invoice())
    const all = await texts()
    expect(all).toHaveLength(3)
    for (const t of all) expect(t).toMatch(/^🧪 شراء تجريبي/)
  })

  /* مقيسٌ على القاعدة الحيّة: شراء المختبِر ببطاقة الاختبار يحمل رقم طلب. */
  it('Google بحساب مدير تجريبيّ ولو حمل رقم طلب، وخارج مجموع الشهر', async () => {
    await db.exec(`insert into public.admins values ('${UID}')`)
    await play()
    const [t] = await texts()
    expect(t).toMatch(/^🧪 شراء تجريبي/)
    expect(t).toContain('(عدد المشتريات: 0)')
  })

  it('مديرٌ يشتري بماي فاتورة: شراءٌ حقيقيّ', async () => {
    await db.exec(`insert into public.admins values ('${UID}')`)
    await settle(await invoice())
    expect((await texts())[0]).toMatch(/^💰/)
  })

  it('عطلُ الإرسال لا يُسقط الشراء ولا الرصيد', async () => {
    await db.exec(`insert into net.broken values (true)`)
    const id = await invoice()
    await settle(id)
    await apple()
    await play()
    expect(await balance()).toBe(5 + 2 + 1)
    const { rows } = await db.query(`select status from public.purchases where id = $1`, [id])
    expect(rows).toEqual([{ status: 'paid' }])
    expect(await texts()).toEqual([])
  })

  it('بلا سرٍّ في Vault لا يُرسَل شيء والشراء يكتمل', async () => {
    await db.exec(`delete from vault.decrypted_secrets where name like 'telegram%'`)
    await settle(await invoice())
    expect(await balance()).toBe(5)
    expect(await texts()).toEqual([])
  })

  it('معاملةٌ تراجعت لا تُرسل', async () => {
    const id = await invoice()
    await db.exec(`begin; select public.pay_settle('${id}'); rollback;`)
    expect(await texts()).toEqual([])
    await settle(id)
    expect(await texts()).toHaveLength(1)
  })

  it('مجموع الشهر: كلّ عملةٍ على حدة، بلا تجريبيّ ولا مستردّ ولا شهرٍ سابق', async () => {
    await db.exec(`
      insert into public.purchases (user_id, games, amount, status, paid_at, invoice_id) values
        ('${UID}', 1, 1.250, 'paid', now(), 'x1'),
        ('${UID}', 1, 1.250, 'pending', null, 'x2'),
        ('${UID}', 10, 8.500, 'paid', now() - interval '32 days', 'x3');
      insert into public.apple_purchases
        (transaction_id, user_id, product_id, games, environment, price_milli, currency, purchased_at, revoked_at)
      values ('s', '${UID}', 'p', 1, 'Sandbox', 3990, 'USD', now(), null),
             ('r', '${UID}', 'p', 1, 'Production', 3990, 'USD', now(), now()),
             ('u', '${UID}', 'p', 1, 'Production', 3990, 'USD', now(), null);
      insert into public.play_purchases (purchase_token, order_id, user_id, product_id, games, purchased_at)
      values ('t', null, '${UID}', 'p', 1, now()), ('g', 'GPA.9', '${UID}', 'p', 1, now());
      truncate net.sent;`)
    await settle(await invoice())
    const [t] = await texts()
    expect(t).toMatch(/مجموع هذا الشهر: 6\.000 د\.ك \+ 3\.99 USD \+ 1 بلا مبلغ \(عدد المشتريات: 4\)$/)
  })

  it('حسابٌ بلا بريد: السطر يغيب والتنبيه يصل', async () => {
    await db.exec(`update auth.users set email = null`)
    await play()
    const all = await texts()
    expect(all).toHaveLength(1)
    expect(all[0]).not.toContain('الإيميل')
  })

  it('من المشتري بريده وحده، لا معرّف حسابه', async () => {
    await settle(await invoice())
    await apple()
    await play()
    const all = (await texts()).join('\n')
    expect(all).toContain(EMAIL)
    expect(all).not.toContain(UID)
  })

  it('اللاعب لا يستطيع نداء الإرسال', async () => {
    for (const fn of [
      'telegram_send(text)',
      'purchase_alert()',
      'purchases_month_total()',
      'play_is_test(text,uuid)',
    ]) {
      const { rows } = await db.query(
        `select has_function_privilege('authenticated', 'public.${fn}', 'execute') as a,
                has_function_privilege('anon', 'public.${fn}', 'execute') as b`,
      )
      expect(rows, fn).toEqual([{ a: false, b: false }])
    }
  })
})

describe('خصم ٧٥٪ على كلّ الباقات', () => {
  const PRICES = { 1: 0.5, 2: 1, 5: 2.5, 10: 5 }
  /** المكتوب في التطبيقات حتى 1.6. */
  const OLD = { 1: 1.25, 2: 2.25, 5: 4.75, 10: 8.5 }

  beforeEach(async () => {
    await db.exec(`truncate public.user_discounts`)
    await reply('%/v3/payments', {
      IsSuccess: true,
      Data: { InvoiceId: '9', PaymentURL: 'https://pay.test/9' },
    })
  })

  /** يشتري بما أرسله الجهاز، ويُرجع ما سُجّل للمحاسَبة. */
  const charged = async (games: number, sent: number) => {
    await db.query(`select public.pay_create($1, $2)`, [games, sent])
    const { rows } = await db.query<{ amount: string; list_amount: string }>(
      `select amount, list_amount from public.purchases order by created_at desc limit 1`,
    )
    return [Number(rows[0].amount), Number(rows[0].list_amount)]
  }

  it.each([1, 2, 5, 10] as const)('باقة %i: المعروض هو المحاسَب', async (g) => {
    expect(await charged(g, PRICES[g])).toEqual([PRICES[g], PRICES[g]])
  })

  it.each([1, 2, 5, 10] as const)('باقة %i: التطبيق القديم يرسل سعره ويُحاسَب بالجديد', async (g) => {
    expect(await charged(g, OLD[g])).toEqual([PRICES[g], PRICES[g]])
  })

  it.each([2, 3.8])('كود الخصم فوق التخفيض، من الجديد والقديم (%d)', async (sent) => {
    await db.exec(`insert into public.gift_codes (code, games, percent) values ('EID20', null, 20)
        on conflict do nothing;
      insert into public.user_discounts (user_id, code, percent) values ('${UID}', 'EID20', 20)`)
    expect(await charged(5, sent)).toEqual([2, 2.5])
  })

  it('المشطوب في القاعدة 2.000 لكلّ لعبة', async () => {
    const { rows } = await db.query<{ games: number; was_amount: string }>(
      `select games, was_amount from public.purchase_packs order by games`,
    )
    expect(rows.map((r) => [r.games, Number(r.was_amount)])).toEqual([
      [1, 2],
      [2, 4],
      [5, 10],
      [10, 20],
    ])
  })

  it('لا يُقبل أيّ سعرٍ آخر', async () => {
    for (const bad of [0.5, 3.8, 8.5]) await expect(charged(5, bad)).rejects.toThrow('price_changed')
    await expect(db.query(`select public.pay_create(5, null)`)).rejects.toThrow('price_changed')
  })
})

describe('الخصم لشراءٍ واحد', () => {
  beforeEach(async () => {
    await db.exec(`truncate public.user_discounts;
      insert into public.gift_codes (code, games, percent) values ('ONCE50', null, 50)
        on conflict do nothing;
      insert into public.user_discounts (user_id, code, percent) values ('${UID}', 'ONCE50', 50)`)
  })

  let invoices = 100
  /** يفتح صفحة دفعٍ برقم فاتورةٍ جديد، ويُرجع رابطها. */
  const open = async (games: number, sent: number) => {
    const n = ++invoices
    await db.exec(`delete from public.fake_replies where pattern = '%/v3/payments'`)
    await reply('%/v3/payments', {
      IsSuccess: true,
      Data: { InvoiceId: String(n), PaymentURL: `https://pay.test/${n}` },
    })
    const { rows } = await db.query<{ u: string }>(`select public.pay_create($1, $2) as u`, [games, sent])
    return rows[0].u
  }
  const age = (minutes: number) =>
    db.query(`update public.purchases set created_at = created_at - make_interval(mins => $1)`, [minutes])
  const markPaid = async () => {
    const { rows } = await db.query<{ id: string; amount: string }>(
      `select id, amount from public.purchases order by created_at desc limit 1`,
    )
    await reply('%GetPaymentStatus', {
      IsSuccess: true,
      Data: {
        InvoiceStatus: 'Paid',
        InvoiceValue: Number(rows[0].amount),
        CustomerReference: rows[0].id,
        InvoiceTransactions: [],
      },
    })
    return rows[0].id
  }
  const created = async () =>
    (
      await db.query<{ body: { PaymentExpiry?: string } }>(
        `select body from public.fake_calls where uri like '%/v3/payments' order by id`,
      )
    ).rows.map((r) => r.body)

  it('الباقة نفسها تعيد الرابط نفسه ولا تفتح فاتورةً ثانية', async () => {
    const first = await open(10, 2.5)
    expect(await open(10, 2.5)).toBe(first)
    expect(await created()).toHaveLength(1)
  })

  it('باقةٌ أخرى لا تُفتح بالخصم وهو محجوز، وتُفتح بعد انتهاء الرابط', async () => {
    await open(10, 2.5)
    await expect(open(5, 1.25)).rejects.toThrow('discount_in_use')
    await age(4)
    await expect(open(5, 1.25)).rejects.toThrow('discount_in_use')
    await age(2)
    await open(5, 1.25)
    expect(await created()).toHaveLength(2)
  })

  it('الرابط المخصوم ينتهي بعد 5 دقائق، وغيرُ المخصوم بلا انتهاءٍ منّا', async () => {
    await open(10, 2.5)
    await db.exec(`truncate public.user_discounts`)
    await open(10, 5)
    const [discounted, full] = await created()
    expect(discounted.PaymentExpiry).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
    const mins = (Date.parse(discounted.PaymentExpiry!) - Date.now()) / 60_000
    expect(mins).toBeGreaterThan(4)
    expect(mins).toBeLessThan(6)
    expect(full).not.toHaveProperty('PaymentExpiry')
  })

  it('من دفع تُضاف ألعابه ويُستهلك خصمه، وما بعده بالسعر الكامل', async () => {
    await open(10, 2.5)
    await settle(await markPaid())
    expect(await balance()).toBe(10)
    await expect(open(10, 2.5)).rejects.toThrow('price_changed')
    await open(10, 5)
  })

  it('صفحةٌ ألغيت عند ماي فاتورة لا تحجز الخصم', async () => {
    await open(10, 2.5)
    await reply('%GetPaymentStatus', { IsSuccess: true, Data: { InvoiceStatus: 'Canceled' } })
    await open(5, 1.25)
    expect(await created()).toHaveLength(2)
  })

  it('بلا خصم: باقتان معاً كما كان', async () => {
    await db.exec(`truncate public.user_discounts`)
    await open(10, 5)
    await open(5, 2.5)
    expect(await created()).toHaveLength(2)
  })
})
