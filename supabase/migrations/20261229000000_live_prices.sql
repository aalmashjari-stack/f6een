-- الأسعار تُقرأ من هنا (طلب علي ٢٨ ديسمبر ٢٠٢٦): كانت مكتوبة داخل التطبيق،
-- فبقي خصم الـ75٪ خفيّاً في المنزَّل منه حتى يُحدَّث. الموقع والتطبيق (من البناء
-- 12) يقرآن `amount` والمشطوب `was_amount`، فتغييرُ الصفّ يظهر فيهما بلا بناء.
--
-- `old_amount` يبقى للبناءات الأقدم وحدها.

alter table public.purchase_packs
  add column was_amount numeric(10, 3) check (was_amount >= amount);

comment on column public.purchase_packs.was_amount is
  'السعر المشطوب المعروض — والخصم المكتوب يُحسب منه ومن amount؛ فارغ أو مساوٍ للسعر = بلا خصم';

update public.purchase_packs set was_amount = games * 2.000;
