-- تمييز شراء Google التجريبيّ في تنبيه الشراء ومجموع الشهر (طلب علي ٢٧ ديسمبر ٢٠٢٦).
--
-- كان الظنّ أنّ رقم الطلب يغيب في مشتريات المختبِرين، والقياس نقضه: شراء علي
-- ببطاقة الاختبار (٨ ديسمبر) يحمل رقماً، فعُدّ حقيقيّاً. وحمولةُ Google لا تقول إنّ
-- الشراء تجريبيّ؛ فيُعرف من صاحبه: شراء حساب مديرٍ من Google تجريبيّ. ومختبِرٌ
-- ليس مديراً لا يُميَّز.
--
-- وما عدا ذلك في الدالّتين كما في 20261227200000 حرفاً.

create function public.play_is_test(p_order text, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_order, '') = '' or exists (select 1 from public.admins a where a.id = p_user)
$$;

revoke execute on function public.play_is_test(text, uuid) from public, anon, authenticated;

create or replace function public.purchases_month_total()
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
     where not public.play_is_test(g.order_id, g.user_id) and coalesce(g.purchased_at, g.created_at) >= m.start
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
    -- Google لا ترسل السعر مع الشراء.
    msg := public.purchase_alert_text(
      new.games,
      'لا ترسله Google (يظهر في Play Console)',
      'Google Play',
      null,
      coalesce(new.purchased_at, new.created_at),
      public.play_is_test(new.order_id, new.user_id),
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
