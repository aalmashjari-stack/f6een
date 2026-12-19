-- أسئلة «ما اسم الشركة المنتجة لهذا المنتج؟» الـ22 تعرض المنتج كاملاً باسمه — علي
-- ١٩ ديسمبر ٢٠٢٦: «حط صورة المنتج كامل، إلّا إذا كان اسم الشركة مكتوباً بوضوح»
-- (ستّ صورٍ أُخفي فيها اسم الشركة وحده). والصور مرفوعة في `art/questions/`.
--
-- **لا يُربط سؤالٌ بصورةٍ غائبة**: إن نقص ملفٌّ واحد توقّفت الهجرة كلّها.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  n integer;
begin
  create temp table co_pics (id text primary key, k text not null) on commit drop;
  insert into co_pics (id, k) values
    ('ADM11047', 'kinder-surprise'),
    ('ADM11072', 'tictac'),
    ('ADM11058', 'kitkat'),
    ('ADM11071', 'nido'),
    ('ADM11056', 'mms'),
    ('ADM11078', 'snickers'),
    ('ADM11096', 'doritos'),
    ('ADM11077', 'fairy'),
    ('ADM11097', 'hns'),
    ('ADM11095', 'postit'),
    ('ADM11084', 'scotchbrite'),
    ('ADM11085', 'raffaello'),
    ('ADM11099', 'rani'),
    ('ADM11100', 'monopoly'),
    ('ADM11059', 'uno'),
    ('ADM11061', 'labubu'),
    ('ADM11105', 'barbican'),
    ('ADM11111', 'milo'),
    ('ADM11114', 'mtndew'),
    ('ADM11118', 'instax'),
    ('ADM11130', 'playdoh'),
    ('ADM11110', 'evian');

  select string_agg(p.k, '، ') into missing
    from co_pics p
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/product-co-' || p.k || '.jpg');
  if missing is not null then
    raise exception 'صور غائبة من الدلو: %', missing;
  end if;

  update public.question_overrides q
     set image = base || 'product-co-' || p.k || '.jpg'
    from co_pics p
   where q.question_id = p.id
     and q.question = 'ما اسم الشركة المنتجة لهذا المنتج؟'
     and q.image = base || 'product-' || p.k || '.jpg';
  get diagnostics n = row_count;
  if n <> 22 then raise exception 'رُبط % لا 22', n; end if;
end $$;
