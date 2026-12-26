-- علي ٢٧ ديسمبر ٢٠٢٦: «ماراح اعتمدها لان اغلبها من ادى دور». تُستبعد الدفعة
-- المعلَّقة لتحلّ محلّها دفعةٌ منوّعة، وفيها بعضُ نصوصها.
update public.question_drafts
   set status = 'rejected', decided_at = now()
 where batch = '5327880b-3dd2-4a5d-9954-84dde754050d' and status = 'pending';
