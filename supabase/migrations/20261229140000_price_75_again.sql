-- خصم 75٪ على كلّ الباقات (طلب علي ٢٩ ديسمبر ٢٠٢٦): كلّ لعبة بـ0.500 د.ك.
-- الموقع والتطبيق منذ 1.7 يقرآن السعر من هنا، فيظهر فيهما فور التطبيق.
--
-- السعر السابق يُحفظ في `old_amount`: تطبيق 1.6 وما قبله يرسله لأنّه مكتوب فيه،
-- فيقبله `pay_create` ويحاسب بالجديد الأرخص.
-- وللرجوع: amount = old_amount ثمّ old_amount = null.

update public.purchase_packs set old_amount = amount;

insert into public.purchase_packs (games, amount) values
  (1, 0.500),
  (2, 1.000),
  (5, 2.500),
  (10, 5.000)
on conflict (games) do update set amount = excluded.amount;
