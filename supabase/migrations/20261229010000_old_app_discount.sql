-- التطبيق المنزَّل (1.6 وما قبله) يعرض خصم الـ75٪ بلا تحديث (قرار علي ٢٨ ديسمبر ٢٠٢٦).
--
-- أسعاره مكتوبة فيه (1.250…)، لكنّه يسأل `my_discount` كلّما فُتح المتجر ويخصم
-- بنسبتها. فتُعاد له 60٪: اللعبة 1.250 ← 0.500. والنسبة واحدة لكلّ الباقات،
-- فتصير 0.900 و1.900 و3.400 — أرخص من الموقع، وقبِلها علي بهذه الأرقام.
--
-- التطبيق القديم يُعرف بأصل الطلب، والموقع لا يتغيّر عليه شيء. والتطبيق من 1.7
-- يقرأ الأسعار من `purchase_packs` ويسأل `my_code_discount`، فلا يُخصم له مرّتين.
--
-- الإيقاف: `old_app_percent` ترجع 0. وإن تغيّر سعر اللعبة تُراجع النسبة معه.

create or replace function public.old_app_percent()
returns integer language sql immutable set search_path = '' as $$ select 60 $$;

-- خصمان متتاليان بنسبةٍ واحدة صحيحة — التطبيق القديم لا يقبل إلّا نسبة.
create or replace function public.joined_percent(p_a integer, p_b integer)
returns integer language sql immutable set search_path = '' as $$
  select round(100 - (100 - p_a) * (100 - coalesce(p_b, 0)) / 100.0)::integer
$$;

revoke execute on function public.old_app_percent() from public, anon, authenticated;
revoke execute on function public.joined_percent(integer, integer) from public, anon, authenticated;

-- كود الحساب وحده — ما كانت `my_discount` ترجعه. يناديها الموقع والتطبيق من 1.7.
create or replace function public.my_code_discount()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('code', d.code, 'percent', d.percent, 'expires_at', d.expires_at)
    from public.user_discounts d
   where d.user_id = (select auth.uid())
     and (d.expires_at is null or d.expires_at > now())
$$;

revoke execute on function public.my_code_discount() from public, anon;
grant  execute on function public.my_code_discount() to authenticated;

create or replace function public.my_discount()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  mine   jsonb := public.my_code_discount();
  origin text  := nullif(current_setting('request.headers', true), '')::jsonb ->> 'origin';
begin
  if (select auth.uid()) is null
     or public.old_app_percent() = 0
     or origin is null
     or origin not in ('capacitor://localhost', 'https://localhost') then
    return mine;
  end if;
  return jsonb_build_object(
    'code', coalesce(mine ->> 'code', 'فطين'),
    'percent', public.joined_percent(public.old_app_percent(), (mine ->> 'percent')::integer),
    'expires_at', mine -> 'expires_at');
end;
$$;

revoke execute on function public.my_discount() from public, anon;
grant  execute on function public.my_discount() to authenticated;

create or replace function public.pay_create(p_games integer, p_amount numeric, p_return_url text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := (select auth.uid());
  list   numeric;
  was    numeric;
  price  numeric;
  disc   public.user_discounts;
  old_app numeric;
  pid    uuid;
  ret    text;
  d      jsonb;
  prev   record;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  select amount, old_amount into list, was from public.purchase_packs where games = p_games;
  if list is null then
    raise exception 'unknown_pack';
  end if;

  /* (٣) الخصم لشراءٍ واحد: ما عُلّق من محاولاتٍ مخصومة سابقة يُسأل عنه ماي فاتورة
     أوّلاً — فإن كانت إحداها دُفعت فقد استُهلك الخصم، ولا يُفتح به دفعٌ ثانٍ. */
  for prev in
    select id from public.purchases
     where user_id = uid and status = 'pending' and code is not null
       and invoice_id is not null and created_at > now() - interval '3 days'
     order by created_at desc
     limit 5
  loop
    begin
      perform public.pay_settle(prev.id);
    exception when others then
      null;
    end;
  end loop;

  select * into disc from public.user_discounts
   where user_id = uid and (expires_at is null or expires_at > now())
   for update;
  price := case when disc.user_id is null then list else public.discounted(list, disc.percent) end;

  /* تطبيقٌ منزَّل قبل التخفيض يرسل السعر القديم المكتوب فيه: يُقبل، والمحاسَبة
     بـprice الجديد. ولا يُقبل قديمٌ أرخص من الجديد — فلا يُحاسَب أحدٌ بأكثر ممّا رأى. */
  /* والتطبيق القديم عرض السعر القديم مخصوماً بـ`old_app_percent` (انظر my_discount):
     يدفع ما رآه بعينه، في التطبيق وحده. */
  if p_return_url = 'https://f6een.com/paid' and was > list and public.old_app_percent() > 0 then
    old_app := public.discounted(was, public.joined_percent(public.old_app_percent(), disc.percent));
  end if;
  if disc.user_id is not null then
    was := public.discounted(was, disc.percent);
  end if;
  if p_amount is distinct from price and p_amount = old_app then
    price := old_app;
  elsif p_amount is distinct from price
     and not coalesce(p_amount = was and was > price, false) then
    raise exception 'price_changed';
  end if;

  if (select count(*) from public.purchases
       where user_id = uid and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'too_many_payments';
  end if;

  insert into public.purchases (user_id, games, amount, code, list_amount)
  values (uid, p_games, price, disc.code, list)
  returning id into pid;

  ret := case
    when p_return_url ~ '^https://(www\.)?f6een\.com/'
      then split_part(p_return_url, '?', 1)
    else 'https://f6een.com/'
  end;

  d := public.mf_request('POST', '/v3/payments', jsonb_build_object(
    'Order', jsonb_build_object('Amount', price, 'Currency', 'KWD', 'ExternalIdentifier', pid::text),
    'Customer', jsonb_build_object('Name', 'فطين', 'Reference', pid::text),
    'IntegrationUrls', jsonb_build_object('Redirection', ret || '?pay=' || pid::text),
    'Language', 'AR',
    'NotificationOption', 'LINK'
  ));

  update public.purchases set invoice_id = d ->> 'InvoiceId' where id = pid;
  return d ->> 'PaymentURL';
end;
$$;
