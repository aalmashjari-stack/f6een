-- مسحُ رسالة «تواصل معنا» من اللوحة (طلب علي ١٧ ديسمبر ٢٠٢٦).
-- حذفٌ نهائيّ لا رجعة فيه، وللمدير العامّ وحده كقراءة الرسائل وفرزها.
-- والحذف بالدالّة لا بسياسة delete على الجدول: لا يُفتح الجدول نفسه.

create or replace function public.admin_delete_message(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_super() then
    raise exception 'not_super';
  end if;

  delete from public.messages where id = p_id;
end;
$$;

revoke execute on function public.admin_delete_message(uuid) from public, anon;
grant  execute on function public.admin_delete_message(uuid) to authenticated;
