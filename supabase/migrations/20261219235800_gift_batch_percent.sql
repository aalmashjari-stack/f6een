-- دفعة الأكواد نوعان: ألعاب مجانية أو خصم بنسبة — طلب علي ١٩ ديسمبر ٢٠٢٦.
--
-- كالكود المفرد: واحدٌ من النوعين فقط. و`redeem_gift_code` تعرف النوعين أصلاً فلا تتغيّر.

alter table public.gift_code_batches alter column games drop not null;
alter table public.gift_code_batches
  add column percent integer check (percent between 1 and 90);
alter table public.gift_code_batches
  add constraint gift_code_batches_one_kind check ((games is null) <> (percent is null));

-- ─── ١. التوليد ──────────────────────────────────────────────────────────
-- الخماسيّة تُحذف لا تُترك: نداءٌ بخمسة معاملات مع دالّتين بالاسم نفسه ملتبس.
-- واللوحة القديمة تنادي بخمسةٍ بأسمائها، فتصيب هذه بلا p_percent حتى يُنشر الجديد.
drop function public.admin_create_gift_batch(text, integer, integer, timestamptz, text);

create function public.admin_create_gift_batch(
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

  insert into public.gift_code_batches (owner, games, percent, expires_at)
  values (who, p_games, p_percent, p_expires)
  returning id into bid;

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

revoke execute on function public.admin_create_gift_batch(text, integer, integer, timestamptz, text, integer) from public, anon;
grant  execute on function public.admin_create_gift_batch(text, integer, integer, timestamptz, text, integer) to authenticated;

-- ─── ٢. سطرٌ لكلّ دفعة، ومعه من دفعوا بخصمها وكم ─────────────────────────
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
  paid_amount numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.owner, b.games, b.percent, b.expires_at, b.stopped_at, b.created_at,
         count(g.code)::integer, coalesce(sum(g.redeemed_total), 0)::integer,
         coalesce(sum(s.n), 0)::integer, coalesce(sum(s.total), 0)
    from public.gift_code_batches b
    left join public.gift_codes g on g.batch_id = b.id
    left join (select p.code, count(*) n, sum(p.amount) total
                 from public.purchases p
                where p.status = 'paid' and p.code is not null
                group by p.code) s on s.code = g.code
   where public.is_super()
   group by b.id
   order by b.created_at desc;
$$;

revoke execute on function public.admin_gift_batches() from public, anon;
grant  execute on function public.admin_gift_batches() to authenticated;
