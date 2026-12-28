-- «عطور» تصير «عطور نسائية» — طلب علي ٢٨ ديسمبر ٢٠٢٦. تُطبَّق بعد اعتماد الدفعة.
-- 1) الـ61 القائمة: صور جديدة بلا اسم ماركة ولا شعار، وصورة إجابة كاملة.
-- 2) «المرشّ» (ADM8066) أداةٌ لا عطر: يُحجب.
-- 3) الاسم يتبدّل في الفئة والأسئلة والمسوّدات بالمعرّفات نفسها.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  r record;
  n integer;
  def text;
begin
  if exists (select 1 from public.categories where name = 'عطور نسائية') then
    raise exception 'category_exists';
  end if;
  create temp table women_ids on commit drop as
    select * from (values
      ('ADM10860'),
      ('ADM10861'),
      ('ADM6382'),
      ('ADM6383'),
      ('ADM6384'),
      ('ADM6385'),
      ('ADM6386'),
      ('ADM6387'),
      ('ADM6388'),
      ('ADM6389'),
      ('ADM6402'),
      ('ADM6403'),
      ('ADM6404'),
      ('ADM6405'),
      ('ADM6406'),
      ('ADM6407'),
      ('ADM6408'),
      ('ADM6422'),
      ('ADM6423'),
      ('ADM6424'),
      ('ADM6425'),
      ('ADM6426'),
      ('ADM6427'),
      ('ADM6446'),
      ('ADM6448'),
      ('ADM6451'),
      ('ADM6818'),
      ('ADM6821'),
      ('ADM6822'),
      ('ADM6823'),
      ('ADM6830'),
      ('ADM6831'),
      ('ADM6844'),
      ('ADM7977'),
      ('ADM7982'),
      ('ADM7999'),
      ('ADM8000'),
      ('ADM8001'),
      ('ADM8002'),
      ('ADM8003'),
      ('ADM8018'),
      ('ADM8019'),
      ('ADM8020'),
      ('ADM8021'),
      ('ADM8022'),
      ('ADM8023'),
      ('ADM8059'),
      ('ADM8062'),
      ('ADM8063'),
      ('ADM8077'),
      ('ADM8088'),
      ('ADM8089'),
      ('ADM8090'),
      ('ADM8106'),
      ('ADM8107'),
      ('ADM8111'),
      ('ADM8166'),
      ('ADM8167'),
      ('ADM8168'),
      ('ADM8196'),
      ('ADM8197')) v(id);
  select string_agg(f, '، ') into missing from (
    select 'product-women-w-' || lower(id) || '.jpg' as f from women_ids
    union all select 'big-product-women-w-' || lower(id) || '.jpg' from women_ids) x
   where not exists (
     select 1 from storage.objects o where o.bucket_id = 'art' and o.name = 'questions/' || x.f);
  if missing is not null then raise exception 'صور غائبة من الدلو: %', missing; end if;

  update public.question_overrides q
     set image = base || 'product-women-w-' || lower(p.id) || '.jpg',
         answer_image = base || 'big-product-women-w-' || lower(p.id) || '.jpg', updated_at = now()
    from women_ids p where p.id = q.question_id and q.category = 'عطور';
  get diagnostics n = row_count;
  if n <> 61 then raise exception 'المتوقَّع 61 سؤالاً والمحدَّث %', n; end if;

  insert into public.question_flags (question_id, status) values ('ADM8066', 'disabled')
  on conflict (question_id) do update set status = 'disabled';

  update public.question_drafts set category = 'عطور نسائية' where category = 'عطور';
  update public.question_overrides set category = 'عطور نسائية', updated_at = now() where category = 'عطور';
  update public.categories
     set name = 'عطور نسائية'
   where name = 'عطور';
  for r in
    select l.level, (select count(*) from public.question_overrides o
             where o.category = 'عطور نسائية' and o.level = l.level
               and not exists (select 1 from public.question_flags f
                                where f.question_id = o.question_id and f.status = 'disabled')) as c
      from (values ('سهل'), ('متوسط'), ('صعب')) l(level)
  loop
    raise notice 'عطور نسائية · %: %', r.level, r.c;
    if r.c < 30 then raise exception 'خليّة ناقصة: % (%)', r.level, r.c; end if;
  end loop;

  /* لسان الإحصائيات: الجلسات القديمة تحفظ «عطور»، فتُجمع مع اسمها الجديد. */
  def := pg_get_functiondef('public.admin_insights'::regproc);
  if position('(''ديكستر'', ''Dexter'')' in def) = 0 then raise exception 'renamed_not_found'; end if;
  execute replace(def, '(''ديكستر'', ''Dexter'')', '(''ديكستر'', ''Dexter''), (''عطور'', ''عطور نسائية'')');
end $$;
