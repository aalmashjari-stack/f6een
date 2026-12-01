-- الإشعارات (Push) — المرحلة الأولى: السباكة وإعلاناتُ المدير للجميع.
-- طلب علي ١ ديسمبر ٢٠٢٦، بالتصميم الذي وافق عليه ٨ سبتمبر ٢٠٢٦ وانتظر
-- عضويّة آبل المدفوعة (مفعّلة ٢٩ نوفمبر).
--
-- **لا service_role في الشيفرة.** المرسِل (`POST /api/push` في server.js) ينادي
-- الدوالّ أدناه **بجلسة المدير نفسه**، فـ`is_super()` تحرس القراءة كما تحرس
-- كلّ نداءٍ ماليّ أو حسابيّ. والجدول بلا سياسة واحدة: لا يُقرأ ولا يُكتب إلّا
-- عبر هذه الدوالّ.

create table public.device_tokens (
  -- رمز APNs ستّ‑عشريّ (64 حرفاً اليوم)؛ الحدّان يتّسعان لتغيّره ويمنعان العبث.
  token      text primary key check (length(token) between 32 and 256 and token ~ '^[0-9A-Za-z_:.-]+$'),
  user_id    uuid not null references auth.users (id) on delete cascade,
  platform   text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);

create index device_tokens_user on public.device_tokens (user_id);

alter table public.device_tokens enable row level security;
-- (لا سياسات: الوصول كلّه عبر الدوالّ security definer أدناه.)

-- سجلّ الإعلانات المرسَلة — يراه المدير العامّ في لسان «الإشعارات».
create table public.push_log (
  id         bigint generated always as identity primary key,
  title      text not null check (length(title) between 1 and 120),
  body       text not null check (length(body) between 1 and 500),
  sent_by    uuid references auth.users (id) on delete set null,
  sent_at    timestamptz not null default now(),
  targets    integer not null default 0,
  delivered  integer not null default 0,
  failed     integer not null default 0
);

alter table public.push_log enable row level security;

-- يسجّل الجهازُ رمزَه لصاحب الجلسة. الرمزُ للجهاز لا للحساب: من خرج ودخل
-- غيرُه على الجهاز نفسه انتقل الرمز إليه (upsert)، فلا يصل إشعارُ حسابٍ
-- إلى جهازٍ لم يعد صاحبُه عليه. وعشرةُ أجهزةٍ للحساب حدٌّ: يُحذف الأقدم.
create function public.register_device_token(p_token text, p_platform text default 'ios')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;

  insert into public.device_tokens as d (token, user_id, platform)
  values (p_token, me, p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, last_seen = now();

  delete from public.device_tokens
   where user_id = me
     and token not in (
       select token from public.device_tokens
        where user_id = me
        order by last_seen desc
        limit 10
     );
end;
$$;

revoke execute on function public.register_device_token(text, text) from public, anon;
grant  execute on function public.register_device_token(text, text) to authenticated;

-- يُطفئ الجهازُ إشعاراته (مفتاح «حسابي» أو الخروج): يحذف رمزه هو وحده.
create function public.unregister_device_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.device_tokens
   where token = p_token and user_id = (select auth.uid());
$$;

revoke execute on function public.unregister_device_token(text) from public, anon;
grant  execute on function public.unregister_device_token(text) to authenticated;

-- الرموز كلّها للمرسِل — للمدير العامّ وحده.
create function public.push_targets()
returns table (token text, platform text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;
  return query select d.token, d.platform from public.device_tokens d;
end;
$$;

revoke execute on function public.push_targets() from public, anon;
grant  execute on function public.push_targets() to authenticated;

-- ما ردّت آبل بأنّه لم يعد صالحاً (410 Unregistered / BadDeviceToken) يُحذف.
create function public.push_drop_tokens(p_tokens text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;
  delete from public.device_tokens where token = any (p_tokens);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.push_drop_tokens(text[]) from public, anon;
grant  execute on function public.push_drop_tokens(text[]) to authenticated;

-- يُسجَّل الإعلانُ بعد إرساله بأرقامه.
create function public.push_log_add(
  p_title text, p_body text, p_targets integer, p_delivered integer, p_failed integer
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id bigint;
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;
  insert into public.push_log (title, body, sent_by, targets, delivered, failed)
  values (p_title, p_body, (select auth.uid()), p_targets, p_delivered, p_failed)
  returning id into new_id;
  return new_id;
end;
$$;

revoke execute on function public.push_log_add(text, text, integer, integer, integer) from public, anon;
grant  execute on function public.push_log_add(text, text, integer, integer, integer) to authenticated;

-- لسان «الإشعارات»: عددُ الأجهزة المسجّلة، والإعلاناتُ الأخيرة.
create function public.admin_push_overview()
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
  return jsonb_build_object(
    'devices', (select count(*) from public.device_tokens),
    'users',   (select count(distinct user_id) from public.device_tokens),
    'log', coalesce((
      select jsonb_agg(row_to_json(l) order by l.sent_at desc)
      from (select id, title, body, sent_at, targets, delivered, failed
              from public.push_log order by sent_at desc limit 50) l
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.admin_push_overview() from public, anon;
grant  execute on function public.admin_push_overview() to authenticated;
