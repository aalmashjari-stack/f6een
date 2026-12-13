-- كود الخصم في خانة كود الهدية نفسها — قرار علي ١٣ ديسمبر ٢٠٢٦.
--
-- «يكون في مكان واحد من غير اختيار»: اللاعب يكتب الكود، فإمّا ألعابٌ تُضاف
-- (كما كان) وإمّا خصمٌ بنسبةٍ يُحفظ لحسابه ويُطبَّق على شرائه القادم بماي فاتورة
-- (الموقع والآيفون). وألغى علي قيد SPEC §٩ «لا خصم ولا كوبون» — كان لشراء آبل.
--
-- الضوابط كالهدية: صاحب الكود، وسقف الإضافات، والانتهاء، ومرّة لكلّ حساب.
-- والسعر بعد الخصم يُحسب **هنا** في `pay_create`؛ ما يرسله الجهاز يُقارَن به فقط.

-- ─── ١. نوع الكود: ألعاب أو نسبة ─────────────────────────────────────────
alter table public.gift_codes alter column games drop not null;
alter table public.gift_codes alter column games drop default;
alter table public.gift_codes
  add column if not exists percent integer check (percent between 1 and 90);
alter table public.gift_codes
  add constraint gift_codes_one_kind check ((games is null) <> (percent is null));

comment on column public.gift_codes.percent is
  'كود خصم: النسبة على الشراء القادم. وgames لكود الهدية — واحدٌ منهما فقط.';

-- ─── ٢. الخصم المحفوظ للحساب ─────────────────────────────────────────────
-- خصمٌ واحد للحساب: كودٌ ثانٍ يحلّ محلّ الأوّل (لا يجتمعان). ويُمحى حين يُدفع.
create table if not exists public.user_discounts (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  code        text not null,
  percent     integer not null check (percent between 1 and 90),
  expires_at  timestamptz,
  redeemed_at timestamptz not null default now()
);

alter table public.user_discounts enable row level security;
-- لا سياسات: القراءة من my_discount() والكتابة من الدوالّ.

alter table public.purchases add column if not exists code text;
alter table public.purchases add column if not exists list_amount numeric(10, 3);

comment on column public.purchases.code is 'كود الخصم المطبَّق على هذا الشراء، إن وُجد.';
comment on column public.purchases.list_amount is 'سعر الباقة قبل الخصم؛ amount هو المدفوع.';

-- السعر بعد الخصم بالفلس، مقرَّباً — والجهاز يحسبه بالطريقة نفسها (discountedPrice في payments.ts).
create or replace function public.discounted(p_amount numeric, p_percent integer)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select (round(p_amount * 1000 * (100 - p_percent) / 100) / 1000)::numeric(10, 3)
$$;

create or replace function public.my_discount()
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

revoke execute on function public.my_discount() from public, anon;
grant  execute on function public.my_discount() to authenticated;

-- ─── ٣. الإضافة: نتيجة واحدة من خانة واحدة ───────────────────────────────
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

-- ─── ٤. الشراء: الخصم يُحسب هنا ──────────────────────────────────────────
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
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  select amount into list from public.purchase_packs where games = p_games;
  if list is null then
    raise exception 'unknown_pack';
  end if;

  select * into disc from public.user_discounts
   where user_id = uid and (expires_at is null or expires_at > now());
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

-- التسوية كما في 20261201150000 حرفاً، مع سطرٍ واحد: الخصم يُمحى حين يُدفع بكوده.
create or replace function public.pay_settle(p_purchase uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchases;
  d jsonb;
begin
  select * into p from public.purchases where id = p_purchase for update;
  if not found then
    raise exception 'purchase_not_found';
  end if;
  if p.status <> 'pending' or p.invoice_id is null then
    return p.status;
  end if;

  d := public.mf_request('POST', '/v2/GetPaymentStatus',
         jsonb_build_object('Key', p.invoice_id, 'KeyType', 'InvoiceId'));

  if d ->> 'InvoiceStatus' = 'Paid' then
    if (d ->> 'InvoiceValue')::numeric <> p.amount
       or coalesce(d ->> 'CustomerReference', '') <> p.id::text then
      raise exception 'payment_mismatch';
    end if;
    update public.purchases
       set status = 'paid', paid_at = now(),
           pay_method = (select t ->> 'PaymentGateway'
                           from jsonb_array_elements(coalesce(d -> 'InvoiceTransactions', '[]'::jsonb)) t
                          where t ->> 'TransactionStatus' in ('Succss', 'Success', 'SUCCESS')
                          limit 1)
     where id = p.id;
    update public.profiles set games_balance = games_balance + p.games where id = p.user_id;
    if p.code is not null then
      delete from public.user_discounts where user_id = p.user_id and code = p.code;
    end if;
    begin
      perform public.send_receipt(p.id);
    exception when others then
      null;  -- الإيصال تتمّة: لا يُسقط دفعاً اكتمل.
    end;
    return 'paid';
  elsif d ->> 'InvoiceStatus' = 'Canceled' then
    update public.purchases set status = 'canceled' where id = p.id;
    return 'canceled';
  end if;
  return 'pending';
end;
$$;

revoke execute on function public.pay_settle(uuid) from public, anon, authenticated;

-- ─── ٥. اللوحة ───────────────────────────────────────────────────────────
drop function if exists public.admin_create_gift_code(text, integer, integer, timestamptz, text);

create or replace function public.admin_create_gift_code(
  p_code    text,
  p_games   integer default null,
  p_max     integer default null,
  p_expires timestamptz default null,
  p_owner   text default null,
  p_percent integer default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := upper(btrim(coalesce(p_code, '')));
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;
  if length(clean) < 3 then
    raise exception 'code_too_short';
  end if;
  if (p_games is null) = (p_percent is null) then
    raise exception 'bad_games';
  end if;
  if p_games is not null and p_games < 1 then
    raise exception 'bad_games';
  end if;
  if p_percent is not null and p_percent not between 1 and 90 then
    raise exception 'bad_percent';
  end if;

  insert into public.gift_codes (code, games, percent, max_redemptions, expires_at, owner)
  values (clean, p_games, p_percent, p_max, p_expires, nullif(btrim(coalesce(p_owner, '')), ''));
  return clean;
exception
  when unique_violation then
    raise exception 'code_exists';
end;
$$;

revoke execute on function public.admin_create_gift_code(text, integer, integer, timestamptz, text, integer) from public, anon;
grant  execute on function public.admin_create_gift_code(text, integer, integer, timestamptz, text, integer) to authenticated;

drop function if exists public.admin_gift_codes();

create or replace function public.admin_gift_codes()
returns table (
  code            text,
  games           integer,
  percent         integer,
  max_redemptions integer,
  expires_at      timestamptz,
  owner           text,
  created_at      timestamptz,
  redeemed        integer,
  paid_count      integer,
  paid_amount     numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.code, g.games, g.percent, g.max_redemptions, g.expires_at, g.owner, g.created_at, g.redeemed_total,
         coalesce(s.n, 0)::integer, coalesce(s.total, 0)
    from public.gift_codes g
    left join (select p.code, count(*) n, sum(p.amount) total
                 from public.purchases p
                where p.status = 'paid' and p.code is not null
                group by p.code) s on s.code = g.code
   where public.is_super()
   order by g.created_at desc;
$$;

revoke execute on function public.admin_gift_codes() from public, anon;
grant  execute on function public.admin_gift_codes() to authenticated;
