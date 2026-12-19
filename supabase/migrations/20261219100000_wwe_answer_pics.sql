-- صورٌ كبيرة مع الإجابة في «المصارعة الحرة» — علي ١٨ ديسمبر ٢٠٢٦.
-- الصور تُرفع من اللوحة إلى `art/questions/`، وهذه تربطها بمسوّداتها، وبالأسئلة
-- التي اعتُمدت قبل الربط (بمعرّف السؤال المحفوظ في المسوّدة).
--
-- **لا يُربط سؤالٌ بصورةٍ غائبة**: إن نقص ملفٌّ واحد توقّفت الهجرة كلّها.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
  n integer;
begin
  create temp table wwe_pics (draft bigint primary key, k text not null) on commit drop;
  insert into wwe_pics (draft, k) values
    (11564, 'big-wwe-undertaker'),
    (11565, 'big-wwe-rock'),
    (11566, 'big-wwe-cena-hand'),
    (11567, 'big-wwe-mysterio'),
    (11568, 'big-wwe-austin'),
    (11569, 'big-wwe-wrestlemania'),
    (11570, 'big-wwe-rumble'),
    (11573, 'big-wwe-hogan'),
    (11574, 'big-wwe-kane'),
    (11575, 'big-wwe-sledgehammer'),
    (11577, 'big-wwe-batista'),
    (11578, 'big-wwe-hardys'),
    (11579, 'big-wwe-reigns'),
    (11580, 'big-wwe-khali'),
    (11581, 'big-wwe-trump'),
    (11582, 'big-wwe-snake'),
    (11583, 'big-wwe-rko'),
    (11584, 'big-wwe-lesnar'),
    (11585, 'big-wwe-wwf'),
    (11586, 'big-wwe-raw'),
    (11587, 'big-wwe-riyadh'),
    (11588, 'big-wwe-fire'),
    (11589, 'big-wwe-tag'),
    (11590, 'big-wwe-tapout'),
    (11591, 'big-wwe-jorts'),
    (11593, 'big-wwe-mitb'),
    (11594, 'big-wwe-andre'),
    (11595, 'big-wwe-socko'),
    (11596, 'big-wwe-viper'),
    (11597, 'big-wwe-yes'),
    (11598, 'big-wwe-wooo'),
    (11599, 'big-wwe-tombstone'),
    (11600, 'big-wwe-hell-cell'),
    (11601, 'big-wwe-panda'),
    (11602, 'big-wwe-table'),
    (11603, 'big-wwe-worms'),
    (11604, 'big-wwe-yokozuna'),
    (11605, 'big-wwe-cody'),
    (11606, 'big-wwe-wcw'),
    (11607, 'big-wwe-warrior'),
    (11608, 'big-wwe-undertaker97'),
    (11609, 'big-wwe-eddie'),
    (11610, 'big-wwe-hbk'),
    (11611, 'big-wwe-bret'),
    (11612, 'big-wwe-dx'),
    (11613, 'big-wwe-collapse'),
    (11614, 'big-wwe-goldberg'),
    (11615, 'big-wwe-spear'),
    (11616, 'big-wwe-chyna'),
    (11617, 'big-wwe-ufc'),
    (11618, 'big-wwe-strowman'),
    (11619, 'big-wwe-elbow'),
    (11620, 'big-wwe-urn'),
    (11621, 'big-wwe-heyman'),
    (11622, 'big-wwe-ambrose'),
    (11623, 'big-wwe-cena17'),
    (11626, 'big-wwe-chamber'),
    (11628, 'big-wwe-streak'),
    (11629, 'big-wwe-hbk24'),
    (11630, 'big-wwe-flair'),
    (11631, 'big-wwe-gunther'),
    (11632, 'big-wwe-vader'),
    (11633, 'big-wwe-mansoor'),
    (11634, 'big-wwe-riyadh2'),
    (11635, 'big-wwe-zayn'),
    (11636, 'big-wwe-sheik'),
    (11637, 'big-wwe-cell-door'),
    (11638, 'big-wwe-eddie2'),
    (11639, 'big-wwe-biker'),
    (11640, 'big-wwe-nwo'),
    (11641, 'big-wwe-swanton'),
    (11642, 'big-wwe-styles'),
    (11643, 'big-wwe-angle'),
    (11644, 'big-wwe-superkick'),
    (11645, 'big-wwe-sting'),
    (11646, 'big-wwe-warrior2'),
    (11647, 'big-wwe-mankind'),
    (11648, 'big-wwe-evolution'),
    (11649, 'big-wwe-jericho'),
    (11650, 'big-wwe-fiend'),
    (11651, 'big-wwe-kofi'),
    (11652, 'big-wwe-asuka'),
    (11653, 'big-wwe-shane'),
    (11654, 'big-wwe-mexico'),
    (11655, 'big-wwe-stephanie'),
    (11656, 'big-wwe-edge'),
    (11657, 'big-wwe-becky'),
    (11658, 'big-wwe-duggan'),
    (11659, 'big-wwe-tyson'),
    (11660, 'big-wwe-savage');

  select string_agg(p.k, '، ') into missing
    from wwe_pics p
   where not exists (
     select 1 from storage.objects o
      where o.bucket_id = 'art' and o.name = 'questions/' || p.k || '.jpg');
  if missing is not null then
    raise exception 'صور غائبة من الدلو: %', missing;
  end if;

  update public.question_drafts d
     set answer_image = base || p.k || '.jpg'
    from wwe_pics p
   where d.id = p.draft and d.category = 'المصارعة الحرة';
  get diagnostics n = row_count;
  if n <> 90 then
    raise exception 'المتوقَّع 90 مسوّدة والموجود %', n;
  end if;

  update public.question_overrides q
     set answer_image = base || p.k || '.jpg'
    from wwe_pics p
    join public.question_drafts d on d.id = p.draft
   where d.question_id is not null and q.question_id = d.question_id
     and q.category = 'المصارعة الحرة';
  get diagnostics n = row_count;
  raise notice 'رُبطت 90 مسوّدة و% سؤالاً معتمداً', n;
end $$;
