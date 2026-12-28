-- صور إجابات «عطور رجالية» كاملةً بلا طمس (علي ٢٨ ديسمبر ٢٠٢٦). تُطبَّق بعد رفع
-- مجلّد perfume-men-300: طريق المسوّدات لا يحمل صورة الإجابة. وتربط المسوّدة
-- والبنك معاً، فقد يعتمد علي بعضها قبل التطبيق. وتُطبَّق **قبل** هجرة النقل
-- (20261228160000)، فالمنقولة من «عطور» لها صورها.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
begin
  select string_agg(distinct f, '، ') into missing from (
    select replace(d.image, base, '') as f from public.question_drafts d
     where d.category = 'عطور رجالية' and d.status <> 'rejected'
    union all
    select 'big-' || replace(d.image, base, '') from public.question_drafts d
     where d.category = 'عطور رجالية' and d.status <> 'rejected') x
   where not exists (
     select 1 from storage.objects o where o.bucket_id = 'art' and o.name = 'questions/' || x.f);
  if missing is not null then raise exception 'صور غائبة من الدلو: %', missing; end if;

  update public.question_drafts
     set answer_image = replace(image, base || 'product-men-', base || 'big-product-men-')
   where category = 'عطور رجالية' and status = 'pending'
     and answer_image is null and image like base || 'product-men-%';
  update public.question_overrides
     set answer_image = replace(image, base || 'product-men-', base || 'big-product-men-')
   where category = 'عطور رجالية' and answer_image is null and image like base || 'product-men-%';
end $$;
