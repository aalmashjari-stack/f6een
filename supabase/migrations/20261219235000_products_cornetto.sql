-- كورنيتو بدل كولجيت في «منتجات» — طلب علي ١٩ ديسمبر ٢٠٢٦: كولجيت باسمه في رسمة الفئة.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  n integer;
begin
  if not exists (select 1 from storage.objects
                  where bucket_id = 'art' and name = 'questions/product-cornetto.jpg') then
    raise exception 'صورة كورنيتو غائبة من الدلو';
  end if;
  update public.question_overrides
     set answer = 'كورنيتو (Cornetto)', image = base || 'product-cornetto.jpg'
   where question_id = 'ADM11076' and category = 'منتجات'
     and image = base || 'product-colgate.jpg';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'تبدّل % لا 1', n; end if;
end $$;
