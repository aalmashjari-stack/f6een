-- صور إجابات العطور النسائيّة الجديدة كاملةً بلا طمس (علي ٢٨ ديسمبر ٢٠٢٦).
-- تُطبَّق بعد رفع مجلّد perfume-women-300 وقبل الاعتماد.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
begin
  select string_agg(f, '، ') into missing from (
    select replace(image, base, '') as f from public.question_drafts
     where category = 'عطور' and status <> 'rejected' and image like base || 'product-women-%'
    union
    select 'big-' || replace(image, base, '') from public.question_drafts
     where category = 'عطور' and status <> 'rejected' and image like base || 'product-women-%') x
   where not exists (
     select 1 from storage.objects o where o.bucket_id = 'art' and o.name = 'questions/' || x.f);
  if missing is not null then raise exception 'صور غائبة من الدلو: %', missing; end if;

  update public.question_drafts
     set answer_image = replace(image, base || 'product-women-', base || 'big-product-women-')
   where category = 'عطور' and status = 'pending' and answer_image is null
     and image like base || 'product-women-%';
  update public.question_overrides
     set answer_image = replace(image, base || 'product-women-', base || 'big-product-women-'), updated_at = now()
   where category = 'عطور' and answer_image is null and image like base || 'product-women-%';
end $$;
