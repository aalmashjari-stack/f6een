-- مثال نبذة «مشاهير وهم صغار» بصورةٍ لا بوصف (علي ٢٦ ديسمبر ٢٠٢٦: «وين الصورة»).
-- شيرين رضا: استبعدها علي من البنك، فلا تُلعب. والوصف بين القوسين لتطبيقٍ
-- أقدم لا يعرف الصورة، كما في «زووم».
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  n integer;
begin
  select count(*) into n from storage.objects
   where bucket_id = 'art' and name in ('questions/young-sreda.jpg', 'questions/big-young-sreda.jpg');
  if n <> 2 then raise exception 'صورتا المثال ليستا في الدلو: %', n; end if;
  if exists (select 1 from public.question_overrides where image = base || 'young-sreda.jpg') then
    raise exception 'المثال سؤالٌ في البنك';
  end if;
  update public.categories
     set info_q = 'من هذه الممثّلة المصريّة وهي صغيرة؟ (صورة طفلة شقراء بغرّة)',
         info_a = 'شيرين رضا',
         info_image = base || 'young-sreda.jpg',
         info_answer_image = base || 'big-young-sreda.jpg'
   where name = 'مشاهير وهم صغار';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'المتوقَّع فئة واحدة والموجود %', n; end if;
end $$;
