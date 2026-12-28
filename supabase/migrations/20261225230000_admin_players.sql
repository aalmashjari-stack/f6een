-- قسم «اللاعبون والشراء» في لسان الإحصائيات — طلب علي ٢٥ ديسمبر ٢٠٢٦.
--
-- دالّةٌ مستقلّة لا حقولٌ في `admin_insights`: مصدرُها الحسابات والمشتريات لا
-- الجلسات، وتلك تُنسخ كاملةً مع كلّ تعديل.
--
-- • «دفع» = شراءٌ مدفوع من ماي فاتورة أو آبل (Production وحدها — المراجِع
--   وTestFlight يشتريان في Sandbox) أو Google Play.
-- • «حاول» = فتح فاتورةً في ماي فاتورة، أو دفع من أيّ متجر: المتجران لا
--   يسجّلان إلّا ما نجح.
-- • المبالغ بالدينار من ماي فاتورة وحدها.
-- • الألعاب المعادة (`replay_of`) لا تُعدّ، كبقيّة الإحصائيات. والأيّام
--   بتوقيت الكويت، والأسبوع من الأحد.

create function public.admin_players(p_exclude_admins boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz  constant text := 'Asia/Kuwait';
  out jsonb;
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;

  with
  acc as (
    select p.id, p.games_balance as balance, p.created_at as joined
      from public.profiles p
     where not (p_exclude_admins and exists (select 1 from public.admins a where a.id = p.id))
  ),
  plays as (
    select s.user_id, count(*) as n,
           count(*) filter (where s.status = 'finished') as finished,
           count(distinct (s.created_at at time zone tz)::date) as days,
           max(s.created_at) as last
      from public.sessions s
     where s.replay_of is null
     group by s.user_id
  ),
  web as (
    select p.*, coalesce(p.paid_at, p.created_at) as at from public.purchases p
  ),
  paid as (
    select w.user_id, w.at from web w where w.status = 'paid'
    union all
    select a.user_id, coalesce(a.purchased_at, a.created_at)
      from public.apple_purchases a where a.environment = 'Production'
    union all
    select g.user_id, coalesce(g.purchased_at, g.created_at) from public.play_purchases g
  ),
  last_paid as (select paid.user_id, max(paid.at) as at from paid group by paid.user_id),
  u as (
    select acc.*,
           coalesce(plays.n, 0) as n, coalesce(plays.finished, 0) as finished,
           coalesce(plays.days, 0) as days, plays.last,
           lp.at is not null as paid,
           lp.at is not null or exists (select 1 from web w where w.user_id = acc.id) as tried
      from acc
      left join plays on plays.user_id = acc.id
      left join last_paid lp on lp.user_id = acc.id
  ),
  /* حاول وما كمل: محاولاتُه بعد آخر شراءٍ نجح له — ومن دفع بعدها ليس هنا. */
  stuck as (
    select w.user_id, count(*) as tries, max(w.created_at) as last,
           (array_agg(w.games order by w.created_at desc))[1] as games,
           (array_agg(w.amount order by w.created_at desc))[1] as amount
      from web w
      join acc on acc.id = w.user_id
      left join last_paid lp on lp.user_id = w.user_id
     where w.status <> 'paid' and (lp.at is null or w.created_at > lp.at)
     group by w.user_id
  )
  select jsonb_build_object(
    'funnel', (
      select jsonb_build_object(
        'accounts', count(*),
        'played',   count(*) filter (where u.n >= 1),
        'finished', count(*) filter (where u.finished >= 1),
        'again',    count(*) filter (where u.n >= 2),
        'tried',    count(*) filter (where u.tried),
        'paid',     count(*) filter (where u.paid))
        from u),

    /* محاولات ماي فاتورة لكلّ باقة؛ والمدفوع بالدينار. */
    'packs', coalesce((
      select jsonb_agg(jsonb_build_object('games', t.games, 'tries', t.tries, 'paid', t.paid, 'kwd', t.kwd)
                       order by t.games)
        from (select w.games, count(*) as tries,
                     count(*) filter (where w.status = 'paid') as paid,
                     coalesce(sum(w.amount) filter (where w.status = 'paid'), 0) as kwd
                from web w join acc on acc.id = w.user_id
               group by w.games) t
    ), '[]'::jsonb),

    'stuck_total', (select count(*) from stuck),
    'stuck', coalesce((
      select jsonb_agg(jsonb_build_object('email', t.email, 'tries', t.tries, 'games', t.games,
                                          'amount', t.amount, 'last', t.last) order by t.last desc)
        from (select st.*, au.email::text as email
                from stuck st join auth.users au on au.id = st.user_id
               order by st.last desc limit 50) t
    ), '[]'::jsonb),

    /* الأربع لا تتداخل، ومجموعها كلّ الحسابات عدا من دفع ونفد رصيده. */
    'balance', (
      select jsonb_build_object(
        'out_unpaid',   count(*) filter (where u.balance = 0 and not u.paid),
        'never_played', count(*) filter (where u.balance > 0 and u.n = 0),
        'idle',         count(*) filter (where u.balance > 0 and u.last < now() - interval '14 days'),
        'active',       count(*) filter (where u.balance > 0 and u.last >= now() - interval '14 days'))
        from u),

    /* آخر ثمانية أسابيع تسجيل. «رجع» = لعب في يومٍ آخر غير أوّل يومٍ لعب فيه. */
    'weeks', (
      select jsonb_agg(jsonb_build_object('week', to_char(w.week, 'YYYY-MM-DD'), 'accounts', coalesce(c.n, 0),
                                          'played', coalesce(c.played, 0), 'back', coalesce(c.back, 0),
                                          'paid', coalesce(c.paid, 0)) order by w.week desc)
        from (select (now() at time zone tz)::date
                     - extract(dow from now() at time zone tz)::int - 7 * g as week
                from generate_series(0, 7) g) w
        left join (select (u.joined at time zone tz)::date
                          - extract(dow from u.joined at time zone tz)::int as week,
                          count(*) as n,
                          count(*) filter (where u.n >= 1) as played,
                          count(*) filter (where u.days >= 2) as back,
                          count(*) filter (where u.paid) as paid
                     from u group by 1) c on c.week = w.week
    )
  )
  into out;

  return out;
end;
$$;

revoke execute on function public.admin_players(boolean) from public, anon;
grant  execute on function public.admin_players(boolean) to authenticated;
