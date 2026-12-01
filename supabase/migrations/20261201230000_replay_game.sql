/*
  إعادة اللعبة — طلب علي ١ ديسمبر ٢٠٢٦: «بامكان اللاعب ان يعيد لعب اللعبة التي
  اشتراها … نفس الفئات ونفس الاسئلة بالضبط».

  قراراته (١ ديسمبر ٢٠٢٦):
  - الإعادة **مجّانيّة** — لا تمسّ الرصيد.
  - **لا يُعاد إلّا ما اشتُري**: اللعبة المجّانيّة (هديّة التسجيل وكود الهديّة
    ورصيد المدير) لا تُعاد.
  - المنسحبة تُعاد كاملةً، وما يُسحب جديداً فيها **يثبت مع اللعبة** — فإعادتها
    ثانيةً تأخذ الأسئلة نفسها، ولا تصير لعبةٌ واحدة ألعاباً بلا حدّ.
  - نفس الفرق واللاعبين تلقائيّاً. والسؤال المعدَّل بنسخته الجديدة، والمحذوف
    يُسحب بدله من فئته ومستواه (هذان في المحرّك لا هنا).

  ١) عمودان على `sessions`:
     - `paid`: هل بدأت الجلسة برصيدٍ مشترى؟ يُحسب في `start_session` لحظة
       الخصم. الرصيد رقمٌ واحد لا يميّز مصدره، فالقاعدة: **المشترى يُستهلك
       أوّلاً** — ما بقي من المشترى (المشترى كلّه ناقص جلساتٍ مدفوعة سبقت) أكبر
       من صفر فالجلسة مدفوعة. فمن اشترى ثمّ لعب تُعاد لعبته، وهديّةُ التسجيل
       تبقى آخراً.
     - `replay_of`: الإعادة تشير إلى أصلها. والأصل وحده يُعاد (لا إعادة الإعادة).
  ٢) الحارس: العمودان لا يُكتبان بعد الإنشاء (سياسة update own تكتب أيّ عمود،
     فلولا هذا جعل اللاعب جلسته المجّانيّة «مدفوعة»).
  ٣) `start_replay`: تُنشئ جلسةً مفتوحة بلا خصم من أصلٍ مدفوعٍ منتهٍ.
  ٤) الإحصاء: الإعادة لا تُعدّ لعبةً في `admin_stats` ولا تدخل `admin_insights`
     (المجلس يعرف الأجوبة، فنتائجها تكذب على «أصعب سؤال»).
*/

/* ═══════════════ ١) العمودان ═══════════════ */

alter table public.sessions add column if not exists paid boolean not null default false;
alter table public.sessions
  add column if not exists replay_of uuid references public.sessions (id) on delete cascade;

create index if not exists sessions_replay_of on public.sessions (replay_of) where replay_of is not null;

comment on column public.sessions.paid is
  'بدأت برصيدٍ مشترى (ماي فاتورة أو آبل) — المشترى يُستهلك أوّلاً. وحدها تُعاد مجّاناً.';
comment on column public.sessions.replay_of is
  'إعادةٌ مجّانيّة للجلسة المشار إليها (start_replay). لا تُعدّ لعبةً في الإحصاء.';

/* ما بقي من الرصيد المشترى لحساب — داخليّة، لا تُمنح لأحد. */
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
    - (select count(*) from public.sessions s
        where s.user_id = p_user and s.paid and s.replay_of is null)
  )::integer;
$$;

revoke execute on function public.paid_games_left(uuid) from public, anon, authenticated;

/* الجلسات القائمة: محاكاة «المشترى أوّلاً» بترتيب الزمن — ما اشتُري قبل
   الجلسة ولم تستهلكه جلسةٌ مدفوعة سبقتها. قبل الحارس في (٢)، فهو يمنع هذا
   التحديث نفسه. */
do $$
declare
  r      record;
  bought integer;
  spent  integer;
