-- **تغييرُ مستوى مسوّدةٍ قبل اعتمادها** (طلب علي ١٩ ديسمبر ٢٠٢٦): سؤالٌ جيّد
-- في مستوىً غير مستواه لم يكن له إلّا «استبعد» أو الاعتماد ثمّ التصحيح من لسان
-- الأسئلة. الاعتماد يقرأ `level` من المسوّدة نفسها، فلا تعديل فيه.

create or replace function public.admin_set_draft_level(p_id bigint, p_level text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.question_drafts;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  if p_level is null or p_level not in ('سهل', 'متوسط', 'صعب') then
    raise exception 'bad_level';
  end if;

  /* المعلَّق وحده: ما اعتُمد صار سؤالاً في البنك، ومستواه يُغيَّر من لسان الأسئلة. */
  select * into d from public.question_drafts x
   where x.id = p_id and x.status = 'pending' for update;
  if not found then
    raise exception 'draft_decided';
  end if;

  /* اقتراحُ نقلٍ إلى المستوى الذي هو عليه ليس نقلاً — «استبعد» هو الردّ. */
  if d.move_of is not null and d.from_level = p_level then
    raise exception 'same_level';
  end if;

  update public.question_drafts set level = p_level where id = p_id;
end;
$$;

revoke execute on function public.admin_set_draft_level(bigint, text) from public, anon;
grant  execute on function public.admin_set_draft_level(bigint, text) to authenticated;
