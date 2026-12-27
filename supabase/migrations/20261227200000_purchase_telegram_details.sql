-- تنبيه الشراء: رقم الفاتورة، وإيميل المشتري، ومجموع مشتريات الشهر — طلب علي
-- ٢٧ ديسمبر ٢٠٢٦. (الإيميل كان خارج الرسالة حتى يقرّره علي؛ وصفحة الخصوصيّة
-- تذكر الآن أنّه يمرّ عبر تيليغرام.)
--
-- المُشغِّلات الثلاثة وtelegram_send كما هي من 20261227180000؛ يتغيّر النصّ وحده.

-- ─── مجموع الشهر ──────────────────────────────────────────────────────────
-- الشهر الجاري بتوقيت الكويت، في المسارات الثلاثة، ومعه الشراء الذي أطلق
-- التنبيه. كلُّ عملةٍ على حدة بلا تحويل؛ ومشتريات Google تُعدّ بلا مبلغ لأنّ
-- Google لا ترسله. والتجريبيّ والمستردّ خارج العدّ.
create function public.purchases_month_total()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with m as (
    select date_trunc('month', now() at time zone 'Asia/Kuwait') at time zone 'Asia/Kuwait' as start
  ), sales as (
    select p.amount, 'KWD' as currency
      from public.purchases p, m
     where p.status = 'paid' and p.paid_at >= m.start
    union all
    select a.price_milli / 1000.0, a.currency
      from public.apple_purchases a, m
     where a.environment = 'Production' and a.revoked_at is null
       and coalesce(a.purchased_at, a.created_at) >= m.start
    union all
    select null, null
      from public.play_purchases g, m
     where coalesce(g.order_id, '') <> '' and coalesce(g.purchased_at, g.created_at) >= m.start
  ), sums as (
    select currency, sum(amount) as total
      from sales where amount is not null and currency is not null
     group by currency
  ), n as (
    select count(*) as total, count(*) filter (where amount is null or currency is null) as unpriced from sales
  )
  select concat_ws(' + ',
           (select string_agg(case when s.currency = 'KWD' then to_char(s.total, 'FM999999990.000') || ' د.ك'
                                   else to_char(s.total, 'FM999999990.00') || ' ' || s.currency end,
                              ' + ' order by s.currency <> 'KWD', s.currency) from sums s),
           case when n.unpriced > 0 then n.unpriced || ' بلا مبلغ' end)
         || ' (عدد المشتريات: ' || n.total || ')'
    from n;
$$;

revoke execute on function public.purchases_month_total() from public, anon, authenticated;

-- ─── نصّ التنبيه ──────────────────────────────────────────────────────────
drop function public.purchase_alert_text(integer, text, text, text, timestamptz, boolean);

create function public.purchase_alert_text(
  p_games integer, p_amount text, p_method text, p_code text, p_at timestamptz, p_test boolean,
  p_invoice text, p_email text, p_month text
)
returns text
language sql
stable
set search_path = ''
as $$
  select concat_ws(E'\n',
    case when p_test then '🧪 شراء تجريبي — ليس مبلغاً حقيقياً' else '💰 شراء جديد في فطين' end,
    'الباقة: ' || case when p_games = 1 then 'لعبة واحدة' when p_games = 2 then 'لعبتان'
                       when p_games between 3 and 10 then p_games || ' ألعاب' else p_games || ' لعبة' end,
    'المبلغ: ' || p_amount,
    'الدفع: ' || p_method,
    'كود الخصم: ' || p_code,
    'رقم الفاتورة: ' || nullif(p_invoice, ''),
    'الإيميل: ' || p_email,
    'الوقت: ' || to_char(p_at at time zone 'Asia/Kuwait', 'YYYY/MM/DD HH24:MI'),
    '',
    'مجموع هذا الشهر: ' || p_month
  );
$$;

revoke execute on function public.purchase_alert_text(integer, text, text, text, timestamptz, boolean, text, text, text)
  from public, anon, authenticated;

-- ─── المُشغِّل ─────────────────────────────────────────────────────────────
create or replace function public.purchase_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  msg   text;
  email text;
  month text;
begin
  select u.email::text into email from auth.users u where u.id = new.user_id;
  month := public.purchases_month_total();

  if tg_table_name = 'purchases' then
    msg := public.purchase_alert_text(
      new.games,
      to_char(new.amount, 'FM999990.000') || ' د.ك'
        || case when new.code is not null and new.list_amount is not null
                then ' (قبل الخصم ' || to_char(new.list_amount, 'FM999990.000') || ')' else '' end,
      'ماي فاتورة' || coalesce(' — ' || nullif(new.pay_method, ''), ''),
      new.code,
      coalesce(new.paid_at, now()),
      -- بيئة ماي فاتورة التجريبيّة: https://apitest.myfatoorah.com
      exists (select 1 from vault.decrypted_secrets
               where name = 'myfatoorah_base_url' and decrypted_secret ilike '%apitest%'),
      new.invoice_id, email, month
    );
  elsif tg_table_name = 'apple_purchases' then
    msg := public.purchase_alert_text(
      new.games,
      coalesce(to_char(new.price_milli / 1000.0,
                       case when new.currency = 'KWD' then 'FM999990.000' else 'FM999990.00' end)
                 || ' ' || new.currency, 'غير معروف'),
      'App Store',
      null,
      coalesce(new.purchased_at, new.created_at),
      new.environment is distinct from 'Production',
      new.transaction_id, email, month
    );
  elsif tg_table_name = 'play_purchases' then
    -- Google لا ترسل السعر مع الشراء، ورقمُ الطلب يغيب في مشتريات المختبِرين.
    msg := public.purchase_alert_text(
      new.games,
      'لا ترسله Google (يظهر في Play Console)',
      'Google Play',
      null,
      coalesce(new.purchased_at, new.created_at),
      coalesce(new.order_id, '') = '',
      new.order_id, email, month
    );
  end if;
  perform public.telegram_send(msg);
  return null;
exception when others then
  -- التنبيه تتمّة: لا يُسقط شراءً. والرمز وحده في السجلّ — نصّ الخطأ قد يحمل الرابط.
  raise warning 'purchase_alert failed: %', sqlstate;
  return null;
end;
$$;

revoke execute on function public.purchase_alert() from public, anon, authenticated;
