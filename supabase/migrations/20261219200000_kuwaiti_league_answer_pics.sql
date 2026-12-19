-- صورٌ كبيرة مع الإجابة في «الدوري الكويتي» — علي ١٩ ديسمبر ٢٠٢٦: «ضيف صور
-- للأجوبة وخلّها هذي دائماً قاعدة».
-- الصور تُرفع من اللوحة إلى `art/questions/`، وهذه تربطها بمسوّداتها، وبالأسئلة
-- التي اعتُمدت قبل الربط. والصورة الواحدة قد تخدم أكثر من سؤال (شعار النادي).
--
-- **لا يُربط سؤالٌ بصورةٍ غائبة**: إن نقص ملفٌّ واحد توقّفت الهجرة كلّها.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  n integer;
begin
  create temp table kw_pics (draft bigint primary key, k text not null) on commit drop;
  insert into kw_pics (draft, k) values
    (11752, 'big-kw-logo-kuwait'),
    (11753, 'big-kw-zain'),
    (11754, 'big-kw-mutawa'),
    (11755, 'big-kw-champions-kuwait'),
    (11756, 'big-kw-mutawa-17'),
    (11757, 'big-kw-orange'),
    (11758, 'big-kw-logo-qadsia'),
    (11759, 'big-kw-bashar'),
    (11760, 'big-kw-stadium-hamad'),
    (11761, 'big-kw-stadium-sabah'),
    (11762, 'big-kw-stadium-sadaqa'),
    (11763, 'big-kw-invasion'),
    (11764, 'big-kw-somah'),
    (11765, 'big-kw-emircup'),
    (11766, 'big-kw-harban'),
    (11767, 'big-kw-khatib'),
    (11768, 'big-kw-dakhil'),
    (11769, 'big-kw-yaqoub'),
    (11770, 'big-kw-logo-jahra'),
    (11771, 'big-kw-qadsia-yarmouk'),
    (11772, 'big-kw-logo-burgan'),
    (11773, 'big-kw-logo-nasr'),
    (11774, 'big-kw-abdullah-salem'),
    (11775, 'big-kw-logo-arabi'),
    (11776, 'big-kw-stadium-kuwait'),
    (11777, 'big-kw-supercup'),
    (11778, 'big-kw-ebrahim'),
    (11779, 'big-kw-logo-kazma'),
    (11780, 'big-kw-logo-shabab'),
    (11781, 'big-kw-logo-sahel'),
    (11782, 'big-kw-scolari'),
    (11783, 'big-kw-shehata'),
    (11784, 'big-kw-logo-nasr'),
    (11785, 'big-kw-logo-salmiya'),
    (11786, 'big-kw-logo-fahaheel'),
    (11787, 'big-kw-logo-jahra'),
    (11788, 'big-kw-kuwait-qadsia'),
    (11789, 'big-kw-viva'),
    (11790, 'big-kw-saad'),
    (11791, 'big-kw-logo-tadamon'),
    (11792, 'big-kw-mutawa-nassr'),
    (11793, 'big-kw-league-shield'),
    (11794, 'big-kw-champions-kuwait'),
    (11795, 'big-kw-zaki'),
    (11796, 'big-kw-huwaidi'),
    (11797, 'big-kw-logo-yarmouk'),
    (11798, 'big-kw-afccup-qadsia'),
    (11799, 'big-kw-afccup-kuwait'),
    (11800, 'big-kw-logo-qadsia'),
    (11801, 'big-kw-logo-arabi'),
    (11802, 'big-kw-dabbagh'),
    (11803, 'big-kw-khenissi'),
    (11804, 'big-kw-nada'),
    (11805, 'big-kw-ynasser'),
    (11806, 'big-kw-enezi'),
    (11807, 'big-kw-six-clubs'),
    (11808, 'big-kw-logo-kuwait'),
    (11809, 'big-kw-fahad'),
    (11810, 'big-kw-stadium-thamir'),
    (11811, 'big-kw-pele'),
    (11812, 'big-kw-kaifan'),
    (11813, 'big-kw-logo-jahra'),
    (11814, 'big-kw-logo-qadsia'),
    (11815, 'big-kw-logo-salmiya'),
    (11816, 'big-kw-matmour'),
    (11817, 'big-kw-basri'),
    (11818, 'big-kw-yaqoub-dakhil'),
    (11819, 'big-kw-dawla'),
    (11820, 'big-kw-yaqoub'),
    (11821, 'big-kw-logo-arabi'),
    (11822, 'big-kw-logo-fahaheel'),
    (11823, 'big-kw-logo-yarmouk'),
    (11824, 'big-kw-logo-arabi'),
    (11825, 'big-kw-ajmi'),
    (11826, 'big-kw-fabiano'),
    (11827, 'big-kw-khabba'),
    (11828, 'big-kw-logo-tadamon'),
    (11829, 'big-kw-judo'),
    (11830, 'big-kw-esteghlal'),
    (11831, 'big-kw-malaga'),
    (11832, 'big-kw-karamah'),
    (11833, 'big-kw-iraq-iran'),
    (11834, 'big-kw-logo-arabi'),
    (11835, 'big-kw-logo-kuwait'),
    (11836, 'big-kw-logo-arabi'),
    (11837, 'big-kw-lazio'),
    (11838, 'big-kw-khaldi'),
    (11839, 'big-kw-dakhil'),
    (11840, 'big-kw-abdulkarim'),
    (11841, 'big-kw-macala');

  select string_agg(distinct p.k, '، ') into missing
    from kw_pics p
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/' || p.k || '.jpg');
  if missing is not null then
    raise exception 'صور غائبة من الدلو: %', missing;
  end if;

  update public.question_drafts d
     set answer_image = base || p.k || '.jpg'
    from kw_pics p
   where d.id = p.draft and d.category = 'الدوري الكويتي';
  get diagnostics n = row_count;
  if n <> 90 then
    raise exception 'المتوقَّع 90 مسوّدة والموجود %', n;
  end if;

  update public.question_overrides q
     set answer_image = base || p.k || '.jpg'
    from kw_pics p
    join public.question_drafts d on d.id = p.draft
   where d.question_id is not null and q.question_id = d.question_id
     and q.category = 'الدوري الكويتي';
  get diagnostics n = row_count;
  raise notice 'رُبطت 90 مسوّدة و% سؤالاً معتمداً', n;
end $$;
