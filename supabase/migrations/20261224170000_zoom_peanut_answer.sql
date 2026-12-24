-- آخر سؤال في «زووم/صعب» (طلب علي ٢٤ ديسمبر ٢٠٢٦): صورة الإجابة هي صورة السؤال كاملةً.
-- تُطبَّق بعد رفع الصورتين؛ ولا يُربط سؤالٌ بصورةٍ غائبة.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  n integer;
begin
  select count(*) into n from storage.objects
   where bucket_id = 'art' and name in ('questions/zoom-peanut-full.jpg', 'questions/big-zoom-peanut-full.jpg');
  if n <> 2 then raise exception 'الصورتان لم تكتملا في الدلو: %', n; end if;
  update public.question_drafts set answer_image = base || 'big-zoom-peanut-full.jpg'
   where category = 'زووم' and status = 'pending' and image = base || 'zoom-peanut-full.jpg';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'المتوقَّع مسوّدة واحدة والموجود %', n; end if;
end $$;
