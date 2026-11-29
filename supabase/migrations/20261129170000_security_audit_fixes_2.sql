-- بقيّة الفحص الأمنيّ ٢٩ نوفمبر ٢٠٢٦ (reports/فحص-أمني-2026-11-29.md) — طلب علي
-- «أصلح الباقي». ثلاثٌ هنا في القاعدة؛ ورابط البريد في src/lib/auth.ts،
-- والاستردادُ يكمّله POST /api/apple/notifications في server.js.

-- ─── ١. أكواد الهدايا: سقفٌ لا يمحوه حذفُ حساب، وحدُّ محاولاتٍ بلا سباق ──────
-- (أ) كان السقف يعدّ صفوف gift_redemptions الحيّة، وهي تُحذف مع الحساب (cascade)
--     فيعود للكود مكانٌ كلّما حذف لاعبٌ حسابه، وتنقص إحالةُ المؤثّر. الآن عدّادٌ
--     على الكود نفسه يزيد ولا ينقص.
-- (ب) كان حدُّ الخمس محاولات عدّاً ثمّ إدراجاً بلا قفل، فطلباتٌ متزامنة من حسابٍ
--     واحد تمرّ كلّها. الآن قفلُ معاملةٍ على الحساب قبل العدّ.
alter table public.gift_codes add column redeemed_total integer not null default 0;
update public.gift_codes g
   set redeemed_total = (select count(*) from public.gift_redemptions r where r.code = g.code);

create or replace function public.redeem_gift_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := (select auth.uid());
  c     public.gift_codes;
  tries integer;
begin
  if uid is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;

  /* طلباتُ الحساب الواحد تصطفّ هنا، فيرى كلٌّ منها محاولاتِ ما قبله. */
  perform pg_advisory_xact_lock(hashtext('redeem_gift_code:' || uid::text));

  select count(*) into tries from public.gift_redeem_attempts
   where user_id = uid and at > now() - interval '24 hours';
  if tries >= 5 then
    return jsonb_build_object('error', 'too_many_attempts');
  end if;
  insert into public.gift_redeem_attempts (user_id) values (uid);

  select * into c from public.gift_codes where code = p_code for update;
  if not found then
    return jsonb_build_object('error', 'code_not_found');
  end if;
  if c.expires_at is not null and c.expires_at < now() then
    return jsonb_build_object('error', 'code_expired');
  end if;
  if c.max_redemptions is not null and c.redeemed_total >= c.max_redemptions then
    return jsonb_build_object('error', 'code_exhausted');
  end if;
  if exists (select 1 from public.gift_redemptions where code = p_code and user_id = uid) then
    return jsonb_build_object('error', 'code_already_used');
  end if;

  insert into public.gift_redemptions (code, user_id) values (p_code, uid);
  update public.gift_codes set redeemed_total = redeemed_total + 1 where code = p_code;
  update public.profiles set games_balance = games_balance + c.games where id = uid;
  /* المحاولة الناجحة لا تُحسب على صاحبها. */
  delete from public.gift_redeem_attempts a
   where a.user_id = uid and a.at = (select max(at) from public.gift_redeem_attempts where user_id = uid);
  return jsonb_build_object('games', c.games);
end;
$$;

revoke execute on function public.redeem_gift_code(text) from public, anon;
grant  execute on function public.redeem_gift_code(text) to authenticated;

