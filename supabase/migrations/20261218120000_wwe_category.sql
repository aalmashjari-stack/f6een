-- فئة «المصارعة الحرة» (WWE) تحت «رياضة» — طلب علي ١٨ ديسمبر ٢٠٢٦.
--
-- 90 سؤالاً (30 × سهل/متوسط/صعب) تصل من المسوّدات بعد اعتماده، ولا تظهر
-- الفئة للاعبين قبل ذلك. وخارج الديربي كأخواتها في التصنيف، وبلا رسمة بعد.
-- والسؤال المثال ليس في البنك.

insert into public.categories (name, group_name, is_extra, derby, hidden, sort, info_brief, info_q, info_a) values
  ('المصارعة الحرة', 'رياضة', true, false, false, 9,
   'نجوم WWE وحركاتهم ولحظاتهم الشهيرة من هوغان إلى اليوم.',
   'ما اللقب الذي اشتهر به المصارع «بول وايت» بسبب ضخامته؟',
   'بيغ شو (Big Show)')
on conflict (name) do update set group_name = excluded.group_name;
