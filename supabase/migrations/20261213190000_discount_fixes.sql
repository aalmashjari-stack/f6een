-- ثلاثة إصلاحات لكود الخصم (20261213170000) — طلب علي ١٣ ديسمبر ٢٠٢٦ «صلحها»
-- بعد أن عرضتُ عليه آليّة الكود كاملة:
--   ١. الخصم الأكبر يبقى: كودٌ أصغر أو مساوٍ يُردّ بـdiscount_better ولا يُستهلك.
--   ٢. حذفُ كود خصم من اللوحة يمحو خصمَه من الحسابات التي لم تشترِ به بعد.
--   ٣. الخصم لشراءٍ واحد: pay_create يسوّي المحاولات المخصومة المعلّقة قبل أن يفتح
--      دفعاً جديداً، فمن دفع ثمّ عاد لا يجد الخصم.

create or replace function public.redeem_gift_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := (select auth.uid());
  k     text := upper(btrim(coalesce(p_code, '')));
  c     public.gift_codes;
  tries integer;
begin
  if uid is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;

  perform pg_advisory_xact_lock(hashtext('redeem_gift_code:' || uid::text));

  select count(*) into tries from public.gift_redeem_attempts
   where user_id = uid and at > now() - interval '24 hours';
  if tries >= 5 then
    return jsonb_build_object('error', 'too_many_attempts');
  end if;
  insert into public.gift_redeem_attempts (user_id) values (uid);

  select * into c from public.gift_codes where code = k for update;
  if not found then
    return jsonb_build_object('error', 'code_not_found');
  end if;
  if c.expires_at is not null and c.expires_at < now() then
    return jsonb_build_object('error', 'code_expired');
  end if;
  if c.max_redemptions is not null and c.redeemed_total >= c.max_redemptions then
    return jsonb_build_object('error', 'code_exhausted');
  end if;
  if exists (select 1 from public.gift_redemptions where code = k and user_id = uid) then
    return jsonb_build_object('error', 'code_already_used');
  end if;

  /* (١) الخصم الأكبر يبقى: كودٌ أصغر أو مساوٍ لا يحلّ محلّه، ولا يُحسب مستخدماً. */
  if c.percent is not null and exists (
       select 1 from public.user_discounts d
        where d.user_id = uid and d.percent >= c.percent
          and (d.expires_at is null or d.expires_at > now())) then
    delete from public.gift_redeem_attempts a
     where a.user_id = uid and a.at = (select max(at) from public.gift_redeem_attempts where user_id = uid);
    return jsonb_build_object('error', 'discount_better');
  end if;

  insert into public.gift_redemptions (code, user_id) values (k, uid);
  update public.gift_codes set redeemed_total = redeemed_total + 1 where code = k;
  delete from public.gift_redeem_attempts a
   where a.user_id = uid and a.at = (select max(at) from public.gift_redeem_attempts where user_id = uid);

  if c.percent is not null then
    insert into public.user_discounts (user_id, code, percent, expires_at)
    values (uid, k, c.percent, c.expires_at)
    on conflict (user_id) do update
       set code = excluded.code, percent = excluded.percent,
           expires_at = excluded.expires_at, redeemed_at = now();
    return jsonb_build_object('percent', c.percent);
  end if;

  update public.profiles set games_balance = games_balance + c.games where id = uid;
  return jsonb_build_object('games', c.games);
end;
$$;

revoke execute on function public.redeem_gift_code(text) from public, anon;
grant  execute on function public.redeem_gift_code(text) to authenticated;

create or replace function public.admin_delete_gift_code(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text := upper(btrim(coalesce(p_code, '')));
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;

  delete from public.gift_codes where code = k;
  if not found then
    raise exception 'code_not_found';
  end if;

  -- (٢) الخصم المحفوظ من كودٍ محذوف لا يبقى صالحاً.
  delete from public.user_discounts where code = k;
end;
$$;

revoke execute on function public.admin_delete_gift_code(text) from public, anon;
grant  execute on function public.admin_delete_gift_code(text) to authenticated;

create or replace function public.pay_create(p_games integer, p_amount numeric, p_return_url text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := (select auth.uid());
  list   numeric;
  price  numeric;
  disc   public.user_discounts;
  pid    uuid;
  ret    text;
  d      jsonb;
  prev   record;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  select amount into list from public.purchase_packs where games = p_games;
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

  if p_amount is distinct from price then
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