begin
  for r in
    select s.id, s.user_id, s.created_at
      from public.sessions s
     where s.replay_of is null
     order by s.user_id, s.created_at
  loop
    select coalesce((select sum(p.games) from public.purchases p
                      where p.user_id = r.user_id and p.status = 'paid'
                        and coalesce(p.paid_at, p.created_at) <= r.created_at), 0)
         + coalesce((select sum(a.games) from public.apple_purchases a
                      where a.user_id = r.user_id
                        and coalesce(a.purchased_at, a.created_at) <= r.created_at), 0)
      into bought;
    select count(*) into spent
      from public.sessions s
     where s.user_id = r.user_id and s.paid and s.created_at < r.created_at;
    if bought - spent > 0 then
      update public.sessions set paid = true where id = r.id;
    end if;
  end loop;
end;
$$;

/* ═══════════════ ٢) الحارس ═══════════════ */

create or replace function public.sessions_lock_terminal()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'open' and new.status is distinct from old.status then
    raise exception 'session_closed' using
      hint = 'الجلسة المنتهية لا تُفتح ثانيةً';
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'session_owner_fixed';
  end if;
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'session_identity_fixed';
  end if;
  /* المدفوعيّة والأصل يُكتبان عند الإنشاء وحده — في start_session وstart_replay. */
  if new.paid is distinct from old.paid or new.replay_of is distinct from old.replay_of then
    raise exception 'session_origin_fixed';
  end if;
  return new;
end;
$$;

/* ═══════════════ ٣) start_session بالمدفوعيّة، وstart_replay ═══════════════ */

create or replace function public.start_session(initial_state jsonb)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing public.sessions;
  fresh    public.sessions;
  uid      uuid := (select auth.uid());
  is_paid  boolean;
begin
  -- استئناف قبل أي خصم: جلسة مفتوحة تُعاد كما هي (SPEC ٩ — نافذة الاستكمال).
  select * into existing
    from public.sessions
   where user_id = uid and status = 'open'
   limit 1;

  if found then
    return existing;
  end if;

  -- يُحسب قبل الخصم: المشترى يُستهلك أوّلاً.
  is_paid := public.paid_games_left(uid) > 0;

  -- الخصم والإنشاء في معاملة واحدة، والشرط داخل update نفسه.
  update public.profiles
     set games_balance = games_balance - 1
   where id = uid and games_balance > 0;

  if not found then
    raise exception 'no_balance' using
      hint = 'الرصيد صفر — إلى شاشة الشراء';
  end if;

  insert into public.sessions (user_id, state, paid)
  values (uid, initial_state, is_paid)
  returning * into fresh;

  return fresh;
end;
$$;

revoke execute on function public.start_session(jsonb) from public, anon;
grant  execute on function public.start_session(jsonb) to authenticated;

create or replace function public.start_replay(p_source uuid, initial_state jsonb)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing public.sessions;
  src      public.sessions;
  fresh    public.sessions;
  uid      uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  -- جلسةٌ مفتوحة تُستأنف أوّلاً كما في start_session: واحدةٌ مفتوحة لكلّ حساب.
  select * into existing
    from public.sessions
   where user_id = uid and status = 'open'
   limit 1;

  if found then
    return existing;
  end if;

  select * into src
    from public.sessions
   where id = p_source and user_id = uid;

  if not found or src.replay_of is not null or not src.paid
     or src.status not in ('finished', 'abandoned') then
    raise exception 'not_replayable';
  end if;

  -- بلا خصم: الإعادة مجّانيّة (قرار علي).
  insert into public.sessions (user_id, state, replay_of)
  values (uid, initial_state, src.id)
  returning * into fresh;

  return fresh;
end;
$$;

revoke execute on function public.start_replay(uuid, jsonb) from public, anon;
grant  execute on function public.start_replay(uuid, jsonb) to authenticated;

/* ═══════════════ ٤) الإحصاء بلا إعادات ═══════════════ */

