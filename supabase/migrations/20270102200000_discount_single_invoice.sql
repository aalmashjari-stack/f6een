-- كود الخصم لشراءٍ واحد فعلاً (فحص ٢ يناير ٢٠٢٧، «أصلح الثلاثة»).
--
-- كان اللاعب يفتح عدّة صفحات دفعٍ مخصومة قبل أن يدفع، ثمّ يدفعها كلّها بالخصم:
-- pay_create تسأل عمّا دُفع، وما لم يُدفع بعدُ كان يبقى مفتوحاً ويُفتح معه غيره.
--
-- الآن: رابطٌ مخصوم واحد في الوقت الواحد، عمره 15 دقيقة (PaymentExpiry عند ماي
-- فاتورة). والمنع هنا لا في pay_settle: من دفع تُضاف ألعابه دائماً.
--
-- والفواتير المخصومة المفتوحة قبل هذه الهجرة تبقى صالحةً حتى تنتهي عند ماي فاتورة.

alter table public.purchases add column payment_url text;

comment on column public.purchases.payment_url is
  'رابط صفحة الدفع — تعيده pay_create لمن فتح الباقة نفسها بالخصم نفسه ثانيةً';

create or replace function public.pay_create(p_games integer, p_amount numeric, p_return_url text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := (select auth.uid());
  list   numeric;
  was    numeric;
  price  numeric;
  disc   public.user_discounts;
  pid    uuid;
  ret    text;
  d      jsonb;
  prev   record;
  held   public.purchases;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  select amount, old_amount into list, was from public.purchase_packs where games = p_games;
  if list is null then
    raise exception 'unknown_pack';
  end if;

  /* (٣) الخصم لشراءٍ واحد: ما عُلّق من محاولاتٍ مخصومة سابقة يُسأل عنه ماي فاتورة
     أوّلاً — فإن كانت إحداها دُفعت فقد استُهلك الخصم، ولا يُفتح به دفعٌ ثانٍ. */
  for prev in
    select id from public.purchases
     where user_id = uid and status = 'pending' and code is not null
       and invoice_id is not null and created_at > now() - interval '3 days'
     order by created_at desc
     limit 5
  loop
    begin
      perform public.pay_settle(prev.id);
    exception when others then
      null;
    end;
  end loop;

  select * into disc from public.user_discounts
   where user_id = uid and (expires_at is null or expires_at > now())
   for update;
  price := case when disc.user_id is null then list else public.discounted(list, disc.percent) end;

  /* تطبيقٌ منزَّل قبل التخفيض يرسل السعر القديم المكتوب فيه: يُقبل، والمحاسَبة
     بـprice الجديد. ولا يُقبل قديمٌ أرخص من الجديد — فلا يُحاسَب أحدٌ بأكثر ممّا رأى. */
  if disc.user_id is not null then
    was := public.discounted(was, disc.percent);
  end if;
  if p_amount is distinct from price
     and not coalesce(p_amount = was and was > price, false) then
    raise exception 'price_changed';
  end if;

  /* (٤) ورابطٌ مخصوم واحد في الوقت الواحد. يأتي بعد قفل صفّ الخصم أعلاه، فنداءان
     معاً يقف ثانيهما حتى يُحفظ الأوّل. الباقة نفسها تعيد الرابط نفسه، وغيرُها
     تنتظر انتهاءه. والحجز أطول من عمر الرابط بخمس دقائق: من بدأ الدفع في آخر
     لحظة يكتمل دفعه قبل أن يُفتح غيره. */
  if disc.user_id is not null then
    select * into held from public.purchases
     where user_id = uid and status = 'pending' and code = disc.code
       and payment_url is not null and created_at > now() - interval '20 minutes'
     order by created_at desc
     limit 1;
    if found then
      if held.games = p_games and held.amount = price
         and held.created_at > now() - interval '15 minutes' then
        return held.payment_url;
      end if;
      raise exception 'discount_in_use';
    end if;
  end if;

  if (select count(*) from public.purchases
       where user_id = uid and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'too_many_payments';
  end if;

  insert into public.purchases (user_id, games, amount, code, list_amount)
  values (uid, p_games, price, disc.code, list)
  returning id into pid;

  ret := case
    when p_return_url ~ '^https://(www\.)?f6een\.com/'
      then split_part(p_return_url, '?', 1)
    else 'https://f6een.com/'
  end;

  d := public.mf_request('POST', '/v3/payments', jsonb_build_object(
    'Order', jsonb_build_object('Amount', price, 'Currency', 'KWD', 'ExternalIdentifier', pid::text),
    'Customer', jsonb_build_object('Name', 'فطين', 'Reference', pid::text),
    'IntegrationUrls', jsonb_build_object('Redirection', ret || '?pay=' || pid::text),
    'Language', 'AR',
    'NotificationOption', 'LINK'
  ) || case when disc.user_id is null then '{}'::jsonb else jsonb_build_object(
    'PaymentExpiry', to_char((now() + interval '15 minutes') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  ) end);

  update public.purchases set invoice_id = d ->> 'InvoiceId', payment_url = d ->> 'PaymentURL' where id = pid;
  return d ->> 'PaymentURL';
end;
$$;
