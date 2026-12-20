-- 95 صورةً بمقاس الإطار (720×1000) محلَّ صورٍ عريضةٍ أو مغبَّشة — علي ٢٠ ديسمبر ٢٠٢٦:
-- «استبدل الصور المستبعدة بصور أخرى». رُفعت من اللوحة إلى `art/questions/`.
--
-- المطابقة بالصورة القديمة في عمودها لا بمعرّف السؤال: ما حُذف أو بُدّلت صورته
-- بعد كتابة الهجرة يُترك، وكلُّ سؤالٍ يشارك الصورةَ نفسها يأخذ البديل.
-- **لا يُربط سؤالٌ بصورةٍ غائبة**: إن نقص ملفٌّ واحد توقّفت الهجرة كلّها.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  q integer;
  a integer;
begin
  create temp table tall_pics (col text not null, old text not null, new text primary key, unique (col, old)) on commit drop;
  insert into tall_pics (col, old, new) values
    ('answer_image', 'pic-face-tayeb-salih', 'pic-face-tayeb-salih-tall.jpg'),
    ('answer_image', 'pic-face-alaa-al-aswany', 'pic-face-alaa-al-aswany-tall.jpg'),
    ('answer_image', 'pic-face-abu-tammam', 'pic-face-abu-tammam-tall.jpg'),
    ('answer_image', 'pic-face-heath-ledger', 'pic-face-heath-ledger-tall.jpg'),
    ('answer_image', 'pic-face-ingmar-bergman', 'pic-face-ingmar-bergman-tall.jpg'),
    ('answer_image', 'pic-face-steve-jobs', 'pic-face-steve-jobs-tall.jpg'),
    ('answer_image', base || 'big-wwe-goldberg.jpg', 'big-wwe-goldberg-tall.jpg'),
    ('answer_image', base || 'big-wwe-dx.jpg', 'big-wwe-dx-tall.jpg'),
    ('answer_image', base || 'big-wwe-warrior2.jpg', 'big-wwe-warrior2-tall.jpg'),
    ('answer_image', base || 'big-wwe-superkick.jpg', 'big-wwe-superkick-tall.jpg'),
    ('answer_image', base || 'big-wwe-flair.jpg', 'big-wwe-flair-tall.jpg'),
    ('answer_image', base || 'big-wwe-wooo.jpg', 'big-wwe-wooo-tall.jpg'),
    ('answer_image', base || 'big-wwe-bret.jpg', 'big-wwe-bret-tall.jpg'),
    ('answer_image', base || 'big-wwe-hardys.jpg', 'big-wwe-hardys-tall.jpg'),
    ('answer_image', base || 'big-wwe-nwo.jpg', 'big-wwe-nwo-tall.jpg'),
    ('answer_image', base || 'big-wwe-evolution.jpg', 'big-wwe-evolution-tall.jpg'),
    ('image', 'pic-quran-samarkand', 'pic-quran-samarkand-tall.jpg'),
    ('image', base || '1791709023583-9bme4y.jpg', 'celeb-mohammed-abdu-tall.jpg'),
    ('image', 'landmark-aleppo-citadel', 'landmark-aleppo-citadel-tall.jpg'),
    ('image', 'landmark-krak-des-chevaliers', 'landmark-krak-des-chevaliers-tall.jpg'),
    ('image', 'landmark-tower-bridge', 'landmark-tower-bridge-tall.jpg'),
    ('image', 'pic-travel-pearl', 'pic-travel-pearl-tall.jpg'),
    ('image', 'pic-travel-dolmabahce', 'pic-travel-dolmabahce-tall.jpg'),
    ('image', 'pic-travel-shibuya', 'pic-travel-shibuya-tall.jpg'),
    ('image', 'pic-travel-whitetemple', 'pic-travel-whitetemple-tall.jpg'),
    ('image', 'pic-sahaba-khalid', 'pic-sahaba-khalid-tall.jpg'),
    ('image', 'pic-arabic-diwani', 'pic-arabic-diwani-tall.jpg'),
    ('image', 'pic-anc-lamassu', 'pic-anc-lamassu-tall.jpg'),
    ('image', 'pic-anc-pont-du-gard', 'pic-anc-pont-du-gard-tall.jpg'),
    ('image', 'pic-car-explorer', 'pic-car-explorer-tall.jpg'),
    ('image', base || '1791708902335-tsqcp8.jpg', 'zaman-floppy-tall.jpg'),
    ('image', 'pic-beauty-sheet-mask', 'pic-beauty-sheet-mask-tall.jpg'),
    ('image', 'zaman-zapper', 'zaman-zapper-tall.jpg'),
    ('image', 'pic-car-cybertruck', 'pic-car-cybertruck-tall.jpg'),
    ('image', 'pic-anc-ziggurat-ur', 'pic-anc-ziggurat-ur-tall.jpg'),
    ('image', 'pic-animal-platypus', 'pic-animal-platypus-tall.jpg'),
    ('image', 'pic-animal-honeybadger', 'pic-animal-honeybadger-tall.jpg'),
    ('image', 'pic-animal-beluga', 'pic-animal-beluga-tall.jpg'),
    ('image', 'landmark-christ-redeemer', 'landmark-christ-redeemer-tall.jpg'),
    ('image', 'landmark-louvre-pyramid', 'landmark-louvre-pyramid-tall.jpg'),
    ('image', 'landmark-angkor-wat', 'landmark-angkor-wat-tall.jpg'),
    ('image', 'landmark-mount-fuji', 'landmark-mount-fuji-tall.jpg'),
    ('image', 'zaman-c64', 'zaman-c64-tall.jpg'),
    ('image', 'pic-car-landcruiser', 'pic-car-landcruiser-tall.jpg'),
    ('image', 'pic-car-rangerover', 'pic-car-rangerover-tall.jpg'),
    ('image', 'pic-car-mini', 'pic-car-mini-tall.jpg'),
    ('image', 'pic-car-corvette', 'pic-car-corvette-tall.jpg'),
    ('image', 'pic-car-lamborghini', 'pic-car-lamborghini-tall.jpg'),
    ('image', 'pic-car-jimny', 'pic-car-jimny-tall.jpg'),
    ('image', 'pic-car-hilux', 'pic-car-hilux-tall.jpg'),
    ('image', 'pic-car-camry', 'pic-car-camry-tall.jpg'),
    ('image', 'pic-car-f150', 'pic-car-f150-tall.jpg'),
    ('image', 'pic-car-pajero', 'pic-car-pajero-tall.jpg'),
    ('image', 'pic-car-gtr', 'pic-car-gtr-tall.jpg'),
    ('image', 'pic-car-bentley', 'pic-car-bentley-tall.jpg'),
    ('image', 'zaman-ps1', 'zaman-ps1-tall.jpg'),
    ('image', 'zaman-megadrive', 'zaman-megadrive-tall.jpg'),
    ('image', 'zaman-n64', 'zaman-n64-tall.jpg'),
    ('image', 'zaman-mini4wd', 'zaman-mini4wd-tall.jpg'),
    ('image', 'zaman-pogs', 'zaman-pogs-tall.jpg'),
    ('image', 'zaman-dreamcast', 'zaman-dreamcast-tall.jpg'),
    ('image', base || '1789215379646-xc9w20.jpg', 'pic-car-porsche-q-tall.jpg'),
    ('answer_image', 'pic-place-أور', 'pic-place-ur-tall.jpg'),
    ('answer_image', 'pic-place-القدس', 'pic-place-quds-tall.jpg'),
    ('answer_image', 'pic-place-قصر-الحمراء', 'pic-place-alhambra-tall.jpg'),
    ('answer_image', 'pic-kilma-aleyal-kibrit', 'pic-kilma-aleyal-kibrit-tall.jpg'),
    ('answer_image', 'pic-kilma-zilzal', 'pic-kilma-zilzal-tall.jpg'),
    ('answer_image', 'pic-kilma-selfie', 'pic-kilma-selfie-tall.jpg'),
    ('answer_image', 'pic-kilma-daya-daya', 'pic-kilma-daya-daya-tall.jpg'),
    ('answer_image', 'pic-kilma-madrasat-almushaghibin', 'pic-kilma-madrasat-almushaghibin-tall.jpg'),
    ('answer_image', 'pic-kilma-saq-albambu', 'pic-kilma-saq-albambu-tall.jpg'),
    ('answer_image', 'pic-kilma-wahid-sifr', 'pic-kilma-wahid-sifr-tall.jpg'),
    ('answer_image', 'pic-kilma-azoubi-alsalmiya', 'pic-kilma-azoubi-alsalmiya-tall.jpg'),
    ('answer_image', 'pic-kilma-alnazir', 'pic-kilma-alnazir-tall.jpg'),
    ('answer_image', 'pic-kilma-asal-eswed', 'pic-kilma-asal-eswed-tall.jpg'),
    ('answer_image', 'pic-place-سد-مأرب', 'pic-place-marib-tall.jpg'),
    ('answer_image', 'pic-kilma-ayyam-shamiya', 'pic-kilma-ayyam-shamiya-tall.jpg'),
    ('answer_image', 'pic-kilma-alfusul-alarbaa', 'pic-kilma-alfusul-alarbaa-tall.jpg'),
    ('answer_image', 'pic-kilma-ila-abi-w-ummi', 'pic-kilma-ila-abi-w-ummi-tall.jpg'),
    ('answer_image', 'pic-place-الهرم-الأكبر', 'pic-place-khufu-tall.jpg'),
    ('answer_image', 'pic-place-تدمر', 'pic-place-palmyra-tall.jpg'),
    ('answer_image', 'pic-place-وادي-الملوك', 'pic-place-kings-valley-tall.jpg'),
    ('answer_image', 'pic-place-سقارة', 'pic-place-saqqara-tall.jpg'),
    ('answer_image', 'pic-kilma-bye-bye-london', 'pic-kilma-bye-bye-london-tall.jpg'),
    ('answer_image', 'pic-place-بحيرة-بيقال', 'pic-place-baikal-tall.jpg'),
    ('answer_image', 'pic-place-متحف-اللوفر', 'pic-place-louvre-tall.jpg'),
    ('answer_image', 'pic-place-ملعب-سانتياغو-برنابيو', 'pic-place-bernabeu-tall.jpg'),
    ('answer_image', 'pic-place-آيا-صوفيا', 'pic-place-hagia-sophia-tall.jpg'),
    ('answer_image', 'pic-place-بوابة-براندنبورغ', 'pic-place-brandenburg-tall.jpg'),
    ('answer_image', 'pic-place-قصر-طوب-قابي', 'pic-place-topkapi-tall.jpg'),
    ('answer_image', 'pic-place-القسطنطينية', 'pic-place-constantinople-tall.jpg'),
    ('answer_image', base || '1789760365695-hcyycx.jpg', 'zaman-saturn-tall.jpg'),
    ('answer_image', 'pic-place-كولوسيوم', 'pic-place-colosseum-tall.jpg'),
    ('answer_image', 'pic-place-تخت-جمشيد', 'pic-place-persepolis-tall.jpg'),
    ('answer_image', base || '1789216639231-ps2lyg.jpg', 'pic-car-porsche-a-tall.jpg');

  select string_agg(p.new, '، ') into missing
    from tall_pics p
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/' || p.new);
  if missing is not null then
    raise exception 'صور غائبة من الدلو: %', missing;
  end if;

  update public.question_overrides o
     set image = base || p.new
    from tall_pics p
   where p.col = 'image' and o.image = p.old;
  get diagnostics q = row_count;

  update public.question_overrides o
     set answer_image = base || p.new
    from tall_pics p
   where p.col = 'answer_image' and o.answer_image = p.old;
  get diagnostics a = row_count;

  -- وجهُ الطيّب صالح صورةُ سؤالٍ أيضاً (ADM9826 «من صاحب الصورة؟»).
  update public.question_overrides
     set image = base || 'pic-face-tayeb-salih-tall.jpg'
   where image = 'pic-face-tayeb-salih';

  raise notice 'بُدّلت % صورة سؤال و% صورة إجابة', q, a;
end $$;
