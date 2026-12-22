-- تسهيل «معلومات عامة» (طلب علي ٢١ ديسمبر ٢٠٢٦): حجب الـ18 الأصعب من «صعب» بعد اعتماد البدائل.
do $$
declare
  n integer;
begin
  insert into public.question_flags (question_id, status, note, reviewed_at)
  select o.question_id, 'disabled', 'تسهيل معلومات عامة 21 ديسمبر', now()
    from public.question_overrides o
   where o.category = 'معلومات عامة' and o.level = 'صعب'
     and o.question_id in ('ADM8679', 'ADM8674', 'ADM8670', 'ADM8595', 'ADM8671', 'ADM8597', 'ADM8591', 'ADM8571', 'ADM8759', 'ADM8667', 'ADM8656', 'ADM8645', 'ADM8611', 'ADM8659', 'ADM8673', 'ADM8646', 'ADM8610', 'ADM8592')
  on conflict (question_id) do update set status = 'disabled', note = excluded.note, reviewed_at = now();

  select count(*) into n from public.question_overrides o
    left join public.question_flags f on f.question_id = o.question_id
   where o.category = 'معلومات عامة' and o.level = 'صعب' and coalesce(f.status, 'ok') = 'ok';
  if n < 30 then raise exception 'خليّة صعب تنزل إلى %', n; end if;
end $$;
