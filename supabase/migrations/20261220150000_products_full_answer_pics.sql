-- صورة المنتج كاملةً بلا تظليل مع الإجابة — علي ٢٠ ديسمبر ٢٠٢٦: «في الجواب حط
-- الصورة كاملة من غير التظليل اللي كان في السؤال». 43 سؤال «ما هذا المنتج؟»
-- و5 أسئلة شركةٍ كان اسمُ الشركة فيها مغطّى، ثمّ 29 مسوّدةً جديدة.
-- والبادئة `big-` هي ما تقرؤه شاشة الكشف (`isBigAnswerPic`).
--
-- **لا يُربط سؤالٌ بصورةٍ غائبة**: إن نقص ملفٌّ واحد توقّفت الهجرة كلّها.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  n integer;
begin
  create temp table full_pics (id text primary key, img text not null, k text not null) on commit drop;
  insert into full_pics (id, img, k) values
    ('ADM11044', 'product-toblerone', 'toblerone'),
    ('ADM11045', 'product-nutella', 'nutella'),
    ('ADM11048', 'product-ferrero', 'ferrero'),
    ('ADM11052', 'product-vicks', 'vicks'),
    ('ADM11053', 'product-laughing-cow', 'laughing-cow'),
    ('ADM11054', 'product-kiri', 'kiri'),
    ('ADM11057', 'product-stanley', 'stanley'),
    ('ADM11058', 'product-co-kitkat', 'kitkat'),
    ('ADM11062', 'product-indomie', 'indomie'),
    ('ADM11064', 'product-lotus', 'lotus'),
    ('ADM11067', 'product-tang', 'tang'),
    ('ADM11068', 'product-airpods', 'airpods'),
    ('ADM11071', 'product-co-nido', 'nido'),
    ('ADM11073', 'product-cheetos', 'cheetos'),
    ('ADM11074', 'product-skittles', 'skittles'),
    ('ADM11075', 'product-haribo', 'haribo'),
    ('ADM11076', 'product-cornetto', 'cornetto'),
    ('ADM11081', 'product-caprisun', 'caprisun'),
    ('ADM11082', 'product-tabasco', 'tabasco'),
    ('ADM11083', 'product-wd40', 'wd40'),
    ('ADM11084', 'product-co-scotchbrite', 'scotchbrite'),
    ('ADM11086', 'product-bueno', 'bueno'),
    ('ADM11087', 'product-butter-cookies', 'butter-cookies'),
    ('ADM11089', 'product-kraft', 'kraft'),
    ('ADM11092', 'product-duracell', 'duracell'),
    ('ADM11093', 'product-listerine', 'listerine'),
    ('ADM11095', 'product-co-postit', 'postit'),
    ('ADM11100', 'product-co-monopoly', 'monopoly'),
    ('ADM11101', 'product-sunquick', 'sunquick'),
    ('ADM11102', 'product-chupa', 'chupa'),
    ('ADM11104', 'product-stabilo', 'stabilo'),
    ('ADM11106', 'product-littletrees', 'littletrees'),
    ('ADM11107', 'product-perrier', 'perrier'),
    ('ADM11108', 'product-voss', 'voss'),
    ('ADM11109', 'product-fiji', 'fiji'),
    ('ADM11113', 'product-werthers', 'werthers'),
    ('ADM11115', 'product-monster', 'monster'),
    ('ADM11116', 'product-fishermans', 'fishermans'),
    ('ADM11117', 'product-strepsils', 'strepsils'),
    ('ADM11119', 'product-kiwi', 'kiwi'),
    ('ADM11121', 'product-sriracha', 'sriracha'),
    ('ADM11125', 'product-eno', 'eno'),
    ('ADM11126', 'product-imperial', 'imperial'),
    ('ADM11127', 'product-pocky', 'pocky'),
    ('ADM11128', 'product-loacker', 'loacker'),
    ('ADM11129', 'product-quaker', 'quaker'),
    ('ADM11131', 'product-ovaltine', 'ovaltine'),
    ('ADM11132', 'product-drpepper', 'drpepper');

  create temp table new_pics (k text primary key) on commit drop;
  insert into new_pics (k) values
    ('nescafe'),
    ('chipsoman'),
    ('nivea'),
    ('maggi'),
    ('vaseline'),
    ('pifpaf'),
    ('jenga'),
    ('lindor'),
    ('magnum'),
    ('polaroid'),
    ('nespresso'),
    ('uhu'),
    ('galaxy'),
    ('kleenex'),
    ('vanish'),
    ('dubaichoc'),
    ('kindle'),
    ('airtag'),
    ('digestive'),
    ('nerf'),
    ('flake'),
    ('harpic'),
    ('moka'),
    ('roomba'),
    ('kitchenaid'),
    ('tamagotchi'),
    ('airwrap'),
    ('pocari'),
    ('yakult');

  select string_agg(f.name, '، ') into missing
    from (select 'big-product-' || k as name from full_pics
          union all select 'big-product-' || k from new_pics
          union all select 'product-' || k from new_pics) f
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/' || f.name || '.jpg');
  if missing is not null then
    raise exception 'صور غائبة من الدلو: %', missing;
  end if;

  -- ما حُذف أو بُدّلت صورته بعد كتابة الهجرة يُترك كما هو.
  update public.question_overrides q
     set answer_image = base || 'big-product-' || p.k || '.jpg'
    from full_pics p
   where q.question_id = p.id and q.category = 'منتجات'
     and q.image = base || p.img || '.jpg';
  get diagnostics n = row_count;
  raise notice 'رُبط % من 48 سؤالاً قائماً', n;

  update public.question_drafts d
     set answer_image = base || 'big-product-' || p.k || '.jpg'
    from new_pics p
   where d.category = 'منتجات' and d.image = base || 'product-' || p.k || '.jpg';
  get diagnostics n = row_count;
  if n <> 29 then raise exception 'المتوقَّع 29 مسوّدة والموجود %', n; end if;

  update public.question_overrides q
     set answer_image = base || 'big-product-' || p.k || '.jpg'
    from new_pics p
   where q.category = 'منتجات' and q.image = base || 'product-' || p.k || '.jpg';
end $$;
