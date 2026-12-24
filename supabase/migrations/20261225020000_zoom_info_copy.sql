-- نبذة «زووم»: الصورة تُرى ولا تُلمس (ملاحظة علي ٢٥ ديسمبر ٢٠٢٦).
do $$
declare
  col text;
  n integer := 0;
  k integer;
begin
  for col in select column_name from information_schema.columns
              where table_schema = 'public' and table_name = 'categories' and column_name like 'info\_%' loop
    execute format('update public.categories set %1$I = $1 where name = $2 and %1$I = $3', col)
      using 'صورة مقرّبة جدّاً لشيء تعرفه: دقّق في تفاصيلها واعرف ما هو.', 'زووم',
            'صورة مقرّبة جدّاً لشيء تعرفه: اعرفه من ملمسه وتفاصيله.';
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  if n <> 1 then raise exception 'المتوقَّع نبذة واحدة والمعدَّل %', n; end if;
end $$;
