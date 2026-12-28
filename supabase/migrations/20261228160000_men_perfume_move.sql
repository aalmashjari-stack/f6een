-- نقل الرجاليّ من «عطور» إلى «عطور رجالية» وإظهارها — طلب علي ٢٨ ديسمبر ٢٠٢٦.
-- بمعرّفاتها فلا تضيع ذاكرة لاعب ولا بلاغ. 14 سهل و7 متوسط و10 صعب.
-- «عطور» بعدها 16 سهل و23 متوسط و23 صعب، وتُكمَّل حين تصير «عطور نسائية».
-- والمشترك (سي كي ون، بكارات روج، خمرة، نيرولي بورتوفينو، أنجلز شير) يبقى فيها.
do $$
declare
  ids constant text[] := array[
    'ADM6808','ADM6809','ADM6810','ADM6811','ADM6812','ADM7978','ADM7979','ADM7980',
    'ADM7981','ADM8057','ADM8058','ADM8060','ADM8061','ADM8161',
    'ADM6819','ADM6820','ADM8004','ADM8074','ADM8076','ADM8086','ADM8163',
    'ADM6828','ADM6829','ADM8017','ADM8040','ADM8048','ADM8075','ADM8091','ADM8092',
    'ADM8112','ADM8173'];
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  r record;
  n integer;
begin
  /* صور جديدة للمنقولة: لا اسم ماركة ولا شعار في السؤال، والكاملة في الجواب
     (علي ٢٨ ديسمبر: أغلب اللاعبين يجاوبون باسم الماركة). */
  create temp table men_pics on commit drop as
    select * from (values
      ('ADM6808','m-sauvage'),
      ('ADM6809','m-bleu'),
      ('ADM6810','m-million'),
      ('ADM6811','m-invictus'),
      ('ADM6812','m-gio'),
      ('ADM6819','m-lemale'),
      ('ADM6820','m-eros'),
      ('ADM6828','m-aventus'),
      ('ADM6829','m-tobvan'),
      ('ADM7978','m-code'),
      ('ADM7979','m-dylan'),
      ('ADM7980','m-hawas'),
      ('ADM7981','m-asad'),
      ('ADM8004','m-y'),
      ('ADM8017','m-oudwood'),
      ('ADM8040','m-layton'),
      ('ADM8048','m-terre'),
      ('ADM8057','m-phantom'),
      ('ADM8058','m-bossb'),
      ('ADM8060','m-legend'),
      ('ADM8061','m-swy'),
      ('ADM8074','m-lndl'),
      ('ADM8075','m-allure'),
      ('ADM8076','m-spice'),
      ('ADM8086','m-luna'),
      ('ADM8091','m-reflect'),
      ('ADM8092','m-yuqawam'),
      ('ADM8112','m-kouros'),
      ('ADM8161','m-badboy'),
      ('ADM8163','m-wanted'),
      ('ADM8173','m-cdni')) v(id, k);
  select string_agg(f, '، ') into missing from (
    select 'product-men-' || k || '.jpg' as f from men_pics
    union all select 'big-product-men-' || k || '.jpg' from men_pics) x
   where not exists (
     select 1 from storage.objects o where o.bucket_id = 'art' and o.name = 'questions/' || x.f);
  if missing is not null then raise exception 'صور غائبة من الدلو: %', missing; end if;

  update public.question_overrides q
     set category = 'عطور رجالية', updated_at = now(),
         image = base || 'product-men-' || p.k || '.jpg',
         answer_image = base || 'big-product-men-' || p.k || '.jpg'
    from men_pics p
   where p.id = q.question_id and q.category = 'عطور';
  get diagnostics n = row_count;
  if n <> 31 then raise exception 'المتوقَّع 31 سؤالاً والمنقول %', n; end if;
  update public.question_drafts set category = 'عطور رجالية'
   where question_id = any (ids) and category = 'عطور';
  for r in
    select l.level, (select count(*) from public.question_overrides o
             where o.category = 'عطور رجالية' and o.level = l.level
               and not exists (select 1 from public.question_flags f
                                where f.question_id = o.question_id and f.status = 'disabled')) as c
      from (values ('سهل'), ('متوسط'), ('صعب')) l(level)
  loop
    raise notice 'عطور رجالية · %: %', r.level, r.c;
    if r.c < 30 then raise exception 'خليّة ناقصة: % (%)', r.level, r.c; end if;
  end loop;
  update public.categories set hidden = false where name = 'عطور رجالية';
end $$;
