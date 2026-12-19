-- دفعات أكواد الهدية — طلب علي ١٩ ديسمبر ٢٠٢٦ (تعاونٌ مع مشروع تجاريّ).
--
-- المشروع يوزّع على زبائنه أكواداً مختلفة، كلُّ كودٍ لعبةٌ لحسابٍ واحد فقط.
-- فالكود المولَّد صفٌّ عاديّ في gift_codes بسقف 1، و`redeem_gift_code` لا تتغيّر.
-- والدفعة تجمعها: سطرٌ واحد في اللوحة، وتنزيلٌ واحد، وإيقافٌ واحد.
--
-- **لا قيد «كود واحد للحساب من الدفعة»** — قرار علي صراحةً: من جمع كودين يضيفهما.

create table public.gift_code_batches (
  id         uuid primary key default gen_random_uuid(),
  owner      text not null,
  games      integer not null check (games > 0),
  expires_at timestamptz,
  stopped_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.gift_code_batches enable row level security;
-- لا سياسات: القراءة والكتابة من دوالّ المدير العامّ وحدها.

alter table public.gift_codes
  add column batch_id uuid references public.gift_code_batches (id) on delete cascade;
create index gift_codes_batch_idx on public.gift_codes (batch_id) where batch_id is not null;

-- ─── ١. التوليد ──────────────────────────────────────────────────────────
-- الكود قصيرٌ ليُكتب باليد: JIMMIS-4K7 (طلب علي ١٩ ديسمبر ٢٠٢٦، وكان ثمانية رموز).
-- ثلاثة رموز من 32 (بلا O و0 وI و1)، وأربعةٌ إذا زادت أكواد البداية نفسها على 300:
-- فيبقى احتمال أن يصيب تخمينٌ واحد تحت 1٪، وللحساب خمس محاولات خاطئة في اليوم.
-- والعشوائيّة من gen_random_uuid، و32 قاسمٌ لـ256 فلا انحياز.
create function public.admin_create_gift_batch(
  p_prefix  text,
  p_count   integer,
  p_games   integer,
  p_expires timestamptz,
  p_owner   text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  abc  constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  pre  text := upper(btrim(coalesce(p_prefix, '')));
  who  text := btrim(coalesce(p_owner, ''));
  bid  uuid;
  b    bytea;
  c    text;
  made integer := 0;
  size integer;
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;
  if pre !~ '^[A-Z0-9]{2,12}$' then
    raise exception 'bad_prefix';
  end if;
  if who = '' then
    raise exception 'no_batch_owner';
  end if;
  if p_count is null or p_count not between 1 and 2000 then
    raise exception 'bad_batch_count';
  end if;
  if p_games is null or p_games < 1 then
    raise exception 'bad_games';
  end if;

  insert into public.gift_code_batches (owner, games, expires_at)
  values (who, p_games, p_expires)
  returning id into bid;

  select case when count(*) + p_count > 300 then 4 else 3 end into size
    from public.gift_codes g where g.code like pre || '-%';

  while made < p_count loop
    b := uuid_send(gen_random_uuid());
    c := '';
    for n in 0 .. size - 1 loop
      c := c || substr(abc, (get_byte(b, n) & 31) + 1, 1);
    end loop;
    insert into public.gift_codes (code, games, max_redemptions, expires_at, owner, batch_id)
    values (pre || '-' || c, p_games, 1, p_expires, who, bid)
    on conflict (code) do nothing;
    if found then
      made := made + 1;
    end if;
  end loop;

  return bid;
end;
$$;

revoke execute on function public.admin_create_gift_batch(text, integer, integer, timestamptz, text) from public, anon;
grant  execute on function public.admin_create_gift_batch(text, integer, integer, timestamptz, text) to authenticated;

-- ─── ٢. سطرٌ لكلّ دفعة ───────────────────────────────────────────────────
create function public.admin_gift_batches()
returns table (
  id         uuid,
  owner      text,
  games      integer,
  expires_at timestamptz,
  stopped_at timestamptz,
  created_at timestamptz,
  total      integer,
  redeemed   integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.owner, b.games, b.expires_at, b.stopped_at, b.created_at,
         count(g.code)::integer, coalesce(sum(g.redeemed_total), 0)::integer
    from public.gift_code_batches b
    left join public.gift_codes g on g.batch_id = b.id
   where public.is_super()
   group by b.id
   order by b.created_at desc;
$$;

revoke execute on function public.admin_gift_batches() from public, anon;
grant  execute on function public.admin_gift_batches() to authenticated;

-- ─── ٣. أكواد الدفعة للتنزيل ─────────────────────────────────────────────
-- jsonb واحد لا صفوف: PostgREST يقصّ الصفوف عند ألف، فتنقص الدفعة بصمت.
create function public.admin_gift_batch_codes(p_batch uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;
  return coalesce(
    (select jsonb_agg(jsonb_build_object('code', g.code, 'used', g.redeemed_total > 0) order by g.code)
       from public.gift_codes g where g.batch_id = p_batch),
    '[]'::jsonb);
end;
$$;

revoke execute on function public.admin_gift_batch_codes(uuid) from public, anon;
grant  execute on function public.admin_gift_batch_codes(uuid) to authenticated;

-- ─── ٤. الإيقاف والتشغيل ─────────────────────────────────────────────────
-- الإيقاف ينهي صلاحية الأكواد الآن، فتردّها `redeem_gift_code` بـcode_expired بلا
-- تعديلٍ فيها. والتاريخ الأصليّ محفوظ في الدفعة فيعود مع التشغيل.
-- ومن أضاف لعبته قبل الإيقاف تبقى له: الرصيد لا يُمسّ.
create function public.admin_stop_gift_batch(p_batch uuid, p_stop boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ends timestamptz;
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;

  update public.gift_code_batches
     set stopped_at = case when p_stop then now() end
   where id = p_batch
  returning expires_at into ends;
  if not found then
    raise exception 'no_such_batch';
  end if;

  update public.gift_codes
     set expires_at = case when p_stop then least(ends, now()) else ends end
   where batch_id = p_batch;
end;
$$;

revoke execute on function public.admin_stop_gift_batch(uuid, boolean) from public, anon;
grant  execute on function public.admin_stop_gift_batch(uuid, boolean) to authenticated;

-- ─── ٥. قائمة الأكواد المفردة بلا أكواد الدفعات ──────────────────────────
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
   where public.is_super() and g.batch_id is null
   order by g.created_at desc;
$$;

revoke execute on function public.admin_gift_codes() from public, anon;
grant  execute on function public.admin_gift_codes() to authenticated;
