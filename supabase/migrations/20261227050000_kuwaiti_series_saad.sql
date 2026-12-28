-- صورة سعد الفرج لسؤاليه في «مسلسلات كويتية كلاسيكية» (علي ٢٧ ديسمبر ٢٠٢٦).
-- باسمٍ غير big-kw-saad.jpg، فذاك الشيخ سعد العبدالله في «الدوري الكويتي».
do $$
declare
  f constant text := 'questions/big-kw-saad-alfaraj.jpg';
  u constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/' || f;
  qs constant text[] := array[
    'من أدّى دور «أبو معتوق» في «سوق المقاصيص»؟',
    'من أدّى دور «خليفة الدهان» في «الأقدار»؟'];
begin
  if not exists (select 1 from storage.objects where bucket_id = 'art' and name = f) then
    raise exception 'صورة غائبة من الدلو: %', f;
  end if;
  update public.question_drafts set answer_image = u
   where category = 'مسلسلات كويتية كلاسيكية' and status = 'pending' and question = any (qs) and answer_image is null;
  update public.question_overrides set answer_image = u
   where category = 'مسلسلات كويتية كلاسيكية' and question = any (qs) and answer_image is null;
end $$;
