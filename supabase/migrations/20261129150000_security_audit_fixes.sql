-- ثلاثة إصلاحات من الفحص الأمنيّ ٢٩ نوفمبر ٢٠٢٦ (مهارة Cloudflare security-audit،
-- reports/فحص-أمني-2026-11-29.md) — طلب علي «أصلح الثلاث».

-- ─── ١. حارس روابط الصور: مشروعنا وحده، وبلا حروف تكسر CSS ─────────────
-- كان `is_art_ref` يقبل `https://<أيّ مشروع>.supabase.co/.../public/art/<أيّ شيء>`:
-- صورةٌ من دلو art في مشروع Supabase يملكه غيرنا تمرّ (فتُحمَّل عند كلّ لاعب
-- من خادمه، ويبدّلها بعد الاعتماد)، ولاحقةٌ مثل `x), url(https://…)` تمرّ أيضاً
-- فتضيف طبقةً إلى `url(...)` في categoryArt.ts. والحارس قبله كان مثبَّتاً على
-- مشروعنا (20260923170000)، وتعميمه في 20260925190000 أسقط التثبيت.
-- الآن: معرّف المشروع مثبَّت، والرابط منتهٍ، وممنوع فيه الفراغ والاقتباس
-- والأقواس والشرطة المائلة العكسيّة وعلامتا < > — لا قائمةُ حروفٍ ضيّقة،
-- فأسماء الملفّات القائمة (ومنها ما رُفع بسكربتات) تبقى صالحة.
-- والمفاتيح المشحونة (celeb-/landmark-/zaman-/pic-) كما هي.
create or replace function public.is_art_ref(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p ~ '^(celeb|landmark|zaman|pic)-[^/:[:space:]]+$'
      or p ~ '^https://ajtexbwnrzwidoncbodi\.supabase\.co/storage/v1/object/public/art/[^[:space:]"''()\\<>]+$'
$$;

-- ─── ٢. استبدال صور الدلو ونقلها للمدير العامّ وحده ─────────────────────
-- الحذف صار للمدير العامّ في 20260925190000 لأنّ ملفّاً يختفي يكسر سؤاله عند
-- الجميع؛ لكنّ سياسة UPDATE بقيت `is_admin()`، فالمحرّر يكتب فوق ملفٍّ قائم
-- (upsert) أو ينقله (move) — الأثر نفسه من بابٍ آخر. واللوحة لا تحتاج UPDATE
-- أصلاً: الرفع باسمٍ فريد بختمٍ زمنيّ بلا upsert (src/lib/uploads.ts). فتُحذف.
drop policy if exists "art: admin replaces" on storage.objects;

-- ─── ٣. ذاكرة الأسئلة بسقف ──────────────────────────────────────────────
-- كان اللاعب يكتب في used_questions أيّ نصٍّ بأيّ عدد، فحسابٌ واحد يملأ قاعدةً
-- مشتركة حتى حدّ الخطّة — والجار `sessions.state` سُقّف بـ1MB للسبب نفسه
-- (20261006120000). المعرّفات الحقيقيّة سبعة أحرف (E001، Q12345…)، والبنك كلّه
-- آلاف؛ فالحدّان أدناه بعيدان عن أيّ لاعبٍ حقيقيّ.
-- `not valid`: لا يُفحص الموجود (لا يفشل التطبيق على صفٍّ قديم)، ويُفرض على كلّ جديد.
alter table public.used_questions
  add constraint used_questions_qid_len check (char_length(question_id) <= 64) not valid;

-- عشرون ألف صفٍّ للحساب. `offset` على فهرس (user_id, used_at) يتوقّف عند الحدّ
-- ولا يعدّ الجدول. والمشغّل يسبق فحص التعارض، فـ`touchUsedIds` (upsert لمعرّفٍ
-- موجود) كان سيُرفض عند السقف — فالمعرّف الموجود يمرّ أوّلاً، ولا يُرفض إلّا الجديد.
create function public.used_questions_cap()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.used_questions
     where user_id = new.user_id and question_id = new.question_id
  ) then
    return new;
  end if;
  if exists (
    select 1 from public.used_questions
     where user_id = new.user_id
     offset 20000 limit 1
  ) then
    raise exception 'used_questions_cap';
  end if;
  return new;
end;
$$;

revoke execute on function public.used_questions_cap() from public, anon, authenticated;

create trigger used_questions_cap
  before insert on public.used_questions
  for each row execute function public.used_questions_cap();
