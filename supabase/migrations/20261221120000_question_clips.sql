/*
   سؤالٌ بمقطع — صوتٌ أو فيديو (طلب علي ٢١ ديسمبر ٢٠٢٦): «من المطرب؟»
   و«ما اسم الأغنية؟» والمقطعُ يشتغل من اللعبة نفسها.

   المقطع ملفٌّ في دلو `clips` ورابطُه في عمود `clip`، فيصل بلا تحديث المتجر
   كصور دلو `art`. والمشغّلُ وحده في الشيفرة.

   **والتطبيقات الأقدم تتخطّاه**: لا تعرف `clip` فكانت ستعرض «من المطرب؟»
   بلا صوت. فالمشغّل (trigger) يكتب في `image` مفتاحاً لا ملفّ له
   (`pic-clip`)، وهي تطرح سؤالاً صورتُه ليست في إصدارها (`imageInThisBuild`،
   منذ ٢٢ سبتمبر). والمفتاحُ نفسه يُخرج السؤال من فحص تكرار النصّ — كأسئلة
   الصور، نصُّها قالبٌ واحد. والإصدار الجديد يُسقطه حين يرى `clip`.

   تُطبَّق قبل نشر الموقع: اللوحة الجديدة تُرسل `p_clip`.
*/

alter table public.question_overrides add column clip text;

comment on column public.question_overrides.clip is
  'رابط مقطع صوت أو فيديو في دلو clips. يُشغَّل مع السؤال، في الجولة الجماعية وحدها.';

create function public.is_clip_ref(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p ~ '^https://ajtexbwnrzwidoncbodi\.supabase\.co/storage/v1/object/public/clips/[A-Za-z0-9_-]+\.(mp3|m4a|mp4)$'
$$;

/* الاسم قبل `question_overrides_image_guard` أبجديّاً، فيسبقه: ذاك يرى المفتاحَ مكتوباً. */
create function public.question_overrides_clip_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.clip is not null then
    if not public.is_clip_ref(new.clip) then
      raise exception 'bad_clip_url' using hint = 'المقطع من دلو clips فقط';
    end if;
    new.image := 'pic-clip';
  elsif new.image = 'pic-clip' then
    new.image := null;
  end if;
  return new;
end;
$$;

create trigger question_overrides_clip_guard
  before insert or update on public.question_overrides
  for each row execute function public.question_overrides_clip_guard();

/* ═══════════════ الدلو: قراءةٌ عامّة، رفعٌ للمدير، حذفٌ للمدير العامّ ═══════════════ */

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', true, 20 * 1024 * 1024, array['audio/mpeg', 'audio/mp4', 'video/mp4']);

create policy "clips: admin uploads"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'clips' and public.is_admin());

create policy "clips: super deletes"
  on storage.objects for delete to authenticated
  using (bucket_id = 'clips' and public.is_super());

/* ═══════════════ الدوالّ: من آخر تعريفٍ لكلٍّ منها، ومعها `clip` ═══════════════ */

create or replace function public.question_bank()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'mode',
    case when coalesce((select f.enabled from public.app_flags f where f.key = 'bank_in_db'), false)
         then 'db' else 'overlay' end,
    'rows',
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'question_id', o.question_id, 'category', o.category, 'level', o.level,
        'topic', o.topic, 'question', o.question, 'answer', o.answer,
        'image', o.image, 'answer_image', o.answer_image, 'clip', o.clip, 'family', o.family
      ) order by o.question_id)
      from public.question_overrides o
    ), '[]'::jsonb)
  );
$$;

create or replace function public.admin_questions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.is_admin() then coalesce((
    select jsonb_agg(jsonb_build_object(
      'question_id', o.question_id, 'category', o.category, 'level', o.level,
      'topic', o.topic, 'question', o.question, 'answer', o.answer,
      'image', o.image, 'answer_image', o.answer_image, 'clip', o.clip, 'family', o.family,
      'origin', o.origin, 'updated_at', o.updated_at
    ) order by o.updated_at desc)
    from public.question_overrides o
  ), '[]'::jsonb) else '[]'::jsonb end;
$$;

drop function public.admin_save_question(text, text, text, text, text, text, text, text);

create function public.admin_save_question(
  p_id           text default null,
  p_category     text default null,
  p_level        text default null,
  p_topic        text default null,
  p_question     text default null,
  p_answer       text default null,
  p_image        text default null,
  p_answer_image text default null,
  p_clip         text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  qid      text := nullif(btrim(coalesce(p_id, '')), '');
  fresh    boolean := qid is null;
  kind     text;
  old_cat  text;
  old_lvl  text;
  twin     text;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;

  if btrim(coalesce(p_question, '')) = '' or btrim(coalesce(p_answer, '')) = '' then
    raise exception 'empty_question';
  end if;

  if btrim(coalesce(p_category, '')) = '' then
    raise exception 'no_category';
  end if;

  if p_level not in ('سهل', 'متوسط', 'صعب') then
    raise exception 'bad_level';
  end if;

  /* النصّ نفسه (بعد التطبيع) موجودٌ بمعرّفٍ آخر — كما في الرفع بالجملة
     والاعتماد؛ وأسئلة الصور خارج الفحص لأنّ نصّها قالبٌ («من هذا؟»). */
  if nullif(btrim(coalesce(p_image, '')), '') is null
     and nullif(btrim(coalesce(p_clip, '')), '') is null then
    select o.question_id into twin
      from public.question_overrides o
     where public.norm_question(o.question) = public.norm_question(p_question)
       and o.image is null
       and (qid is null or o.question_id <> qid)
     limit 1;
    if twin is not null then
      raise exception 'سؤالٌ بالنصّ نفسه موجود: %', twin;
    end if;
  end if;

  if fresh then
    qid := public.admin_qid();
    kind := 'new';
  else
    select o.origin, o.category, o.level into kind, old_cat, old_lvl
      from public.question_overrides o where o.question_id = qid;
    kind := coalesce(kind, 'override');
  end if;

  insert into public.question_overrides
    (question_id, category, level, topic, question, answer, image, answer_image, clip,
     origin, updated_by)
  values
    (qid, btrim(p_category), p_level, nullif(btrim(coalesce(p_topic, '')), ''),
     btrim(p_question), btrim(p_answer),
     nullif(btrim(coalesce(p_image, '')), ''),
     nullif(btrim(coalesce(p_answer_image, '')), ''),
     nullif(btrim(coalesce(p_clip, '')), ''),
     kind, (select auth.uid()))
  on conflict (question_id) do update
    set category     = excluded.category,
        level        = excluded.level,
        topic        = excluded.topic,
        question     = excluded.question,
        answer       = excluded.answer,
        image        = excluded.image,
        answer_image = excluded.answer_image,
        clip         = excluded.clip,
        updated_at   = now(),
        updated_by   = excluded.updated_by;

  /* انتقل من خليّة إلى أخرى: الخليّة التي غادرها تُقاس كما لو حُذف منها. */
  if old_cat is not null and (old_cat <> btrim(p_category) or old_lvl <> p_level) then
    perform public.assert_cell_floor(old_cat, old_lvl);
  end if;

  return qid;
end;
$$;

revoke execute on function public.admin_save_question(text, text, text, text, text, text, text, text, text) from public, anon;
grant  execute on function public.admin_save_question(text, text, text, text, text, text, text, text, text) to authenticated;
