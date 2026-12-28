-- صور إجابات بدائل «زووم» (طلب علي ٢٥ ديسمبر ٢٠٢٦): اعتمد تسعةً من اثني عشر
-- قبل ربط صور الإجابة، فالربط هنا على البنك لا المسوّدات. ولا يُربط سؤالٌ بصورةٍ غائبة.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  n integer;
begin
  create temp table new_pics (k text primary key) on commit drop;
  insert into new_pics (k) values
    ('melon'), ('wool'), ('chalk'), ('beet'), ('coral'), ('swab'), ('gecko'), ('mushroom'), ('locust');
  select string_agg(k, '، ') into missing from new_pics
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/big-zoom-' || k || '-r3.jpg');
  if missing is not null then raise exception 'صور غائبة من الدلو: %', missing; end if;
  update public.question_overrides q
     set answer_image = base || 'big-zoom-' || p.k || '-r3.jpg'
    from new_pics p
   where q.category = 'زووم' and q.answer_image is null
     and q.image = base || 'zoom-' || p.k || '-r3.jpg';
  get diagnostics n = row_count;
  if n <> 9 then raise exception 'المتوقَّع 9 أسئلة والموجود %', n; end if;
end $$;
