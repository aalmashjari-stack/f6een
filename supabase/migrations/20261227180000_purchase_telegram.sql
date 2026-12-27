-- تنبيه تيليغرام مع كلّ عمليّة شراء — طلب علي ٢٧ ديسمبر ٢٠٢٦: «ابي كل عملية
-- شراء تتم ترسلي على تيليجرام تبلغني».
--
-- **نقطةٌ واحدة لكلّ المسارات:** مُشغِّلٌ (trigger) على جداول الشراء الثلاثة، لا
-- سطرٌ في كلّ دالّة. فلا يُعاد تعريف pay_settle ولا iap_redeem ولا play_redeem:
--   • ماي فاتورة: `purchases` حين تنتقل الحالة إلى paid.
--   • آبل وGoogle: صفٌّ جديد في `apple_purchases` أو `play_purchases`.
--
-- **بلا تكرار:** pay_settle تقفل الصفّ ولا تعيده إلى paid مرّتين، وصفّا آبل
-- وGoogle بـ`on conflict do nothing`، فإعادةُ المعالجة لا تُطلق المُشغِّل.
--
-- **ولا يمسّ الشراء:** الإرسال بـpg_net غير متزامن — يُكتب الطلب في طابور ويُرسَل
-- بعد نجاح المعاملة، فلا ينتظره المشتري، ومعاملةٌ تراجعت لا تُرسل شيئاً. وأيُّ
-- خطأٍ في التنبيه يُبتلَع. ولا إعادة محاولة: إن تعطّل تيليغرام لحظتها ضاع
-- التنبيه، والشراءُ باقٍ في لسان «المشتريات».
--
-- **بلا بيانات المشتري:** لا اسم ولا بريد ولا معرّف حساب في الرسالة.
--
-- الإعداد: `node scripts/telegram-vault.mjs` يحفظ السرّين في Vault بلا طباعة:
--   telegram_sales_token و telegram_sales_chat
-- وبلا السرّين لا يُرسَل شيء، فالهجرة آمنةٌ قبل الإعداد.
-- ونتيجةُ آخر إرسال (تبقى نحو 6 ساعات):
--   select status_code, error_msg, created from net._http_response order by id desc limit 5;

create extension if not exists pg_net with schema extensions;

-- ─── الإرسال ──────────────────────────────────────────────────────────────
-- داخليّة. تُرجع رقم الطلب في طابور pg_net، أو null إن لم يُضبط السرّان.
create function public.telegram_send(p_text text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  tok  text;
  chat text;
begin
  select decrypted_secret into tok  from vault.decrypted_secrets where name = 'telegram_sales_token';
  select decrypted_secret into chat from vault.decrypted_secrets where name = 'telegram_sales_chat';
  if tok is null or chat is null then
    return null;
  end if;
  return net.http_post(
    url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
    body := jsonb_build_object('chat_id', chat, 'text', p_text),
    timeout_milliseconds := 10000
  );
end;
$$;

revoke execute on function public.telegram_send(text) from public, anon, authenticated;

-- ─── نصّ التنبيه ──────────────────────────────────────────────────────────
-- أرقامٌ لاتينيّة والوقت بتوقيت الكويت.
create function public.purchase_alert_text(
  p_games integer, p_amount text, p_method text, p_code text, p_at timestamptz, p_test boolean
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
    'الوقت: ' || to_char(p_at at time zone 'Asia/Kuwait', 'YYYY/MM/DD HH24:MI')
  );
$$;

revoke execute on function public.purchase_alert_text(integer, text, text, text, timestamptz, boolean)
  from public, anon, authenticated;

-- ─── المُشغِّل ─────────────────────────────────────────────────────────────
create function public.purchase_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  msg text;
begin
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
               where name = 'myfatoorah_base_url' and decrypted_secret ilike '%apitest%')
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
      new.environment is distinct from 'Production'
    );
  elsif tg_table_name = 'play_purchases' then
    -- Google لا ترسل السعر مع الشراء، ورقمُ الطلب يغيب في مشتريات المختبِرين.
    msg := public.purchase_alert_text(
      new.games,
      'لا ترسله Google (يظهر في Play Console)',
      'Google Play',
      null,
      coalesce(new.purchased_at, new.created_at),
      coalesce(new.order_id, '') = ''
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

create trigger purchase_alert
  after update of status on public.purchases
  for each row when (new.status = 'paid' and old.status is distinct from 'paid')
  execute function public.purchase_alert();

create trigger purchase_alert
  after insert on public.apple_purchases
  for each row execute function public.purchase_alert();

create trigger purchase_alert
  after insert on public.play_purchases
  for each row execute function public.purchase_alert();
