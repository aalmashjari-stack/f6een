/* أربع فئات تدخل الديربي والحق ما تلحق بسهلها وحده (طلب علي ٢ يناير ٢٠٢٧).
   عمودٌ لا قائمةٌ في الشيفرة، كأخيه `derby`: إضافةُ فئةٍ بعدها بلا إصدار
   متجر. والتطبيق الأقدم لا يعرف العمود فيبقى يسحب سهلها ومتوسطها. */
alter table public.categories
  add column if not exists derby_easy_only boolean not null default false;

comment on column public.categories.derby_easy_only is
  'تدخل الفئةُ الديربي والحق ما تلحق بالسهل وحده. لا أثر له بلا `derby`، ولا يمسّ اللوح.';

/* شكل الإرجاع تغيّر فتُسقط وتُعاد. */
drop function if exists public.extra_categories();

create function public.extra_categories()
returns table (
  name text, art_url text, is_extra boolean, group_name text, group_sort integer,
  derby boolean, hidden boolean, sort integer,
  info_brief text, info_q text, info_a text,
  info_image text, info_answer_image text, derby_easy_only boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.name, c.art_url, c.is_extra, c.group_name, g.sort, c.derby, c.hidden, c.sort,
         c.info_brief, c.info_q, c.info_a, c.info_image, c.info_answer_image, c.derby_easy_only
  from public.categories c
  left join public.category_groups g on g.name = c.group_name
  order by c.created_at;
$$;

comment on function public.extra_categories() is
  'الفئات المضافة وصفوفُ الصور البديلة، ومعها تصنيفُ كلٍّ وترتيبُه وعضويّتُه في الديربي (وهل هي بالسهل وحده) واستبعادُه المؤقّت من اللوح وموضعُ الفئة داخل تصنيفها ونبذتُها وسؤالُها المثال وصورتاه. يقرؤها اللاعب واللوحة معاً.';

revoke execute on function public.extra_categories() from public, anon;
grant  execute on function public.extra_categories() to authenticated;

do $$
declare n integer;
begin
  update public.categories set derby_easy_only = true
   where derby and name in ('تاريخ وحضارات', 'أدب وفنون', 'معالم', 'لغة عربية');
  get diagnostics n = row_count;
  if n <> 4 then raise exception 'المتوقَّع أربع فئات والموجود %', n; end if;
end $$;
