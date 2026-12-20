-- 18 منتجاً (فيها فائض) تُكمل «منتجات» إلى 30 في كلّ مستوى (طلب علي ٢٠ ديسمبر ٢٠٢٦)، ومع
-- كلٍّ صورتُه كاملةً بلا تظليل في الجواب. تُطبَّق بعد رفع الصور وإرسال المسوّدات.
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
    ('cornflakes'),
    ('nesquik'),
    ('aquafresh'),
    ('febreze'),
    ('smarties'),
    ('merci'),
    ('poptarts'),
    ('gatorade'),
    ('gillette'),
    ('oralb'),
    ('vileda'),
    ('sodastream'),
    ('brita'),
    ('marshall'),
    ('smeg'),
    ('twister'),
    ('dysonv'),
    ('magicmouse');

  select string_agg(f.name, '، ') into missing
    from (select 'big-product-' || k as name from new_pics
          union all select 'product-' || k from new_pics) f
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/' || f.name || '.jpg');
  if missing is not null then
    raise exception 'صور غائبة من الدلو: %', missing;
  end if;

  update public.question_drafts d
     set answer_image = base || 'big-product-' || p.k || '.jpg'
    from new_pics p
   where d.category = 'منتجات' and d.image = base || 'product-' || p.k || '.jpg';
  get diagnostics n = row_count;
  if n <> 18 then raise exception 'المتوقَّع 18 مسوّدة والموجود %', n; end if;

  update public.question_overrides q
     set answer_image = base || 'big-product-' || p.k || '.jpg'
    from new_pics p
   where q.category = 'منتجات' and q.image = base || 'product-' || p.k || '.jpg';
end $$;