-- والإحالةُ في اللوحة من العدّاد لا من الصفوف الحيّة.
create or replace function public.admin_gift_codes()
returns table (
  code            text,
  games           integer,
  max_redemptions integer,
  expires_at      timestamptz,
  owner           text,
  created_at      timestamptz,
  redeemed        integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.code, g.games, g.max_redemptions, g.expires_at, g.owner, g.created_at, g.redeemed_total
  from public.gift_codes g
  where public.is_super()
  order by g.created_at desc;
$$;

revoke execute on function public.admin_gift_codes() from public, anon;
grant  execute on function public.admin_gift_codes() to authenticated;

-- ─── ٢. شراء آبل: Sandbox للمختبرين وحدهم، والاسترداد يسحب الألعاب ─────────
-- (أ) مشتريات Sandbox مجّانيّة (TestFlight ومراجعو آبل)، وكانت تُضاف رصيداً
--     حقيقيّاً لأيّ أحد. الآن تُقبل للمدير العامّ ولمن في iap_sandbox_users
--     وحدهم — ويُضاف إليه حسابُ المراجعة الذي يُعطى لآبل، وحساباتُ المختبرين:
--       insert into public.iap_sandbox_users (user_id)
--       select id from auth.users where email = '<بريد الحساب>';
create table public.iap_sandbox_users (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.iap_sandbox_users enable row level security;
-- لا سياسات: يُدار من SQL Editor وحده.

-- (ب) الاسترداد: آبل تُرسل REFUND/REVOKE إلى server.js، وهو يمرّرها كما هي إلى
--     iap_refund، والقاعدة تتحقّق من توقيعها بالمحقّق نفسه ثمّ تُنقص الرصيد.
alter table public.apple_purchases add column revoked_at timestamptz;

create or replace function public.iap_redeem(p_jws text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := (select auth.uid());
  r     extensions.http_response;
  body  jsonb;
  t     jsonb;
  g     integer;
  prev  uuid;
  n     integer;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_jws is null or length(p_jws) > 16000 then
    raise exception 'iap_invalid';
  end if;

  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000');
  select * into r from extensions.http((
    'POST',
    'https://f6een.com/api/apple/verify',
    array[]::extensions.http_header[],
    'application/json',
    jsonb_build_object('jws', p_jws)::text
  )::extensions.http_request);

  begin
    body := r.content::jsonb;
  exception when others then
    raise exception 'iap_verifier_error: http %', r.status;
  end;
  if r.status = 400 then
    raise exception 'iap_invalid: %', left(coalesce(body ->> 'error', ''), 100);
  elsif r.status <> 200 or body -> 'payload' is null then
    raise exception 'iap_verifier_error: http %', r.status;
  end if;
  t := body -> 'payload';

  if t ->> 'bundleId' is distinct from 'com.f6een.app' then
    raise exception 'iap_invalid: bundle';
  end if;
  if t ->> 'type' is distinct from 'Consumable' then
    raise exception 'iap_invalid: type';
  end if;
  if t ? 'revocationDate' then
    raise exception 'iap_revoked';
  end if;
  if lower(coalesce(t ->> 'appAccountToken', '')) <> uid::text then
    raise exception 'iap_wrong_account';
  end if;
  -- كلُّ ما ليس Production (Sandbox وXcode) مجّانيّ، فلا يُضاف إلّا لمن أذنّا له.
  if t ->> 'environment' is distinct from 'Production'
     and not (select public.is_super())
     and not exists (select 1 from public.iap_sandbox_users where user_id = uid) then
    raise exception 'iap_sandbox_not_allowed';
  end if;

  select games into g from public.iap_products where product_id = t ->> 'productId';
  if g is null then
    raise exception 'iap_unknown_product';
  end if;
  g := g * greatest(coalesce((t ->> 'quantity')::integer, 1), 1);

  insert into public.apple_purchases (
    transaction_id, original_transaction_id, user_id, product_id, games,
    environment, price_milli, currency, purchased_at
  ) values (
    t ->> 'transactionId', t ->> 'originalTransactionId', uid, t ->> 'productId', g,
    coalesce(t ->> 'environment', 'unknown'),
    (t ->> 'price')::bigint, t ->> 'currency',
    to_timestamp((t ->> 'purchaseDate')::bigint / 1000.0)
  )
  on conflict (transaction_id) do nothing;
  get diagnostics n = row_count;

  if n = 0 then
    select user_id into prev from public.apple_purchases where transaction_id = t ->> 'transactionId';
    if prev is distinct from uid then
      raise exception 'iap_wrong_account';
    end if;
    return jsonb_build_object('status', 'already', 'games', g);
  end if;

  update public.profiles set games_balance = games_balance + g where id = uid;
  return jsonb_build_object('status', 'credited', 'games', g);
end;
$$;

revoke execute on function public.iap_redeem(text) from public, anon;
grant  execute on function public.iap_redeem(text) to authenticated;

-- نداءُ المحقّق، مشتركٌ بين التوقيعين في الإشعار. داخليّة.
create function public.apple_verify_jws(p_jws text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r    extensions.http_response;
  body jsonb;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000');
  select * into r from extensions.http((
    'POST',
    'https://f6een.com/api/apple/verify',
    array[]::extensions.http_header[],
    'application/json',
    jsonb_build_object('jws', p_jws)::text
  )::extensions.http_request);
  begin
    body := r.content::jsonb;
  exception when others then
    raise exception 'iap_verifier_error: http %', r.status;
  end;
  if r.status = 400 then
    raise exception 'iap_invalid: %', left(coalesce(body ->> 'error', ''), 100);
  elsif r.status <> 200 or body -> 'payload' is null then
    raise exception 'iap_verifier_error: http %', r.status;
  end if;
  return body -> 'payload';
end;
$$;

revoke execute on function public.apple_verify_jws(text) from public, anon, authenticated;

-- إشعار App Store Server (V2). يناديه server.js بالمفتاح العلنيّ، فهو مفتوحٌ
-- لـanon — ولا خطر: لا يفعل شيئاً إلّا بحمولةٍ وقّعتها آبل، وتكرارُ الإشعار
-- نفسه لا يُنقص مرّتين (revoked_at).
create function public.iap_refund(p_signed_payload text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  note  jsonb;
  tx    jsonb;
  p     public.apple_purchases;
begin
  if p_signed_payload is null or length(p_signed_payload) > 32000 then
    raise exception 'iap_invalid';
  end if;
  note := public.apple_verify_jws(p_signed_payload);
  if note -> 'data' ->> 'bundleId' is distinct from 'com.f6een.app' then
    raise exception 'iap_invalid: bundle';
  end if;
  if note ->> 'notificationType' not in ('REFUND', 'REVOKE') then
    return jsonb_build_object('status', 'ignored', 'type', note ->> 'notificationType');
  end if;

  tx := public.apple_verify_jws(note -> 'data' ->> 'signedTransactionInfo');
  if tx ->> 'bundleId' is distinct from 'com.f6een.app' then
    raise exception 'iap_invalid: bundle';
  end if;

  select * into p from public.apple_purchases where transaction_id = tx ->> 'transactionId' for update;
  if not found then
    return jsonb_build_object('status', 'unknown_transaction');
  end if;
  if p.revoked_at is not null then
    return jsonb_build_object('status', 'already');
  end if;

  update public.apple_purchases set revoked_at = now() where transaction_id = p.transaction_id;
  -- ما صُرف من الألعاب لا يُستعاد؛ يُنقص الباقي حتى الصفر.
  update public.profiles set games_balance = greatest(games_balance - p.games, 0) where id = p.user_id;
  return jsonb_build_object('status', 'revoked', 'games', p.games);
end;
$$;

revoke execute on function public.iap_refund(text) from public;
grant  execute on function public.iap_refund(text) to anon, authenticated;

-- ─── ٣. الحساب المحذوف لا يعود مع نسخةٍ احتياطيّة ──────────────────────────
-- delete_own_account يحذف الصفّ الحيّ، والنسخ الأسبوعيّة تحفظ الحساب كما كان.
-- فاستعادةُ نسخةٍ قديمة كانت تعيد حساباً طلب صاحبه حذفه. الآن يُسجَّل معرّفه
-- (uuid وحده، لا بريد ولا اسم) في deleted_accounts، وهي تُنسخ مع كلّ نسخة؛
-- وأيُّ استعادةٍ تحذف بعدها كلَّ معرّفٍ فيها:
--   delete from auth.users where id in (select user_id from public.deleted_accounts);
-- (ومدّةُ بقاء النسخ نفسها في R2 قرارٌ في Cloudflare وفي صفحة الخصوصيّة.)
create table public.deleted_accounts (
  user_id    uuid primary key,
  deleted_at timestamptz not null default now()
);
alter table public.deleted_accounts enable row level security;
-- لا سياسات.

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  insert into public.deleted_accounts (user_id) values (uid) on conflict do nothing;
  delete from auth.users where id = uid;
end;
$$;

revoke execute on function public.delete_own_account() from public;
grant  execute on function public.delete_own_account() to authenticated;
