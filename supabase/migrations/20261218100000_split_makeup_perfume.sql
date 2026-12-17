-- فصلُ «مكياج وعطور» فئتين مستقلّتين: «مكياج» و«عطور» — طلب علي ١٨ ديسمبر ٢٠٢٦.
--
-- الصفُّ القائم يصير «مكياج» (ومعه العناية والشعر والأدوات)، و«عطور» صفٌّ جديد
-- بإعداداته نفسها. والأسئلة تنتقل بمعرّفاتها فلا تضيع ذاكرةُ لاعب ولا بلاغ.
-- المقيس على نسخة ١٧ ديسمبر (الحيّ سهل/متوسط/صعب): مكياج 38/38/40، عطور 28/30/33.
--
-- العطرُ يُعرف بسؤاله («ما هذا العطر؟»)؛ وما عداه — المرشّ والأسئلة النصّيّة
-- المحجوبة — بمعرّفه. وتُرفع `updated_at` لتتغيّر `bank_signature`.

do $$
declare
  old_name constant text := 'مكياج وعطور';
  perfume_q constant text[] := array['ما هذا العطر؟', 'من أيّ دارٍ هذا العطر؟'];
  perfume_ids constant text[] := array[
    'ADM8066',
    'ADM7992', 'ADM7993',
    'ADM6413', 'ADM6414', 'ADM6415', 'ADM6416', 'ADM6826', 'ADM8007', 'ADM8009',
    'ADM8010', 'ADM8011', 'ADM8012', 'ADM8016',
    'ADM6428', 'ADM6429', 'ADM6430', 'ADM6431', 'ADM6432', 'ADM6433', 'ADM6434',
    'ADM6837', 'ADM8028', 'ADM8029', 'ADM8030', 'ADM8031', 'ADM8032'
  ];
  r record;
begin
  if not exists (select 1 from public.categories where name = old_name) then
    raise exception 'لا فئة باسم «%»', old_name;
  end if;
  if exists (select 1 from public.categories where name in ('مكياج', 'عطور'))
     or exists (select 1 from public.question_overrides where category in ('مكياج', 'عطور')) then
    raise exception 'category_exists';
  end if;

  insert into public.categories
    (name, created_at, created_by, is_extra, group_name, derby, hidden, sort, info_brief, info_q, info_a)
  select 'عطور', created_at, created_by, is_extra, group_name, derby, hidden, sort,
         'العطور العالميّة والعربيّة ودورها، تُعرف من زجاجاتها.',
         'ما البلدة الفرنسيّة الملقّبة بعاصمة العطور في العالم؟',
         'غراس (Grasse)'
    from public.categories where name = old_name;

  update public.categories
     set name = 'مكياج',
         info_brief = 'المكياج والعناية وأدواتهما وعلاماتهما، أغلبها بالصورة.'
   where name = old_name;

  /* المسوّدات أوّلاً، ما دام سؤالُها في فئته القديمة. */
  update public.question_drafts
     set category = case
           when btrim(question) = any (perfume_q) or question_id = any (perfume_ids) then 'عطور'
           else 'مكياج' end
   where category = old_name;

  update public.question_overrides
     set category = case
           when btrim(question) = any (perfume_q) or question_id = any (perfume_ids) then 'عطور'
           else 'مكياج' end,
         updated_at = now()
   where category = old_name;

  /* فئةٌ بمستوىً فارغ لا تظهر في اللوح — فالأهون أن تسقط الهجرة كلّها. */
  for r in
    select c.name, l.level,
           (select count(*) from public.question_overrides o
             where o.category = c.name and o.level = l.level
               and not exists (select 1 from public.question_flags f
                                where f.question_id = o.question_id and f.status = 'disabled')) as n
      from (values ('مكياج'), ('عطور')) c(name)
     cross join (values ('سهل'), ('متوسط'), ('صعب')) l(level)
  loop
    raise notice '% · %: %', r.name, r.level, r.n;
    if r.n < 20 then
      raise exception 'خليّة ناقصة: % · % (%)', r.name, r.level, r.n;
    end if;
  end loop;
end
$$;
