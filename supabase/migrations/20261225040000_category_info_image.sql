/* صورة المثال في نبذة (i) (علي ٢٥ ديسمبر ٢٠٢٦ على «زووم»: «الصورة مو موجودة»).
   في فئات الصور كان المثال وصفاً مكتوباً لصورةٍ لا تُرى. عمودان اختياريّان:
   صورة السؤال، وصورة الإجابة التي تحلّ محلّها عند الكشف. وما كان فارغاً
   فالنافذة كما كانت. */
alter table public.categories
  add column if not exists info_image        text,
  add column if not exists info_answer_image text;

alter table public.categories drop constraint if exists categories_info_image_ref;
alter table public.categories add constraint categories_info_image_ref check (
  (info_image is null or public.is_art_ref(info_image))
  and (info_answer_image is null or public.is_art_ref(info_answer_image))
);

comment on column public.categories.info_image is
  'صورة السؤال المثال في نبذة (i) — من دلو art. ليست صورةَ سؤالٍ في البنك.';
comment on column public.categories.info_answer_image is
  'صورة جواب المثال: تحلّ محلّ info_image عند كشف الإجابة.';

/* شكل الإرجاع تغيّر فتُسقط وتُعاد. */
drop function if exists public.extra_categories();

create function public.extra_categories()
returns table (
  name text, art_url text, is_extra boolean, group_name text, group_sort integer,
  derby boolean, hidden boolean, sort integer,
  info_brief text, info_q text, info_a text,
  info_image text, info_answer_image text
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.name, c.art_url, c.is_extra, c.group_name, g.sort, c.derby, c.hidden, c.sort,
         c.info_brief, c.info_q, c.info_a, c.info_image, c.info_answer_image
  from public.categories c
  left join public.category_groups g on g.name = c.group_name
  order by c.created_at;
$$;

comment on function public.extra_categories() is
  'الفئات المضافة وصفوفُ الصور البديلة، ومعها تصنيفُ كلٍّ وترتيبُه وعضويّتُه في الديربي واستبعادُه المؤقّت من اللوح وموضعُ الفئة داخل تصنيفها ونبذتُها وسؤالُها المثال وصورتاه. يقرؤها اللاعب واللوحة معاً.';

revoke execute on function public.extra_categories() from public, anon;
grant  execute on function public.extra_categories() to authenticated;

/* مثال «زووم»: الفشار — استبعده علي من البنك لسهولته، فلا يُلعب. والوصف بين
   القوسين يبقى لتطبيقٍ أقدم لا يعرف الصورة، ومن يعرضها يسقطه. */
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  n integer;
begin
  select count(*) into n from storage.objects
   where bucket_id = 'art' and name in ('questions/zoom-popcorn-r3.jpg', 'questions/big-zoom-popcorn-r3.jpg');
  if n <> 2 then raise exception 'صورتا المثال ليستا في الدلو: %', n; end if;
  if exists (select 1 from public.question_overrides where image = base || 'zoom-popcorn-r3.jpg') then
    raise exception 'المثال سؤالٌ في البنك';
  end if;
  update public.categories
     set info_q = 'ما هذا؟ (صورة مقرّبة جدّاً لحبّات بيضاء هشّة منتفخة)',
         info_a = 'فشار',
         info_image = base || 'zoom-popcorn-r3.jpg',
         info_answer_image = base || 'big-zoom-popcorn-r3.jpg'
   where name = 'زووم';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'المتوقَّع فئة واحدة والموجود %', n; end if;
end $$;
