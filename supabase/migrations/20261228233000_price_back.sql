-- رجوع عن خصم الـ75٪ (قرار علي ٢٨ ديسمبر ٢٠٢٦): الأسعار كما كانت منذ ٢٩ نوفمبر،
-- وهي نفسها المكتوبة في التطبيقات المنزَّلة. فلا سعر سابق يُقبل بعدها:
-- `old_amount` فارغ، و`pay_create` يقبل سعر القاعدة وحده.
--
-- تُطبَّق بعد نشر الموقع: قبلها يقبل `pay_create` السعرين، وبعدها لا يُقبل 0.500.

insert into public.purchase_packs (games, amount) values
  (1, 1.250),
  (2, 2.250),
  (5, 4.750),
  (10, 8.500)
on conflict (games) do update set amount = excluded.amount, old_amount = null;
