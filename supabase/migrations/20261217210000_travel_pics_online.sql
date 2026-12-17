-- صور السياحة من النت لا من الحزمة — علي ١٧ ديسمبر ٢٠٢٦ («حوّلها»): تصل من عنده
-- 1.3 بلا تحديث المتجر. الصور رُفعت إلى `art/questions/` بأسماء مفاتيحها.
--
-- **لا يُربط سؤالٌ بصورةٍ غائبة**: إن نقص ملفٌّ واحد توقّفت الهجرة كلّها.
do $$
declare
  keys text[] := array[
  'pic-travel-aitben',
  'pic-travel-antelope',
  'pic-travel-apostles',
  'pic-travel-atomium',
  'pic-travel-baron',
  'pic-travel-bled',
  'pic-travel-bosphorus',
  'pic-travel-brooklyn',
  'pic-travel-chapel',
  'pic-travel-dancing',
  'pic-travel-dolmabahce',
  'pic-travel-duomo',
  'pic-travel-elephant',
  'pic-travel-faisaliah',
  'pic-travel-frame',
  'pic-travel-future',
  'pic-travel-galata',
  'pic-travel-gardensbay',
  'pic-travel-giants',
  'pic-travel-hallstatt',
  'pic-travel-liberty',
  'pic-travel-maiden',
  'pic-travel-merlion',
  'pic-travel-moher',
  'pic-travel-nassif',
  'pic-travel-niagara',
  'pic-travel-nizwa',
  'pic-travel-palm',
  'pic-travel-pearl',
  'pic-travel-pena',
  'pic-travel-pulpit',
  'pic-travel-qaitbay',
  'pic-travel-raouche',
  'pic-travel-rialto',
  'pic-travel-schonbrunn',
  'pic-travel-shibuya',
  'pic-travel-sidibou',
  'pic-travel-stmichel',
  'pic-travel-tbilisi',
  'pic-travel-tigernest',
  'pic-travel-trevi',
  'pic-travel-troll',
  'pic-travel-watarun',
  'pic-travel-whitetemple'
  ];
  missing text;
  n integer;
begin
  select string_agg(k, '، ') into missing
    from unnest(keys) k
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/' || k || '.jpg');
  if missing is not null then
    raise exception 'صور غائبة من الدلو: %', missing;
  end if;

  update public.question_overrides
     set image = 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/' || image || '.jpg'
   where image = any (keys);
  get diagnostics n = row_count;
  raise notice 'رُبط % سؤالاً', n;
end $$;
