-- أسعار ٧٥٪ (قرار علي ٢٨ ديسمبر ٢٠٢٦): كلّ لعبة بـ0.500 د.ك في كلّ الباقات.
--
-- الأسعار مكتوبة داخل التطبيقات المنزَّلة، و`pay_create` كان يرفض بـ`price_changed`
-- أيّ سعرٍ غير سعر القاعدة — فتغييرُه وحده يوقف الشراء في كلّ تطبيقٍ لم يُحدَّث.
-- لذلك يُحفظ السعر السابق في `old_amount`، ويُقبل من الجهاز، ويُحاسَب بالجديد الأرخص.
--
-- **تُطبَّق قبل نشر الموقع**: الموقع القديم يبقى يشتري بعدها، والجديد قبلها لا يشتري.

alter table public.purchase_packs add column old_amount numeric(10, 3);

comment on column public.purchase_packs.old_amount is
  'السعر السابق المكتوب في تطبيقاتٍ منزَّلة: يقبله pay_create ويحاسب بـamount الأرخص';

update public.purchase_packs set old_amount = amount;

insert into public.purchase_packs (games, amount) values
  (1, 0.500),
  (2, 1.000),
  (5, 2.500),
  (10, 5.000)
on conflict (games) do update set amount = excluded.amount;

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
  ));

  update public.purchases set invoice_id = d ->> 'InvoiceId' where id = pid;
  return d ->> 'PaymentURL';
end;
$$;
