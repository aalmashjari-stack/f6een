-- صور 13 فئة مرفوعة بمقاس 768×1152 وصيغة WebP بدل PNG بميغابايتين (علي ٢٧ ديسمبر ٢٠٢٦).
-- الملفّات تُرفع من لسان «الصور المرفوعة» قبل هذه الهجرة، فتتوقّف إن نقص منها شيء.
-- والشرط على الرابط القديم: فئةٌ بُدّلت صورتها بعد التجهيز لا تُمسّ. والقديمة باقية في الدلو.

do $$
declare
  n int;
begin
  select count(*) into n from storage.objects
   where bucket_id = 'art' and name ~ '^questions/category-small-(0[1-9]|1[0-3])\.webp$';
  if n <> 13 then
    raise exception 'المرفوع % من 13 صورة', n;
  end if;
end $$;

update public.categories c
   set art_url = 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/' || v.file
  from (values
    ('الدوري الكويتي', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1797696685596-8tfnxg.png', 'category-small-01.webp'),
    ('المصارعة الحرة', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1797684196899-pkb8m3.png', 'category-small-02.webp'),
    ('تاريخ إسلامي', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1797503367494-rxviad.png', 'category-small-03.webp'),
    ('زووم', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1798058060778-fl29bh.png', 'category-small-04.webp'),
    ('سياحة وسفر', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1797157620084-ldkjhw.png', 'category-small-05.webp'),
    ('شعارات', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1797158067759-kf98eg.png', 'category-small-06.webp'),
    ('عطور', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1797544189598-ism17p.png', 'category-small-07.webp'),
    ('لوكيشن', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1797699935505-vfpyna.png', 'category-small-08.webp'),
    ('مسلسلات كويتية كلاسيكية', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1798147084110-ogwdqh.png', 'category-small-09.webp'),
    ('مشاهير وهم صغار', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1798317896245-ktv1cq.png', 'category-small-10.webp'),
    ('معلومات عامة', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1798058432240-8f7189.png', 'category-small-11.webp'),
    ('مكياج', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1797544079785-hjt1js.png', 'category-small-12.webp'),
    ('منتجات', 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/categories/1797695987346-24amvw.png', 'category-small-13.webp')
  ) as v(name, old_url, file)
 where c.name = v.name and c.art_url = v.old_url;
