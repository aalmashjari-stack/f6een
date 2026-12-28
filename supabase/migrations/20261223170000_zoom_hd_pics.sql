-- الصورة الكاملة لكلّ سؤال في «زووم» تحلّ محلّ المقرّبة عند الكشف (طلب علي ٢٣ ديسمبر ٢٠٢٦).
-- تُطبَّق بعد رفع الصور الـ132 الأوضح (‎-hd) وإرسال المسوّدات.
--
-- **لا يُربط سؤالٌ بصورةٍ غائبة**: إن نقص ملفٌّ واحد توقّفت الهجرة كلّها.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  n integer;
begin
  create temp table new_pics (k text primary key) on commit drop;
  insert into new_pics (k) values
    ('latte'),
    ('onion'),
    ('strawberry'),
    ('tennis'),
    ('baseball'),
    ('bubble'),
    ('cheetah'),
    ('ladybug'),
    ('coins'),
    ('cornflakes'),
    ('dartboard'),
    ('jeans'),
    ('watermelon'),
    ('friedegg'),
    ('gummy'),
    ('cactus'),
    ('leaf'),
    ('mic'),
    ('chips'),
    ('rope'),
    ('sim'),
    ('spaghetti'),
    ('tiger'),
    ('basket'),
    ('broccoli'),
    ('coffeebean'),
    ('pomegranate'),
    ('circuit'),
    ('iris'),
    ('bread'),
    ('chameleon'),
    ('orange'),
    ('cauliflower'),
    ('avocado'),
    ('cabbage'),
    ('caviar'),
    ('coal'),
    ('burger'),
    ('burlap'),
    ('raisin'),
    ('salmon'),
    ('snowflake'),
    ('sugar'),
    ('stump'),
    ('sunflower'),
    ('lentil'),
    ('raspberry'),
    ('wheat'),
    ('almond'),
    ('potato'),
    ('walnut'),
    ('towel'),
    ('amfootball'),
    ('caterpillar'),
    ('comb'),
    ('lumi'),
    ('durian'),
    ('hippo'),
    ('macaron'),
    ('octopus'),
    ('okra'),
    ('porcupine'),
    ('rusk'),
    ('urchin'),
    ('cinnamon'),
    ('sandpaper');

  select string_agg(f.name, '، ') into missing
    from (select 'big-zoom-' || k || '-hd' as name from new_pics
          union all select 'zoom-' || k || '-hd' from new_pics) f
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/' || f.name || '.jpg');
  if missing is not null then
    raise exception 'صور غائبة من الدلو: %', missing;
  end if;

  update public.question_drafts d
     set image = base || 'zoom-' || p.k || '-hd.jpg',
         answer_image = base || 'big-zoom-' || p.k || '-hd.jpg'
    from new_pics p
   where d.category = 'زووم' and d.image = base || 'zoom-' || p.k || '.jpg';
  get diagnostics n = row_count;
  if n <> 66 then raise exception 'المتوقَّع 66 مسوّدة والموجود %', n; end if;

  update public.question_overrides q
     set image = base || 'zoom-' || p.k || '-hd.jpg',
         answer_image = base || 'big-zoom-' || p.k || '-hd.jpg'
    from new_pics p
   where q.category = 'زووم' and q.image = base || 'zoom-' || p.k || '.jpg';
end $$;
