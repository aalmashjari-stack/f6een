-- صورة الإجابة في «زووم» هي صورة السؤال نفسها كاملةً (طلب علي ٢٤ ديسمبر ٢٠٢٦).
-- تُطبَّق بعد رفع مجلّد zoom-r2-new. ما تغيّر يحمل اسماً جديداً (‎-full) لأنّ
-- ‎-hd رُفعت قبل التعديل. ولا يُربط سؤالٌ بصورةٍ غائبة.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  n integer;
begin
  create temp table new_pics (k text primary key, z text, a text) on commit drop;
  insert into new_pics (k, z, a) values
    ('zipper', 'hd', 'full'),
    ('key3', 'hd', 'full'),
    ('pencil', 'hd', 'full'),
    ('tyre', 'hd', 'full'),
    ('basketball', 'hd', 'full'),
    ('golf', 'hd', 'full'),
    ('peacock', 'hd', 'full'),
    ('croc2', 'hd', 'full'),
    ('zebra', 'hd', 'hd'),
    ('carpet', 'hd', 'hd'),
    ('kunafa', 'hd', 'full'),
    ('dates3', 'hd', 'hd'),
    ('pineapple', 'hd', 'hd'),
    ('kiwi', 'hd', 'full'),
    ('hcomb', 'hd', 'full'),
    ('misbaha', 'hd', 'full'),
    ('incense2', 'hd', 'hd'),
    ('oud2', 'hd', 'hd'),
    ('match', 'hd', 'full'),
    ('candle', 'hd', 'full'),
    ('screw2', 'hd', 'hd'),
    ('needle', 'hd', 'full'),
    ('mbrush', 'full', 'full'),
    ('honeycomb', 'hd', 'hd'),
    ('starfish2', 'hd', 'full'),
    ('teabag', 'hd', 'full'),
    ('web', 'hd', 'hd'),
    ('cattongue2', 'hd', 'full'),
    ('shark2', 'hd', 'full'),
    ('flyeye', 'hd', 'full'),
    ('bwing', 'hd', 'full'),
    ('hoof', 'hd', 'hd'),
    ('wasp', 'hd', 'full'),
    ('ostrich', 'hd', 'hd'),
    ('bpen', 'hd', 'full'),
    ('razor', 'hd', 'full'),
    ('vinyl1', 'full', 'full'),
    ('tape', 'hd', 'full'),
    ('pepper', 'hd', 'hd'),
    ('anise', 'hd', 'full'),
    ('lychee3', 'full', 'full'),
    ('snake', 'hd', 'hd'),
    ('loofah', 'hd', 'hd'),
    ('button', 'hd', 'full');

  select string_agg(f.name, '، ') into missing
    from (select 'zoom-' || k || '-' || z as name from new_pics
          union all select 'big-zoom-' || k || '-' || a from new_pics) f
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/' || f.name || '.jpg');
  if missing is not null then
    raise exception 'صور غائبة من الدلو: %', missing;
  end if;

  update public.question_drafts d
     set image = base || 'zoom-' || p.k || '-' || p.z || '.jpg',
         answer_image = base || 'big-zoom-' || p.k || '-' || p.a || '.jpg'
    from new_pics p
   where d.category = 'زووم' and d.status = 'pending'
     and d.image = base || 'zoom-' || p.k || '-hd.jpg';
  get diagnostics n = row_count;
  if n <> 44 then raise exception 'المتوقَّع 44 مسوّدة والموجود %', n; end if;
end $$;
