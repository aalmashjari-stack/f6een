-- «منتجات»: 22 سؤالاً صار عن الشركة لا عن المنتج — طلب علي ١٩ ديسمبر ٢٠٢٦
-- («مو كلّ الأسئلة ما هذا المنتج»). واختير ما اسمُ شركته غيرُ اسمه ولا يظهر في
-- صورته: نوتيلا وماكنتوش بقيتا لأنّ اسم الشركة يبين فيهما.
--
-- وستّة مستويات تتبادل (3 ↔ 3) فتبقى كلّ خليّة 30: سؤال الشركة أصعب من سؤال المنتج.
do $$
declare
  n integer;
begin
  update public.question_overrides q
     set question = 'ما اسم الشركة المنتجة لهذا المنتج؟', answer = v.new
    from (values
    ('ADM11047', 'كيندر سربرايز (Kinder Surprise)', 'فيريرو (Ferrero)'),
    ('ADM11072', 'تيك تاك (Tic Tac)', 'فيريرو (Ferrero)'),
    ('ADM11085', 'رافايلو (Raffaello)', 'فيريرو (Ferrero)'),
    ('ADM11058', 'كيت كات (KitKat)', 'نستله (Nestlé)'),
    ('ADM11071', 'حليب نيدو (Nido)', 'نستله (Nestlé)'),
    ('ADM11111', 'ميلو (Milo)', 'نستله (Nestlé)'),
    ('ADM11056', 'إم آند إمز (M&M''s)', 'مارس (Mars)'),
    ('ADM11078', 'سنيكرز (Snickers)', 'مارس (Mars)'),
    ('ADM11059', 'أونو (UNO)', 'ماتيل (Mattel)'),
    ('ADM11061', 'لابوبو (Labubu)', 'بوب مارت (Pop Mart)'),
    ('ADM11096', 'دوريتوس (Doritos)', 'بيبسيكو (PepsiCo)'),
    ('ADM11114', 'ماونتن ديو (Mountain Dew)', 'بيبسيكو (PepsiCo)'),
    ('ADM11077', 'سائل المواعين فيري (Fairy)', 'بروكتر آند غامبل (P&G)'),
    ('ADM11097', 'هيد آند شولدرز (Head & Shoulders)', 'بروكتر آند غامبل (P&G)'),
    ('ADM11095', 'الورق اللاصق بوست إت (Post-it)', 'ثري إم (3M)'),
    ('ADM11084', 'إسفنجة سكوتش برايت (Scotch-Brite)', 'ثري إم (3M)'),
    ('ADM11099', 'عصير راني (Rani Float)', 'العوجان (Aujan)'),
    ('ADM11105', 'باربيكان (Barbican)', 'العوجان (Aujan)'),
    ('ADM11100', 'مونوبولي (Monopoly)', 'هاسبرو (Hasbro)'),
    ('ADM11130', 'بلاي دو (Play-Doh)', 'هاسبرو (Hasbro)'),
    ('ADM11118', 'كاميرا إنستاكس (Instax Mini)', 'فوجي فيلم (Fujifilm)'),
    ('ADM11110', 'ماء إيفيان (Evian)', 'دانون (Danone)')
    ) as v(id, old, new)
   where q.question_id = v.id and q.category = 'منتجات' and q.answer = v.old;
  get diagnostics n = row_count;
  if n <> 22 then raise exception 'تبدّل % لا 22', n; end if;

  update public.question_overrides q
     set level = v.new
    from (values
    ('ADM11056', 'سهل', 'متوسط'),
    ('ADM11059', 'سهل', 'متوسط'),
    ('ADM11061', 'سهل', 'متوسط'),
    ('ADM11076', 'متوسط', 'سهل'),
    ('ADM11073', 'متوسط', 'سهل'),
    ('ADM11092', 'متوسط', 'سهل')
    ) as v(id, old, new)
   where q.question_id = v.id and q.category = 'منتجات' and q.level = v.old;
  get diagnostics n = row_count;
  if n <> 6 then raise exception 'انتقل % لا 6', n; end if;
end $$;
