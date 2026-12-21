/*
  مقاطعُ الأسئلة في النسخة الاحتياطيّة — طلب علي ٢١ ديسمبر ٢٠٢٦.

  اللقطة كانت تسرد ملفّات دلو art وحده. يُضاف مفتاحٌ مستقلّ `storage.clips` لدلو
  clips، و`storage.objects` يبقى لصور art كما هو: فالسكربت القديم يعمل مع الدالّة
  الجديدة، والجديد مع القديمة.
*/

create or replace function backup.snapshot()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t    text;
  rows jsonb;
  out  jsonb := '{}'::jsonb;
begin
  for t in
    select table_name from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE'
     order by table_name
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into rows;
    out := out || jsonb_build_object('public.' || t, rows);
  end loop;

  out := out
    || jsonb_build_object('auth.users',
         (select coalesce(jsonb_agg(to_jsonb(u)), '[]'::jsonb) from auth.users u))
    || jsonb_build_object('auth.identities',
         (select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb) from auth.identities i))
    || jsonb_build_object('storage.objects',
         (select coalesce(jsonb_agg(jsonb_build_object(
                   'name', o.name, 'size', (o.metadata->>'size')::bigint, 'updated_at', o.updated_at)
                   order by o.name), '[]'::jsonb)
            from storage.objects o where o.bucket_id = 'art'))
    || jsonb_build_object('storage.clips',
         (select coalesce(jsonb_agg(jsonb_build_object(
                   'name', o.name, 'size', (o.metadata->>'size')::bigint, 'updated_at', o.updated_at)
                   order by o.name), '[]'::jsonb)
            from storage.objects o where o.bucket_id = 'clips'));
  return out;
end $$;

revoke all on function backup.snapshot() from public, anon, authenticated;
grant execute on function backup.snapshot() to backup_reader;
