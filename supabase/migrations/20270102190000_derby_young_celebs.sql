/* «مشاهير وهم صغار» تدخل الديربي والحق ما تلحق بسهلها ومتوسطها
   (طلب علي ٢ يناير ٢٠٢٧). كانت خارجهما منذ إنشائها (20261226160000). */
do $$
declare n integer;
begin
  update public.categories set derby = true
   where name = 'مشاهير وهم صغار' and not hidden;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'المتوقَّع فئة واحدة ظاهرة والموجود %', n; end if;
end $$;
