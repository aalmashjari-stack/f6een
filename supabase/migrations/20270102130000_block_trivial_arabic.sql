/* حجب 33 سؤالاً بديهيّاً من «أدب وفنون» و«لغة عربية» (طلب علي ٢ يناير ٢٠٢٧)،
   ومنها اثنان جوابهما خطأ (ما بعد الباء وآخر الأبجديّة). حجبٌ لا حذف: تُعاد من
   اللوحة. والجواب والفئة شرطٌ مع المعرّف كي لا يُحجب سؤالٌ تبدّل نصّه. */
do $$
declare
  n integer;
  r record;
begin
  create temp table trivial_q on commit drop as
    select * from (values
      ('E473', 'أدب وفنون', 'التاء%'),
      ('L005', 'أدب وفنون', 'ثمانية وعشرون%'),
      ('L006', 'أدب وفنون', 'الجملة الاسمية%'),
      ('M379', 'أدب وفنون', 'الجملة الفعلية%'),
      ('L001', 'أدب وفنون', 'القرآن الكريم%'),
      ('E475', 'أدب وفنون', 'الفرنسية%'),
      ('L007', 'أدب وفنون', 'اليابانية%'),
      ('L008', 'أدب وفنون', 'التركية%'),
      ('L013', 'أدب وفنون', 'البيانو%'),
      ('E384', 'أدب وفنون', 'الطبل%'),
      ('L017', 'أدب وفنون', 'المتحف%'),
      ('E474', 'أدب وفنون', 'المسرحية%'),
      ('E477', 'أدب وفنون', 'الحكاية%'),
      ('E479', 'أدب وفنون', 'الأخضر%'),
      ('M378', 'أدب وفنون', 'دار أوبرا سيدني%'),
      ('ADM2217', 'لغة عربية', 'الألف%'),
      ('ADM2200', 'لغة عربية', 'الياء%'),
      ('ADM3589', 'لغة عربية', '28%'),
      ('ADM2207', 'لغة عربية', 'أقلام%'),
      ('ADM2208', 'لغة عربية', 'مدن%'),
      ('ADM3587', 'لغة عربية', 'ذئاب%'),
      ('ADM3586', 'لغة عربية', 'أعداء%'),
      ('ADM2209', 'لغة عربية', 'نساء%'),
      ('ADM2216', 'لغة عربية', 'فتاة%'),
      ('ADM2210', 'لغة عربية', 'البخل%'),
      ('ADM2211', 'لغة عربية', 'الشجاعة%'),
      ('ADM2212', 'لغة عربية', 'السرور%'),
      ('ADM7497', 'لغة عربية', 'الجمع%'),
      ('ADM3593', 'لغة عربية', 'المثنّى%'),
      ('ADM2228', 'لغة عربية', 'بساتين%'),
      ('ADM2227', 'لغة عربية', 'سماوات%'),
      ('ADM2229', 'لغة عربية', 'سنّ%'),
      ('ADM2233', 'لغة عربية', 'مَن%')) v(id, category, answer);

  select count(*) into n
    from trivial_q t
    join public.question_overrides q
      on q.question_id = t.id and q.category = t.category and q.answer like t.answer;
  if n <> 33 then raise exception 'المتوقَّع 33 سؤالاً والمطابق %', n; end if;

  insert into public.question_flags (question_id, status)
  select id, 'disabled' from trivial_q
  on conflict (question_id) do update set status = 'disabled';

  /* حدّ الخليّة 30 بعد الحجب. */
  for r in
    select q.category, q.level, count(*) as left_
      from public.question_overrides q
     where q.category in ('أدب وفنون', 'لغة عربية')
       and not exists (select 1 from public.question_flags f
                        where f.question_id = q.question_id and f.status = 'disabled')
     group by q.category, q.level
  loop
    if r.left_ < 30 then raise exception 'الخليّة % / % بقي فيها %', r.category, r.level, r.left_; end if;
  end loop;
end $$;
