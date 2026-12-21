-- تسهيل «معلومات عامة» (طلب علي ٢١ ديسمبر ٢٠٢٦): صور إجابة الـ15 المعتمدة.
-- تُطبَّق بعد رفع الصور؛ وإن نقص شيء توقّفت كلّها بلا أثر.
do $$
declare
  base constant text := 'https://ajtexbwnrzwidoncbodi.supabase.co/storage/v1/object/public/art/questions/big-general-';
  missing text;
  n integer;
begin
  create temp table gi_pics (k text primary key, q text not null) on commit drop;
  insert into gi_pics (k, q) values
    ('qadhafi', 'من الزعيم العربيّ الذي ألّف «الكتاب الأخضر»؟'),
    ('spain', 'في أيّ بلدٍ يركض الناس كلّ صيف في الشوارع أمام الثيران الهائجة؟'),
    ('shahryar', 'من الملك الذي كانت شهرزاد تروي له الحكايات كلّ ليلة؟'),
    ('heart', 'ما العضو الذي كان المصريّون القدماء يُبقونه داخل المومياء لأنّهم يرونه موضع العقل؟'),
    ('tulip', 'أيّ زهرةٍ جُنّ بها الهولنديّون قديماً حتى بيعت البصلة الواحدة منها بثمن بيت؟'),
    ('france', 'من أيّ بلدٍ أوروبيّ عاد الخميني إلى طهران سنة 1979؟'),
    ('camel', 'ما الحيوان الذي أشعل قتلُه حرب البسوس بين بكر وتغلب؟'),
    ('geisha', 'ماذا تُسمّى فنّانة الترفيه اليابانيّة التقليديّة ذات الوجه المطليّ بالأبيض؟'),
    ('hitler', 'أيّ فنٍّ أراد هتلر أن يدرسه في شبابه فرفضته أكاديميّة فيينا؟'),
    ('cuba', 'أيّ جزيرةٍ كادت الصواريخ السوفيتيّة فيها تُشعل حرباً نوويّة سنة 1962؟'),
    ('banana', 'أيّ فاكهةٍ تُنسب إليها «الجمهوريّات» الضعيفة التي تتحكّم بها الشركات؟'),
    ('konya', 'في أيّ مدينةٍ تركيّة يقع ضريح جلال الدين الروميّ؟'),
    ('singapore', 'أيّ دولةٍ آسيويّة اشتهرت بمنع بيع العلكة؟'),
    ('london', 'أيّ مدينةٍ افتتحت أوّل مترو أنفاقٍ في العالم؟'),
    ('cocoa', 'أيّ حبوبٍ استعملها شعب الأزتك في المكسيك نقوداً؟');

  select string_agg(p.k, '، ') into missing from gi_pics p
   where not exists (select 1 from storage.objects o
     where o.bucket_id = 'art' and o.name = 'questions/big-general-' || p.k || '.jpg');
  if missing is not null then raise exception 'صور غائبة من الدلو: %', missing; end if;

  update public.question_overrides o set answer_image = base || p.k || '.jpg'
    from gi_pics p where o.category = 'معلومات عامة' and o.question = p.q;
  get diagnostics n = row_count;
  if n <> 15 then raise exception 'المتوقَّع 15 والموجود %', n; end if;
end $$;
