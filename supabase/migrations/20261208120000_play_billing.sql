-- شراء Google Play داخل التطبيق (Play Billing) — قرار علي ٨ ديسمبر ٢٠٢٦.
--
-- نظيرُ `20261129120000_apple_iap.sql`. الموقع والآيفون على ماي فاتورة،
-- وأندرويد على شراء Google (شرطُ Play للمحتوى الرقميّ)، والرصيدُ واحدٌ في
-- `profiles.games_balance`. والقاعدة الحاكمة نفسها: **العميل لا يكتب رصيداً**.
-- التطبيق يرسل الشراء كما سلّمته Google (`originalJson` وتوقيعه)، والقاعدة:
--   ١. تطلب التحقّق من توقيعه من `https://f6een.com/api/google/verify`
--      (`googlePlay.mjs` — Postgres لا يتحقّق من RSA، والمحقّق بلا أسرار:
--      مفتاح Play علنيّ).
--   ٢. تتحقّق من التطبيق والسلعة والحالة، ومن أنّ الشراء **لهذا الحساب**
--      (`obfuscatedAccountId` = معرّف المستخدم، يضعه التطبيق عند الشراء).
--   ٣. تضيف الرصيد مرّةً واحدة: `purchase_token` مفتاحٌ أساسيّ.
--
-- السلع بمعرّفات آبل نفسها (`iap_products`)، فجدولُ «السلعة ← الألعاب» واحد.
-- والاسترداد من Google (Voided Purchases API) لم يُبنَ: يحتاج حساب خدمة.

create table public.play_purchases (
  purchase_token text primary key,
  order_id       text,
  user_id        uuid not null references auth.users (id) on delete cascade,
  product_id     text not null,
  games          integer not null check (games > 0),
  purchased_at   timestamptz,
  created_at     timestamptz not null default now()
);

comment on table public.play_purchases is
  'كلّ شراءٍ من Google Play أُضيف رصيده. المفتاح purchase_token فلا يُضاف مرّتين. order_id يغيب في مشتريات المختبِرين.';

create index play_purchases_user on public.play_purchases (user_id, created_at);

alter table public.play_purchases enable row level security;

create policy "play_purchases: read own"
  on public.play_purchases for select
  using ((select auth.uid()) = user_id);

create policy "play_purchases: super read"
  on public.play_purchases for select
  using ((select public.is_super()));

-- يُرجع {status: 'credited'|'already', games} كـiap_redeem. 'already' = أُضيف
-- من قبل لهذا الحساب نفسه — فيستهلكه التطبيق عند Google بلا إضافةٍ ثانية.
create function public.play_redeem(p_data text, p_sig text)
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
  if p_data is null or p_sig is null or length(p_data) > 8000 or length(p_sig) > 2000 then
    raise exception 'iap_invalid';
  end if;

  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000');
  select * into r from extensions.http((
    'POST',
    'https://f6een.com/api/google/verify',
    array[]::extensions.http_header[],
    'application/json',
    jsonb_build_object('data', p_data, 'sig', p_sig)::text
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

  if t ->> 'packageName' is distinct from 'com.f6een.app' then
    raise exception 'iap_invalid: package';
  end if;
  -- 0 = مدفوع. 4 = معلَّق (نقداً في متجر مثلاً) — لم يُدفع بعد فلا يُضاف.
  if coalesce(t ->> 'purchaseState', '') <> '0' then
    raise exception 'iap_invalid: state';
  end if;
  if coalesce(t ->> 'purchaseToken', '') = '' then
    raise exception 'iap_invalid: token';
  end if;
  -- الشراء لهذا الحساب: التطبيق يضع معرّف المستخدم في obfuscatedAccountId عند
  -- الشراء. فشراءُ غيرِه — ولو صحّ توقيعه — لا يُضاف هنا.
  if lower(coalesce(t ->> 'obfuscatedAccountId', '')) <> uid::text then
    raise exception 'iap_wrong_account';
  end if;

  select games into g from public.iap_products where product_id = t ->> 'productId';
  if g is null then
    raise exception 'iap_unknown_product';
  end if;
  g := g * greatest(coalesce((t ->> 'quantity')::integer, 1), 1);

  insert into public.play_purchases (
    purchase_token, order_id, user_id, product_id, games, purchased_at
  ) values (
    t ->> 'purchaseToken', t ->> 'orderId', uid, t ->> 'productId', g,
    to_timestamp((t ->> 'purchaseTime')::bigint / 1000.0)
  )
  on conflict (purchase_token) do nothing;
  get diagnostics n = row_count;

  if n = 0 then
    select user_id into prev from public.play_purchases where purchase_token = t ->> 'purchaseToken';
    if prev is distinct from uid then
      raise exception 'iap_wrong_account';
    end if;
    return jsonb_build_object('status', 'already', 'games', g);
  end if;

  update public.profiles set games_balance = games_balance + g where id = uid;
  return jsonb_build_object('status', 'credited', 'games', g);
end;
$$;

revoke execute on function public.play_redeem(text, text) from public, anon;
grant  execute on function public.play_redeem(text, text) to authenticated;

-- ما بقي من الرصيد المشترى (المشترى يُستهلك أوّلاً ويُعاد مجّاناً — replay_game):
-- مشتريات Google رصيدٌ مشترى كماي فاتورة وآبل. نسخةُ 20261201230000 مع سطر Play.
create or replace function public.paid_games_left(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (
      coalesce((select sum(p.games) from public.purchases p
                 where p.user_id = p_user and p.status = 'paid'), 0)
    + coalesce((select sum(a.games) from public.apple_purchases a
                 where a.user_id = p_user), 0)
    + coalesce((select sum(g.games) from public.play_purchases g
                 where g.user_id = p_user), 0)
    - (select count(*) from public.sessions s
        where s.user_id = p_user and s.paid and s.replay_of is null)
  )::integer;
$$;

revoke execute on function public.paid_games_left(uuid) from public, anon, authenticated;
