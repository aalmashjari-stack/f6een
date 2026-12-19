-- صفحة الشركة وكوبونها من اللوحة — طلب علي ١٩ ديسمبر ٢٠٢٦.
--
-- كان اسم الشركة وشعارها في شيفرة الصفحة، فكلُّ تعاونٍ جديد يحتاج نشراً. صارا صفّاً
-- ببداية الكود، ترفعهما اللوحة، وتقرؤهما `f6een.com/gift`.

create table public.gift_partners (
  prefix     text primary key check (prefix ~ '^[A-Z0-9]{2,12}$'),
  name       text not null check (char_length(name) between 1 and 60),
  logo       text check (logo is null or public.is_art_ref(logo)),
  updated_at timestamptz not null default now()
);
alter table public.gift_partners enable row level security;
-- لا سياسات: الكتابة من دالّة المدير العامّ، والقراءة من `gift_page` صفّاً بعينه.

-- وسم الدفعة: أربعة رموز تلي الكود في رابط QR (`JIMMIS-4K7.A1B2`)، فتعرف الصفحة
-- هديّة الدفعة وتاريخها **بلا سؤالٍ عن الكود نفسه**: صفحةٌ عامّة تقول «هذا كود صحيح»
-- تفتح باب التخمين، والكود قصير.
alter table public.gift_code_batches add column prefix text, add column tag text;
update public.gift_code_batches b
   set tag = upper(left(b.id::text, 4)),
       prefix = (select split_part(g.code, '-', 1) from public.gift_codes g where g.batch_id = b.id limit 1);

-- ─── ١. التوليد: كما كان، ويكتب البداية والوسم ───────────────────────────
create or replace function public.admin_create_gift_batch(
  p_prefix  text,
  p_count   integer,
  p_games   integer default null,
  p_expires timestamptz default null,
  p_owner   text default null,
  p_percent integer default null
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
  if (p_games is null) = (p_percent is null) or p_games < 1 then
    raise exception 'bad_games';
  end if;
  if p_percent not between 1 and 90 then
    raise exception 'bad_percent';
  end if;

  bid := gen_random_uuid();
  insert into public.gift_code_batches (id, owner, games, percent, expires_at, prefix, tag)
  values (bid, who, p_games, p_percent, p_expires, pre, upper(left(bid::text, 4)));

  select case when count(*) + p_count > 300 then 4 else 3 end into size
    from public.gift_codes g where g.code like pre || '-%';

  while made < p_count loop
    b := uuid_send(gen_random_uuid());
    c := '';
    for n in 0 .. size - 1 loop
      c := c || substr(abc, (get_byte(b, n) & 31) + 1, 1);
    end loop;
    insert into public.gift_codes (code, games, percent, max_redemptions, expires_at, owner, batch_id)
    values (pre || '-' || c, p_games, p_percent, 1, p_expires, who, bid)
    on conflict (code) do nothing;
    if found then
      made := made + 1;
    end if;
  end loop;

  return bid;
end;
$$;

-- ─── ٢. سطر الدفعة، ومعه ما يلزم الصفحة والكوبون ─────────────────────────
drop function public.admin_gift_batches();

create function public.admin_gift_batches()
returns table (
  id          uuid,
  owner       text,
  games       integer,
  percent     integer,
  expires_at  timestamptz,
  stopped_at  timestamptz,
  created_at  timestamptz,
  total       integer,
  redeemed    integer,
  paid_count  integer,
  paid_amount numeric,
  prefix      text,
  tag         text,
  logo        text
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.owner, b.games, b.percent, b.expires_at, b.stopped_at, b.created_at,
         count(g.code)::integer, coalesce(sum(g.redeemed_total), 0)::integer,
         coalesce(sum(s.n), 0)::integer, coalesce(sum(s.total), 0),
         b.prefix, b.tag, gp.logo
    from public.gift_code_batches b
    left join public.gift_partners gp on gp.prefix = b.prefix
    left join public.gift_codes g on g.batch_id = b.id
    left join (select p.code, count(*) n, sum(p.amount) total
                 from public.purchases p
                where p.status = 'paid' and p.code is not null
                group by p.code) s on s.code = g.code
   where public.is_super()
   group by b.id, gp.logo
   order by b.created_at desc;
$$;

revoke execute on function public.admin_gift_batches() from public, anon;
grant  execute on function public.admin_gift_batches() to authenticated;

-- ─── ٣. اسم الشركة وشعارها ───────────────────────────────────────────────
-- بلا شعار (null) يبقى المحفوظ: دفعةٌ ثانية للشركة نفسها لا تحتاج رفعه من جديد.
create function public.admin_set_gift_partner(p_prefix text, p_name text, p_logo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pre text := upper(btrim(coalesce(p_prefix, '')));
  who text := btrim(coalesce(p_name, ''));
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;
  if pre !~ '^[A-Z0-9]{2,12}$' then
    raise exception 'bad_prefix';
  end if;
  if char_length(who) not between 1 and 60 then
    raise exception 'bad_partner_name';
  end if;
  if p_logo is not null and not public.is_art_ref(p_logo) then
    raise exception 'bad_logo';
  end if;
  insert into public.gift_partners as gp (prefix, name, logo)
  values (pre, who, p_logo)
  on conflict (prefix) do update
     set name = excluded.name, logo = coalesce(excluded.logo, gp.logo), updated_at = now();
end;
$$;

revoke execute on function public.admin_set_gift_partner(text, text, text) from public, anon;
grant  execute on function public.admin_set_gift_partner(text, text, text) to authenticated;

-- ─── ٤. ما تقرؤه الصفحة العامّة ──────────────────────────────────────────
-- البداية والوسم وحدهما، لا الكود: لا تكشف وجوده ولا استعماله ولا إيقاف الدفعة.
create function public.gift_page(p_prefix text, p_tag text default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'name', gp.name, 'logo', gp.logo,
           'games', b.games, 'percent', b.percent, 'expires_at', b.expires_at)
    from public.gift_partners gp
    left join public.gift_code_batches b on b.prefix = gp.prefix and b.tag = p_tag
   where gp.prefix = p_prefix
   limit 1;
$$;

revoke execute on function public.gift_page(text, text) from public;
grant  execute on function public.gift_page(text, text) to anon, authenticated;
