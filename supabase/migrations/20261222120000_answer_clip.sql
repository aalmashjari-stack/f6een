/*
   فيديو مع الإجابة (طلب علي ٢٢ ديسمبر ٢٠٢٦): «ابي احط فيديو مكان صورة الاجابة
   مو بس صورة». ملفّ MP4 في دلو `clips` نفسه ورابطُه في `answer_clip`.

   عمودٌ مستقلّ لا رابطُ فيديو في `answer_image`: التطبيقات الأقدم تعرض ذاك
   وسمَ صورة فتظهر مكسورة، أمّا العمود الجديد فلا تراه وتعرض صورة الإجابة إن
   وُجدت أو النصّ وحده.

   تُطبَّق قبل نشر الموقع: اللوحة الجديدة تُرسل `p_answer_clip`.
*/

alter table public.question_overrides add column answer_clip text
  constraint question_overrides_answer_clip_ref
  check (public.is_clip_ref(answer_clip) and answer_clip like '%.mp4');

comment on column public.question_overrides.answer_clip is
  'رابط فيديو MP4 في دلو clips يظهر مع الإجابة مكان صورتها. لا يظهر في «الحق ما تلحق».';

/* ═══════════════ الدوالّ: من آخر تعريفٍ لكلٍّ منها، ومعها `answer_clip` ═══════════════ */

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
        'image', o.image, 'answer_image', o.answer_image, 'clip', o.clip, 'answer_clip', o.answer_clip, 'family', o.family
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
      'image', o.image, 'answer_image', o.answer_image, 'clip', o.clip, 'answer_clip', o.answer_clip, 'family', o.family,
      'origin', o.origin, 'updated_at', o.updated_at
    ) order by o.updated_at desc)
    from public.question_overrides o
  ), '[]'::jsonb) else '[]'::jsonb end;
$$;

drop function public.admin_save_question(text, text, text, text, text, text, text, text, text);

create function public.admin_save_question(
  p_id           text default null,
  p_category     text default null,
  p_level        text default null,
  p_topic        text default null,
  p_question     text default null,
  p_answer       text default null,
  p_image        text default null,
  p_answer_image text default null,
  p_clip         text default null,
  p_answer_clip  text default null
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
    (question_id, category, level, topic, question, answer, image, answer_image, clip, answer_clip,
     origin, updated_by)
  values
    (qid, btrim(p_category), p_level, nullif(btrim(coalesce(p_topic, '')), ''),
     btrim(p_question), btrim(p_answer),
     nullif(btrim(coalesce(p_image, '')), ''),
     nullif(btrim(coalesce(p_answer_image, '')), ''),
     nullif(btrim(coalesce(p_clip, '')), ''),
     nullif(btrim(coalesce(p_answer_clip, '')), ''),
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
        /* null = لوحةٌ أقدم لا تعرف الحقل، فلا تمحوه؛ والفارغ إزالة. */
        answer_clip  = case when p_answer_clip is null then public.question_overrides.answer_clip
                            else excluded.answer_clip end,
        updated_at   = now(),
        updated_by   = excluded.updated_by;

  /* انتقل من خليّة إلى أخرى: الخليّة التي غادرها تُقاس كما لو حُذف منها. */
  if old_cat is not null and (old_cat <> btrim(p_category) or old_lvl <> p_level) then
    perform public.assert_cell_floor(old_cat, old_lvl);
  end if;

  return qid;
end;
$$;

revoke execute on function public.admin_save_question(text, text, text, text, text, text, text, text, text, text) from public, anon;
grant  execute on function public.admin_save_question(text, text, text, text, text, text, text, text, text, text) to authenticated;
