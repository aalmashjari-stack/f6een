-- شراء آبل داخل التطبيق (StoreKit 2) — طلب علي ٢٩ نوفمبر ٢٠٢٦ (SPEC §١٣ بند ٢).
--
-- الموقع يبقى على ماي فاتورة؛ والتطبيق على آيفون يشتري بشراء آبل، والرصيدُ
-- واحدٌ في `profiles.games_balance`. والقاعدة الحاكمة نفسها: **العميل لا يكتب
-- رصيداً**. التطبيق يرسل المعاملة الموقَّعة من آبل (JWS) كما هي، والقاعدة:
--   ١. تطلب التحقّق من توقيعها من `https://f6een.com/api/apple/verify`
--      (`appleJws.mjs` — Postgres لا يتحقّق من ECDSA، والمحقّق دالّةٌ صرفة
--      بلا أسرار: لا يُرجع إلّا ما وقّعته آبل فعلاً).
--   ٢. تتحقّق من التطبيق والمنتج، ومن أنّ المعاملة اشتُريت **لهذا الحساب**
--      (`appAccountToken` = معرّف المستخدم، يضعه التطبيق عند الشراء).
--   ٣. تضيف الرصيد مرّةً واحدة: `transaction_id` مفتاحٌ أساسيّ.
--
-- السعر عند آبل (App Store Connect) لا هنا — آبل هي من يحاسب؛ وهنا ما تساويه
-- كلُّ سلعةٍ من ألعاب.

-- ─── السلع: معرّف المنتج في App Store Connect ← عدد الألعاب ──────────────
create table public.iap_products (
  product_id text primary key,
  games      integer not null check (games > 0)
);

insert into public.iap_products (product_id, games) values
  ('com.f6een.app.games1', 1),
  ('com.f6een.app.games2', 2),
  ('com.f6een.app.games5', 5),
  ('com.f6een.app.games10', 10);

alter table public.iap_products enable row level security;
create policy "iap_products: read all" on public.iap_products for select using (true);

-- ─── المعاملات المستردّة ─────────────────────────────────────────────────
create table public.apple_purchases (
  transaction_id          text primary key,
  original_transaction_id text,
  user_id                 uuid not null references auth.users (id) on delete cascade,
  product_id              text not null,
  games                   integer not null check (games > 0),
  environment             text not null,
  price_milli             bigint,
  currency                text,
  purchased_at            timestamptz,
  created_at              timestamptz not null default now()
);

comment on table public.apple_purchases is
  'كلّ معاملة شراءٍ من آبل أُضيف رصيدها. المفتاح transaction_id فلا تُضاف مرّتين. environment: Production أو Sandbox (المراجِع وTestFlight يشتريان في Sandbox).';

create index apple_purchases_user on public.apple_purchases (user_id, created_at);

alter table public.apple_purchases enable row level security;

create policy "apple_purchases: read own"
  on public.apple_purchases for select
  using ((select auth.uid()) = user_id);

create policy "apple_purchases: super read"
  on public.apple_purchases for select
  using ((select public.is_super()));

-- ─── الاسترداد ───────────────────────────────────────────────────────────
-- يُرجع {status: 'credited'|'already', games}. 'already' = أُضيفت من قبل لهذا
-- الحساب نفسه — فيُنهي التطبيق المعاملة عند آبل بلا إضافةٍ ثانية.
create function public.iap_redeem(p_jws text)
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
  -- المعاملة لهذا الحساب: التطبيق يضع معرّف المستخدم في appAccountToken عند
  -- الشراء. فمعاملةُ غيرِه — ولو صحّ توقيعها — لا تُضاف هنا.
  if lower(coalesce(t ->> 'appAccountToken', '')) <> uid::text then
    raise exception 'iap_wrong_account';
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
