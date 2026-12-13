-- نافذة «فئة جديدة» من القاعدة لا من الشيفرة — طلب علي ١٣ ديسمبر ٢٠٢٦.
--
-- كانت النافذة (PR #413) مكتوبةً في الحزمة، فإعلانُ فئةٍ أو راعٍ جديد في
-- التطبيقين ينتظر بناءً ومراجعة متجرين. الآن: صفٌّ واحد هنا يحرّره المدير
-- العامّ من لسان «الإعلان»، والتطبيق يقرؤه عند الفتح.
--
-- **صفٌّ واحد** (id = 1): إعلانٌ واحد في وقتٍ واحد، كما طلب.
-- **`key` يتبدّل حين تتبدّل الفئة**: الجهاز يحفظ آخر مفتاحٍ أغلقه، فإعلانُ
-- فئةٍ جديدة يظهر لمن أغلق السابق؛ وتصحيحُ رابطٍ أو شعارٍ لا يعيد إظهاره.

create table if not exists public.news (
  id            smallint primary key default 1 check (id = 1),
  key           text not null,
  active        boolean not null default true,
  category      text not null check (char_length(btrim(category)) between 1 and 60),
  -- null = صورة الفئة نفسها (categories.art_url)
  art_url       text,
  sponsor_name  text check (sponsor_name is null or char_length(sponsor_name) <= 60),
  sponsor_logo  text,
  sponsor_url   text,
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users (id) on delete set null
);

comment on table public.news is
  'نافذة «فئة جديدة» عند فتح التطبيق — صفٌّ واحد يحرّره المدير العامّ؛ يقرؤه الجميع عبر current_news().';

alter table public.news enable row level security;
-- لا سياسات: القراءة والكتابة من الدالّتين وحدهما.

-- الصور: من دلو art (كما في الأسئلة والفئات) أو ملفٌّ مشحون في public/sponsors/.
-- والرابط https وبلا حروفٍ تكسر الخاصّيّة أو CSS.
create or replace function public.news_image_ok(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or public.is_art_ref(p) or p ~ '^/sponsors/[A-Za-z0-9._-]+$'
$$;

create or replace function public.current_news()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'key', n.key,
           'active', n.active,
           'category', n.category,
           'art', coalesce(n.art_url, c.art_url),
           'art_url', n.art_url,
           'sponsor_name', n.sponsor_name,
           'sponsor_logo', n.sponsor_logo,
           'sponsor_url', n.sponsor_url,
           'updated_at', n.updated_at)
    from public.news n
    left join public.categories c on c.name = n.category
   where n.id = 1
$$;

revoke execute on function public.current_news() from public;
grant  execute on function public.current_news() to anon, authenticated;

create or replace function public.admin_set_news(
  p_active boolean,
  p_category text,
  p_art_url text,
  p_sponsor_name text,
  p_sponsor_logo text,
  p_sponsor_url text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  cat  text := btrim(coalesce(p_category, ''));
  art  text := nullif(btrim(coalesce(p_art_url, '')), '');
  nm   text := nullif(btrim(coalesce(p_sponsor_name, '')), '');
  logo text := nullif(btrim(coalesce(p_sponsor_logo, '')), '');
  url  text := nullif(btrim(coalesce(p_sponsor_url, '')), '');
  prev public.news;
  k    text;
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;
  if char_length(cat) not between 1 and 60 then
    raise exception 'bad_news' using hint = 'اسم الفئة مطلوب';
  end if;
  if not public.news_image_ok(art) or not public.news_image_ok(logo) then
    raise exception 'bad_image_url' using hint = 'الصورة من دلو art فقط';
  end if;
  if nm is not null and char_length(nm) > 60 then
    raise exception 'bad_news' using hint = 'اسم الراعي 60 حرفاً على الأكثر';
  end if;
  if url is not null and (char_length(url) > 300 or url !~ '^https://[^[:space:]"''()\\<>]+$') then
    raise exception 'bad_news' using hint = 'الرابط يبدأ بـhttps://';
  end if;

  select * into prev from public.news where id = 1;
  k := case
         when prev.id is not null and prev.category = cat then prev.key
         else 'n' || to_char(now(), 'YYYYMMDDHH24MISS')
       end;

  insert into public.news as n (id, key, active, category, art_url, sponsor_name, sponsor_logo, sponsor_url, updated_at, updated_by)
  values (1, k, coalesce(p_active, true), cat, art, nm, logo, url, now(), auth.uid())
  on conflict (id) do update
     set key = excluded.key, active = excluded.active, category = excluded.category,
         art_url = excluded.art_url, sponsor_name = excluded.sponsor_name,
         sponsor_logo = excluded.sponsor_logo, sponsor_url = excluded.sponsor_url,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return k;
end;
$$;

revoke execute on function public.admin_set_news(boolean, text, text, text, text, text) from public, anon;
grant  execute on function public.admin_set_news(boolean, text, text, text, text, text) to authenticated;

-- البذرة: الإعلان القائم في الحزمة (PR #413) بمفتاحه نفسه، فمن أغلقه لا يراه ثانية.
insert into public.news (id, key, active, category, art_url, sponsor_name, sponsor_logo, sponsor_url)
values (1, 'travel-2026-12', true, 'سياحة وسفر', null, 'adventuresholic',
        '/sponsors/adventuresholic.png', 'https://www.instagram.com/stories/adventuresholic/')
on conflict (id) do nothing;