create or replace function public.admin_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'users',        (select count(*) from auth.users),
    'balance',      (select coalesce(sum(p.games_balance), 0) from public.profiles p),
    'sessions',     (select count(*) from public.sessions s where s.replay_of is null),
    'open',         (select count(*) from public.sessions s where s.status = 'open' and s.replay_of is null),
    'finished',     (select count(*) from public.sessions s where s.status = 'finished' and s.replay_of is null),
    'abandoned',    (select count(*) from public.sessions s where s.status = 'abandoned' and s.replay_of is null),
    'codes',        (select count(*) from public.gift_codes),
    'redemptions',  (select count(*) from public.gift_redemptions),
    'played_today', (select count(*) from public.sessions s
                      where s.created_at >= date_trunc('day', now()) and s.replay_of is null)
  )
  where public.is_super();
$$;

revoke execute on function public.admin_stats() from public, anon;
grant  execute on function public.admin_stats() to authenticated;

create or replace function public.admin_insights(p_exclude_admins boolean default false)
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
  s as (
    select x.*,
           case when jsonb_typeof(x.state -> 's1Categories') = 'array'
                then x.state -> 's1Categories' else '[]'::jsonb end as cats,
           case when jsonb_typeof(x.state -> 'askedQuestionIds') = 'array'
                then x.state -> 'askedQuestionIds' else '[]'::jsonb end as asked
      from public.sessions x
     where x.replay_of is null
       and not (p_exclude_admins and exists (select 1 from public.admins a where a.id = x.user_id))
  ),
  acc as (
    select p.* from public.profiles p
     where not (p_exclude_admins and exists (select 1 from public.admins a where a.id = p.id))
  ),
  /* الجلسة المكتملة بفريقين ونتيجتين — ما عداها لا تُقاس نتيجته. */
  fin as (
    select s.*,
           public.jsonb_int(s.state -> 'teams' -> 0 -> 'score') as a,
           public.jsonb_int(s.state -> 'teams' -> 1 -> 'score') as b,
           public.jsonb_len(s.state -> 'teams' -> 0 -> 'players') as pa,
           public.jsonb_len(s.state -> 'teams' -> 1 -> 'players') as pb,
           public.jsonb_int(s.state -> 'startingTeam') as starter
      from s
     where s.status = 'finished'
       and jsonb_typeof(s.state -> 'teams') = 'array'
       and jsonb_array_length(s.state -> 'teams') = 2
  ),
  /* الأسماء القديمة لفئاتٍ أُعيدت تسميتها: الجلسة تحفظ الاسم لحظةَ لعبها،
     فبلا هذا تنقسم الفئة الواحدة صفّين ويسقط القديم «بلا تصنيف». */
  renamed(old, cur) as (
    values ('دين وسيرة', 'إسلامي'), ('رياضة وأرقام', 'رياضة عامة'),
           ('بريزون بريك', 'Prison break'), ('صراع العروش', 'Game of thrones'),
           ('بريكنغ باد', 'Breaking bad'), ('ديكستر', 'Dexter')
  ),
  picks as (
    select coalesce(r.cur, c ->> 'name') as name, s.status
      from s
     cross join jsonb_array_elements(s.cats) c
      left join renamed r on r.old = c ->> 'name'
     where coalesce(c ->> 'name', '') <> ''
  ),
  shown as (
    select q.value #>> '{}' as id from s, jsonb_array_elements(s.asked) q
  ),
  /* نتيجةُ كلّ سؤال (`state.results`، منذ ٢٣ سبتمبر ٢٠٢٦): ‏st المرحلة، ‏r ‏c/w/n. */
  res as (
    select x.key as id, public.jsonb_int(x.value -> 'st') as st, x.value ->> 'r' as r
      from s, jsonb_each(case when jsonb_typeof(s.state -> 'results') = 'object'
                              then s.state -> 'results' else '{}'::jsonb end) x
  ),
  resq as (
    select res.*, o.category, o.level, o.question, o.answer
      from res join public.question_overrides o on o.question_id = res.id
  ),
  /* لكلّ سؤال: كم عُرض وكم أُصيب — في الجولة الجماعية وحدها للمستوى: هي
     اللوح المتدرّج بالنقاط، والديربي والحق ما تلحق من السهل والمتوسط بمؤقّتٍ
     آخر. و«الأصعب» من المراحل كلّها. */
  perq as (
    select id, category, level, question, answer,
           count(*) as n, count(*) filter (where r = 'c') as c,
           count(*) filter (where st = 1) as n1, count(*) filter (where st = 1 and r = 'c') as c1
      from resq group by id, category, level, question, answer
  ),
  /* الفئة القابلة للّعب: غير مخفيّة، وفي كلّ مستوياتها الأربعة سؤالٌ حيّ. */
  playable as (
    select o.category as name
      from public.question_overrides o
      left join public.question_flags f on f.question_id = o.question_id
     where f.status is null or f.status = 'ok'
     group by o.category
    having count(distinct o.level) >= 4
  )
  select jsonb_build_object(
    'generated_at', now(),
    'exclude_admins', p_exclude_admins,

    'overview', jsonb_build_object(
      'accounts',        (select count(*) from acc),
      'accounts_7d',     (select count(*) from acc where acc.created_at >= now() - interval '7 days'),
      'accounts_30d',    (select count(*) from acc where acc.created_at >= now() - interval '30 days'),
      'players',         (select count(distinct s.user_id) from s),
      'returning',       (select count(*) from (select s.user_id from s group by 1 having count(*) >= 2) r),
      'sessions',        (select count(*) from s),
      'finished',        (select count(*) from s where s.status = 'finished'),
      'abandoned',       (select count(*) from s where s.status = 'abandoned'),
      'open',            (select count(*) from s where s.status not in ('finished', 'abandoned')),
      'sessions_7d',     (select count(*) from s where s.created_at >= now() - interval '7 days'),
      'sessions_30d',    (select count(*) from s where s.created_at >= now() - interval '30 days'),
      'median_minutes',  (select round(percentile_cont(0.5) within group (
                             order by extract(epoch from (s.updated_at - s.created_at)) / 60)::numeric, 0)
                            from s where s.status = 'finished'),
      'questions_shown', (select count(*) from shown),
      'avg_questions',   (select round(avg(jsonb_array_length(s.asked)), 0) from s where s.status = 'finished'),
      'reports',         (select count(*) from public.question_reports r
                           where not (p_exclude_admins and exists (select 1 from public.admins a where a.id = r.user_id))),
      'redemptions',     (select count(*) from public.gift_redemptions)
    ),

    /* «أيّ فئةٍ اختيرت أكثر» — الستّ التي يختارها اللاعبون للّوح في الإعداد. */
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.name, 'group', t.grp, 'picks', t.n, 'finished', t.f)
                       order by t.n desc, t.name)
        from (select p.name, c.group_name as grp, count(*) as n,
                     count(*) filter (where p.status = 'finished') as f
                from picks p left join public.categories c on c.name = p.name
               group by p.name, c.group_name) t
    ), '[]'::jsonb),

    'groups', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.grp, 'picks', t.n) order by t.n desc)
        from (select coalesce(c.group_name, 'بلا تصنيف') as grp, count(*) as n
                from picks p left join public.categories c on c.name = p.name
               group by 1) t
    ), '[]'::jsonb),

    /* قابلةٌ للّعب ولم يخترها أحد. */
    'never_picked', coalesce((
      select jsonb_agg(c.name order by c.name)
        from public.categories c
        join playable pl on pl.name = c.name
       where not coalesce(c.hidden, false)
         and not exists (select 1 from picks p where p.name = c.name)
    ), '[]'::jsonb),

    /* ما ظهر فعلاً على الشاشة في المراحل كلّها (الديربي والحق ما تلحق تسحب من
       فئاتٍ غير الستّ). */
    'shown_by_category', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.category, 'n', t.n) order by t.n desc)
        from (select o.category, count(*) as n
                from shown join public.question_overrides o on o.question_id = shown.id
               group by 1) t
    ), '[]'::jsonb),

    'shown_by_level', coalesce((
      select jsonb_object_agg(t.level, t.n)
        from (select o.level, count(*) as n
                from shown join public.question_overrides o on o.question_id = shown.id
               group by 1) t
    ), '{}'::jsonb),

    'by_day', (
      select jsonb_agg(jsonb_build_object('day', d.day, 'n', coalesce(c.n, 0), 'finished', coalesce(c.f, 0))
                       order by d.day)
        from generate_series((now() at time zone tz)::date - 29, (now() at time zone tz)::date, '1 day') as d(day)
        left join (select (s.created_at at time zone tz)::date as day, count(*) as n,
                          count(*) filter (where s.status = 'finished') as f
                     from s group by 1) c on c.day = d.day
    ),

    'by_hour', (
      select jsonb_agg(coalesce(c.n, 0) order by h.h)
        from generate_series(0, 23) as h(h)
        left join (select extract(hour from s.created_at at time zone tz)::int as h, count(*) as n
                     from s group by 1) c on c.h = h.h
    ),

    /* 0 = الأحد، كما في `extract(dow)`. */
    'by_weekday', (
      select jsonb_agg(coalesce(c.n, 0) order by w.w)
        from generate_series(0, 6) as w(w)
        left join (select extract(dow from s.created_at at time zone tz)::int as w, count(*) as n
                     from s group by 1) c on c.w = w.w
    ),

    'games', jsonb_build_object(
      'measured',      (select count(*) from fin),
      'avg_players',   (select round(avg(fin.pa + fin.pb), 1) from fin),
      'team_sizes',    coalesce((
                         select jsonb_agg(jsonb_build_object('size', t.size, 'n', t.n) order by t.n desc)
                           from (select least(fin.pa, fin.pb) || '×' || greatest(fin.pa, fin.pb) as size,
                                        count(*) as n
                                   from fin group by 1) t), '[]'::jsonb),
      'avg_winner',    (select round(avg(greatest(fin.a, fin.b)), 0) from fin),
      'avg_loser',     (select round(avg(least(fin.a, fin.b)), 0) from fin),
      'avg_margin',    (select round(avg(abs(fin.a - fin.b)), 0) from fin),
      'starter_wins',  (select count(*) from fin
                         where fin.a <> fin.b and (fin.a > fin.b) = (fin.starter = 0)),
      'decided',       (select count(*) from fin where fin.a <> fin.b),
      'tiebreaks',     (select count(*) from fin
                         where coalesce(public.jsonb_int(fin.state -> 'stagePoints' -> 'tie' -> 0), 0) <> 0
                            or coalesce(public.jsonb_int(fin.state -> 'stagePoints' -> 'tie' -> 1), 0) <> 0),
      /* متوسّط نقاط الفريق الواحد في كلّ مرحلة — أين تُكسب اللعبة. */
      'stage_avg',     (select jsonb_build_object(
                          's1', round(avg((public.jsonb_int(fin.state -> 'stagePoints' -> 's1' -> 0)
                                         + public.jsonb_int(fin.state -> 'stagePoints' -> 's1' -> 1)) / 2.0), 0),
                          's2', round(avg((public.jsonb_int(fin.state -> 'stagePoints' -> 's2' -> 0)
                                         + public.jsonb_int(fin.state -> 'stagePoints' -> 's2' -> 1)) / 2.0), 0),
                          's3', round(avg((public.jsonb_int(fin.state -> 'stagePoints' -> 's3' -> 0)
                                         + public.jsonb_int(fin.state -> 'stagePoints' -> 's3' -> 1)) / 2.0), 0))
                          from fin where jsonb_typeof(fin.state -> 'stagePoints') = 'object'),
      's3_correct',    (select coalesce(sum(public.jsonb_int(fin.state -> 's3Counts' -> 'correct' -> 0)
                                          + public.jsonb_int(fin.state -> 's3Counts' -> 'correct' -> 1)), 0)
                          from fin where jsonb_typeof(fin.state -> 's3Counts') = 'object'),
      's3_wrong',      (select coalesce(sum(public.jsonb_int(fin.state -> 's3Counts' -> 'wrong' -> 0)
                                          + public.jsonb_int(fin.state -> 's3Counts' -> 'wrong' -> 1)), 0)
                          from fin where jsonb_typeof(fin.state -> 's3Counts') = 'object')
    ),

    'results', jsonb_build_object(
      'measured',  (select count(*) from res),
      'sessions',  (select count(*) from s where jsonb_typeof(s.state -> 'results') = 'object'
                                              and s.state -> 'results' <> '{}'::jsonb),
      'by_stage',  coalesce((
                     select jsonb_agg(jsonb_build_object('st', t.st, 'n', t.n, 'c', t.c, 'w', t.w) order by t.st)
                       from (select st, count(*) as n, count(*) filter (where r = 'c') as c,
                                    count(*) filter (where r = 'w') as w
                               from res group by st) t), '[]'::jsonb),
      'by_level',  coalesce((
                     select jsonb_agg(jsonb_build_object('level', t.level, 'n', t.n, 'c', t.c))
                       from (select level, count(*) as n, count(*) filter (where r = 'c') as c
                               from resq where st = 1 group by level) t), '[]'::jsonb),
      /* نسبة الإصابة لكلّ فئة في اللوح — بخمسة أسئلةٍ محكومة على الأقلّ. */
      'by_category', coalesce((
                     select jsonb_agg(jsonb_build_object('name', t.category, 'n', t.n, 'c', t.c)
                                      order by t.c::numeric / t.n, t.n desc)
                       from (select category, count(*) as n, count(*) filter (where r = 'c') as c
                               from resq where st = 1 group by category having count(*) >= 5) t), '[]'::jsonb),
      /* الأصعب: عُرض مرّتين على الأقلّ وأُصيب في النصف أو أقلّ — وإلّا امتلأت
         القائمة في أوّل الأيّام بأسئلةٍ أصابها الجميع لأنّها الوحيدة المعروضة مرّتين. */
      'hardest',   coalesce((
                     select jsonb_agg(to_jsonb(t) order by t.c::numeric / t.n, t.n desc)
                       from (select id, category, level, question, answer, n, c from perq
                              where n >= 2 and c::numeric / n <= 0.5
                              order by c::numeric / n, n desc limit 20) t), '[]'::jsonb),
      /* مستوىً يحتاج مراجعة: «سهل» يُخطئه أكثرهم، و«صعب/تعجيزي» يُصيبه أكثرهم —
         في اللوح وحده وبثلاث مرّاتٍ على الأقلّ. */
      'too_hard',  coalesce((
                     select jsonb_agg(to_jsonb(t) order by t.c1::numeric / t.n1)
                       from (select id, category, level, question, answer, n1, c1 from perq
                              where level = 'سهل' and n1 >= 3 and c1::numeric / n1 <= 0.34
                              limit 30) t), '[]'::jsonb),
      'too_easy',  coalesce((
                     select jsonb_agg(to_jsonb(t) order by t.c1::numeric / t.n1 desc)
                       from (select id, category, level, question, answer, n1, c1 from perq
                              where level in ('صعب', 'تعجيزي') and n1 >= 3 and c1::numeric / n1 >= 0.8
                              limit 30) t), '[]'::jsonb)
    ),

    /* أين يُترك اللعب: طورُ الجلسة المنسحبة لحظة إغلاقها. */
    'abandoned_at', coalesce((
      select jsonb_agg(jsonb_build_object('phase', t.phase, 'n', t.n) order by t.n desc)
        from (select coalesce(s.state ->> 'phase', '—') as phase, count(*) as n
                from s where s.status = 'abandoned' group by 1) t
    ), '[]'::jsonb),

    'top_accounts', coalesce((
      select jsonb_agg(jsonb_build_object('email', t.email, 'sessions', t.n, 'finished', t.f, 'last', t.last)
                       order by t.n desc)
        from (select u.email, count(*) as n, count(*) filter (where s.status = 'finished') as f,
                     max(s.created_at) as last
                from s join auth.users u on u.id = s.user_id
               group by u.email
               order by count(*) desc
               limit 10) t
    ), '[]'::jsonb)
  )
  into out;

  return out;
end;
$$;

revoke execute on function public.admin_insights(boolean) from public, anon;
grant  execute on function public.admin_insights(boolean) to authenticated;
