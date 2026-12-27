-- صور إجابات الدفعة المنوّعة لـ«مسلسلات كويتية كلاسيكية» (علي ٢٧ ديسمبر ٢٠٢٦).
-- تُطبَّق بعد رفع مجلّد kuwaiti-series-new، وتفحص صور الأسئلة معها.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/';
  missing text;
begin
  create temp table kws_pics (q text primary key, f text not null) on commit drop;
  insert into kws_pics values
    ('الأختان بزيّ العمل في هذه الصورة بطلتا أيّ مسلسل؟', 'big-kws-dunya-poster.jpg'),
    ('ما اسم الأختين بطلتي «على الدنيا السلام»؟', 'big-kw-dunya.jpg'),
    ('بأيّ اسمٍ كان نبيل ابن العمّ يُدلَّل في «على الدنيا السلام»؟', 'big-kw-samir.jpg'),
    ('إلى أين عادت الأختان ركضاً وحافيتين في نهاية «على الدنيا السلام»؟', 'big-kw-dunya-hospital.jpg'),
    ('ما وظيفة «بو ردح» في «قاصد خير»؟', 'big-kw-qased.jpg'),
    ('ما السرّ الذي كان «بو ردح» يخفيه عن الناس في «قاصد خير»؟', 'big-kws-burdah.jpg'),
    ('ما اسم هذه الشخصيّة التي حكمت المدينة بالظلم في «الغرباء»؟', 'big-kw-ghuraba.jpg'),
    ('أيّ مسلسلٍ تراثيّ كويتيّ يعرفه الناس باسم بطله «كامل الأوصاف»؟', 'big-kw-ghuraba.jpg'),
    ('أيّ سوقٍ كويتيّ قديم سُمّي به مسلسلٌ جمع عبدالحسين عبدالرضا وسعد الفرج؟', 'big-kw-maqasees.jpg'),
    ('في أيّ مسلسلٍ تراثيّ ظهر عبدالحسين عبدالرضا بهذا الشكل؟', 'big-kws-iskafi.jpg'),
    ('لماذا وضع الوزير ورجاله «معروف» مكان الوالي في «زمان الإسكافي»؟', 'big-kws-iskafi.jpg'),
    ('ماذا كان يحدث لكلّ رجلٍ يتزوّج «طيبة» في «سليمان الطيب»؟', 'big-kw-suad.jpg'),
    ('بأيّ عملٍ دخلت «بزة» بيت أبو خالد أوّل مرّة في «الشريب بزة»؟', 'big-kws-bazza.jpg'),
    ('هذان الأب والأمّ من أيّ مسلسلٍ تربويّ شهير؟', 'big-kws-tahiya.jpg'),
    ('كيف كان بو مرزوق وصديقه بو عادل يكسبان رزقهما أوّل ما تقاعدا؟', 'big-kws-marzouq.jpg'),
    ('لمن كانت الجدّة «حبابة» تقصّ الحكايات؟', 'big-kws-hababa.jpg'),
    ('ما اسم الفريج الذي كان «عتيج» يحلّ قضايا أهله؟', 'big-kws-atawiya.jpg'),
    ('من الممثّل الذي اشتهر بشخصيّة «كامل الأوصاف»؟', 'big-kw-ghanem.jpg'),
    ('أيّ نجمتين لعبتا دور الأختين في «على الدنيا السلام»؟', 'big-kw-dunya.jpg'),
    ('أيّ شخصيّةٍ تراثيّة مشهورة بنوادرها كانت بطل مسلسلٍ كويتيّ قدّمه إبراهيم الصلال؟', 'big-kws-juha.jpg'),
    ('«غا غو غا» لازمة شخصيّةٍ في أيّ مسلسل؟', 'big-kw-samir.jpg'),
    ('لماذا أدخل العمّ بنتَي أخيه مستشفى المجانين في «على الدنيا السلام»؟', 'big-kw-mufidi.jpg'),
    ('مقدّمة أيّ مسلسلٍ تغنّت بسكرتيرةٍ اسمها «تراجي»؟', 'big-kws-atawiya.jpg'),
    ('ممَّ كانت أم سليمان تخاف لو تزوّج ابنها في «سليمان الطيب»؟', 'big-kws-umsulaiman.jpg'),
    ('كم عدد أبناء «سعود» و«عائشة» في الجزء الأوّل من «إلى أبي وأمي مع التحية»؟', 'big-kws-tahiya-kids.jpg'),
    ('ما الذي جذب «كنعان» إلى رئيسة التحرير «دلال» في «بو قلبين»؟', 'big-kw-dawood.jpg'),
    ('بأيّ شخصيّةٍ كانت «هند» تتنكّر لتقاوم الظلم في «الغرباء»؟', 'big-kw-miaad.jpg'),
    ('ما اسم المدينة التي غزاها «كامل الأوصاف»؟', 'big-kw-ghuraba.jpg'),
    ('عمَّن كان «عجاج» يبحث حين سافر إلى «مدينة الرياح»؟', 'big-kw-aql.jpg'),
    ('هذه لقطة من مسلسلٍ تراثيّ بطله «عجاج»، فما اسمه؟', 'big-kw-riyah.jpg'),
    ('مسلسلٌ عن الضرّتين «غنيمة» و«دلال»، وهذه لقطة منه، فما اسمه؟', 'big-kws-kharaj.jpg'),
    ('ماذا أصاب «سليمان أبو الريش» بعد أن تزوّج على زوجته في «خرج ولم يعد»؟', 'big-kw-ghanem.jpg'),
    ('ما اسم شخصيّة عبدالحسين عبدالرضا في هذه اللقطة من «قاصد خير»؟', 'big-kw-qased.jpg'),
    ('ما الحدث الذي أوقف تصوير «قاصد خير» بعد أن بدأ؟', 'big-kw-qased.jpg'),
    ('ماذا قال «شركان» للناس بعد أن سجن «بدر الزمان»؟', 'big-kws-badr.jpg'),
    ('على ماذا كانت «بزة» تخطّط بعد أن تزوّجت أبو خالد في «الشريب بزة»؟', 'big-kws-bazza.jpg'),
    ('عمّ كان الأخوان «أجلح» و«أملح» يبحثان في مسلسلهما الفكاهيّ؟', 'big-kws-ajlah.jpg'),
    ('لماذا لبس الوالي ثياب الإسكافي في «زمان الإسكافي»؟', 'big-kws-iskafi.jpg'),
    ('كيف حاول الطمّاعون التخلّص من «سلمان» في «الطماعون»؟', 'big-kws-tammaoun.jpg'),
    ('لأجل من دخلت «نورة» السجن ظلماً في «ثمن عمري»؟', 'big-kws-thaman.jpg'),
    ('بمَ أقنعت الخطّابة «أم سليمان» لتقبل بـ«طيبة» زوجةً لابنها؟', 'big-kw-maryam.jpg'),
    ('هذه لقطة لخالد العبيد بدور «شركان»، من أيّ مسلسل؟', 'big-kws-badr.jpg'),
    ('كم طلباً وعد الوالي زوجته «وداد» أن ينفّذه لها في «رحلة العجائب»؟', 'big-kws-rihla.jpg'),
    ('كم سنةً كان على «شهاب» أن يغيب في «رحلة العجائب»؟', 'big-kw-nabhan.jpg'),
    ('«شهاب» ابن الوالي بطل المسلسل الذي منه هذه اللقطة، فما اسمه؟', 'big-kws-rihla.jpg'),
    ('ماذا كان «راهي» يبيع في محلّه في «أبو الفلوس»؟', 'big-kws-fulous.jpg'),
    ('أيّ مشروعٍ فتحه بو مرزوق وبو عادل بعد أن باعا التاكسي؟', 'big-kw-ahmadsaleh.jpg'),
    ('لماذا تزوّج «مرزوق» الأرملة «أزهار» في «بو مرزوق»؟', 'big-kw-haifa.jpg'),
    ('من كانت تدبّر الخطط ليقع المهندس «نوح» في حبّ «سعاد» في «درس خصوصي»؟', 'big-kws-dars.jpg'),
    ('لقطة العرس هذه من أيّ مسلسلٍ لعبدالحسين عبدالرضا؟', 'big-kws-dars.jpg'),
    ('من غنّى مقدّمة «على الدنيا السلام»؟', 'big-kw-balushi.jpg'),
    ('من كتب «على الدنيا السلام» و«الغرباء» و«إلى أبي وأمي مع التحية»؟', 'big-kw-tareq.jpg'),
    ('من ربّت «عجاج» وكشفت له السرّ في نهاية «مدينة الرياح»؟', 'big-kw-riyah.jpg'),
    ('ما اسم «عجاج» الحقيقيّ الذي أخبره به أبوه في «مدينة الرياح»؟', 'big-kw-aql.jpg'),
    ('لماذا لم يستطع اليتيم أن يشكو ظلم أقاربه في «جرح الزمن»؟', 'big-kws-jarh.jpg'),
    ('ماذا كان ينقص التاجر الغنيّ «بو ناصر» في «دارت الأيام»؟', 'big-kws-darat.jpg'),
    ('ماذا سمّت «شريفة» ولدها عناداً لزوجها «بو ناصر» في «دارت الأيام»؟', 'big-kws-darat.jpg'),
    ('على أيّ آلةٍ كان «عجيب» ابن جحا يعزف في «مذكرات جحا»؟', 'big-kws-juha.jpg'),
    ('أيّ قائدٍ مغوليّ هدّد بغزو مدينة جحا في «مذكرات جحا»؟', 'big-kw-obaid.jpg'),
    ('ماذا أراد اللصوص أن يسرقوا من التاجر أبو حمد في «الإبريق المكسور»؟', 'big-kws-ibriq.jpg');
  select string_agg(distinct x.f, '، ') into missing from (
    select f from kws_pics union all select * from (values
    ('kws-q-dunya.jpg'),
    ('kws-q-kamel.jpg'),
    ('kws-q-iskafi.jpg'),
    ('kws-q-tahiya.jpg'),
    ('kws-q-riyah.jpg'),
    ('kws-q-kharaj.jpg'),
    ('kws-q-burdah.jpg'),
    ('kws-q-badr.jpg'),
    ('kws-q-rihla.jpg'),
    ('kws-q-dars.jpg')) as t(f)) x
   where not exists (
     select 1 from storage.objects o where o.bucket_id = 'art' and o.name = 'questions/' || x.f);
  if missing is not null then raise exception 'صور غائبة من الدلو: %', missing; end if;

  update public.question_drafts d set answer_image = base || p.f from kws_pics p
   where d.category = 'مسلسلات كويتية كلاسيكية' and d.status = 'pending'
     and d.question = p.q and d.answer_image is null;
  update public.question_overrides d set answer_image = base || p.f from kws_pics p
   where d.category = 'مسلسلات كويتية كلاسيكية' and d.question = p.q and d.answer_image is null;
end $$;
