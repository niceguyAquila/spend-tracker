-- A Type may allow many Transaction Types. Each Future Credit picks one of them.
-- Example: Type Office can be Rent on one Future Credit and Food on another.

drop index if exists public.uq_business_ledger_type_transaction_type_maps_type;

create unique index if not exists uq_business_ledger_type_transaction_type_maps_pair
  on public.business_ledger_type_transaction_type_maps(entry_type_id, transaction_type_id);

alter table public.business_ledger_entries
  add column if not exists transaction_type_id uuid null
  references public.business_ledger_transaction_types(id) on delete restrict;

create index if not exists idx_business_ledger_entries_transaction_type
  on public.business_ledger_entries(transaction_type_id);

create or replace function public.business_ledger_entry_transaction_type_allowed()
returns trigger
language plpgsql
as $$
begin
  if NEW.transaction_type_id is null then
    return NEW;
  end if;

  if not NEW.is_future_credit and not coalesce(NEW.was_future_credit, false) then
    NEW.transaction_type_id := null;
    return NEW;
  end if;

  if not exists (
    select 1
    from public.business_ledger_type_transaction_type_maps m
    where m.entry_type_id = NEW.entry_type_id
      and m.transaction_type_id = NEW.transaction_type_id
  ) then
    raise exception 'This Transaction Type is not mapped to the selected Type.';
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_business_ledger_entry_transaction_type_allowed
  on public.business_ledger_entries;
create trigger trg_business_ledger_entry_transaction_type_allowed
before insert or update on public.business_ledger_entries
for each row execute function public.business_ledger_entry_transaction_type_allowed();

-- Future Credit slices are Type + the Transaction Type chosen on that entry + Actor + Currency.
-- The app merges slices back into Type rows and summarizes by Transaction Type.
drop function if exists public.get_big_book_vendor_actor_future_outstanding(uuid[], uuid[], uuid[], text[], date, date);

create or replace function public.get_big_book_vendor_actor_future_outstanding(
  p_actor_ids uuid[] default null,
  p_vendor_ids uuid[] default null,
  p_vendor_type_ids uuid[] default null,
  p_currency_codes text[] default null,
  p_date_from date default null,
  p_date_to date default null
)
returns table (
  entry_type_id uuid,
  type_name text,
  transaction_type_id uuid,
  transaction_type_name text,
  actor_id uuid,
  actor_code text,
  actor_display_name text,
  currency text,
  outstanding numeric,
  open_credit_count bigint,
  unknown_balance_count bigint
)
language sql
stable
as $$
  select
    e.entry_type_id,
    coalesce(t.name, '-') as type_name,
    e.transaction_type_id,
    tt.name as transaction_type_name,
    e.responsible_actor_id as actor_id,
    a.actor_code::text,
    a.display_name as actor_display_name,
    e.currency_code as currency,
    coalesce(sum(b.open_balance) filter (where b.open_balance > 0), 0)::numeric as outstanding,
    count(*) filter (where b.open_balance > 0)::bigint as open_credit_count,
    count(*) filter (where b.open_balance is null)::bigint as unknown_balance_count
  from public.business_ledger_obligation_balances b
  join public.business_ledger_entries e on e.id = b.obligation_id
  join public.big_book_actors a on a.id = e.responsible_actor_id
  left join public.business_ledger_types t on t.id = e.entry_type_id
  left join public.business_ledger_transaction_types tt on tt.id = e.transaction_type_id
  where b.kind = 'credit'
    and b.is_future_credit = true
    and b.closed_at is null
    and (b.open_balance is null or b.open_balance > 0)
    and (p_actor_ids is null or e.responsible_actor_id = any(p_actor_ids))
    and (p_vendor_ids is null or e.vendor_id = any(p_vendor_ids))
    and (p_vendor_type_ids is null or e.vendor_type_id = any(p_vendor_type_ids))
    and (p_currency_codes is null or e.currency_code = any(p_currency_codes))
    and (p_date_from is null or e.entry_date >= p_date_from)
    and (p_date_to is null or e.entry_date <= p_date_to)
  group by
    e.entry_type_id, t.name,
    e.transaction_type_id, tt.name,
    e.responsible_actor_id, a.actor_code, a.display_name, e.currency_code
  order by
    case e.currency_code
      when 'IDR' then 0 when 'MYR' then 1 when 'USDT' then 2 when 'TRX' then 3 else 4
    end,
    outstanding desc,
    coalesce(t.name, '-'),
    a.display_name;
$$;

revoke all on function public.get_big_book_vendor_actor_future_outstanding(uuid[], uuid[], uuid[], text[], date, date) from anon;
grant execute on function public.get_big_book_vendor_actor_future_outstanding(uuid[], uuid[], uuid[], text[], date, date) to authenticated;

-- Group edit writes the chosen Transaction Type with the rest of the member row.
create or replace function public.big_book_update_group(
  p_group_id uuid,
  p_label text,
  p_remark text,
  p_entries jsonb,
  p_expected_entry_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_members uuid[];
  v_expected uuid[];
  v_keep uuid[];
  v_remove uuid[];
  v_bad uuid[];
  v_count integer;
  v_updated uuid[] := '{}'::uuid[];
  v_inserted uuid[] := '{}'::uuid[];
  v_new_id uuid;
  v_changed integer;
  r record;
begin
  if not public.is_admin() then
    raise exception using errcode = 'PT403', message = 'not_admin', detail = 'Admin access required.';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception using errcode = 'PT422', message = 'invalid_command',
      detail = 'Entries must be an array.';
  end if;
  v_count := jsonb_array_length(p_entries);
  if v_count < 2 or v_count > 50 then
    raise exception using errcode = 'PT422', message = 'invalid_command',
      detail = 'A grouped transaction needs 2 to 50 entries.';
  end if;
  if char_length(trim(coalesce(p_label, ''))) < 2 then
    raise exception using errcode = 'PT422', message = 'invalid_command',
      detail = 'Group label must be at least 2 characters.';
  end if;

  perform 1 from public.business_ledger_entry_groups g where g.id = p_group_id for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'group_not_found', detail = 'Group not found.';
  end if;

  v_members := array(
    select e.id from public.business_ledger_entries e where e.group_id = p_group_id order by e.id
  );
  perform 1 from public.business_ledger_entries e where e.id = any(v_members) order by e.id for update;

  if p_expected_entry_ids is not null then
    v_expected := array(select distinct x from unnest(p_expected_entry_ids) as x order by x);
    if v_expected is distinct from v_members then
      raise exception using errcode = 'PT409', message = 'group_changed',
        detail = 'The transactions in this group changed since you opened the editor. Refresh and try again.',
        hint = jsonb_build_object('member_ids', v_members)::text;
    end if;
  end if;

  v_keep := array(
    select (x ->> 'id')::uuid
    from jsonb_array_elements(p_entries) as x
    where nullif(x ->> 'id', '') is not null
  );
  if cardinality(v_keep) <> (select count(distinct k) from unnest(v_keep) as k) then
    raise exception using errcode = 'PT422', message = 'invalid_command',
      detail = 'An entry is listed twice.';
  end if;

  v_bad := array(select k from unnest(v_keep) as k where k <> all(v_members) order by k);
  if cardinality(v_bad) > 0 then
    raise exception using errcode = 'PT422', message = 'entry_not_in_group',
      detail = 'Some entries do not belong to this group.',
      hint = jsonb_build_object('ids', v_bad)::text;
  end if;

  v_remove := array(select m from unnest(v_members) as m where m <> all(v_keep) order by m);
  -- Settlement rows leave through "Delete record" (linked set) or "Undo settlement".

  v_bad := array(
    select distinct x.id
    from unnest(v_remove) as x(id)
    where exists (
        select 1 from public.business_ledger_settlement_allocations a
        where a.payment_entry_id = x.id or a.obligation_entry_id = x.id
      )
      or exists (
        select 1 from public.business_ledger_entries e
        where e.id = x.id and e.settlement_request_id is not null
      )
    order by x.id
  );
  if cardinality(v_bad) > 0 then
    raise exception using errcode = 'PT409', message = 'settlement_rows_in_removal',
      detail = 'Some removed transactions are part of a credit/debt settlement.',
      hint = jsonb_build_object('ids', v_bad)::text;
  end if;

  update public.business_ledger_entry_groups g
  set label = trim(p_label), remark = nullif(p_remark, ''), updated_by = v_actor
  where g.id = p_group_id;

  if cardinality(v_remove) > 0 then
    delete from public.business_ledger_entries e where e.id = any(v_remove);
  end if;

  for r in
    select *
    from jsonb_to_recordset(p_entries) as x(
      id uuid,
      entry_date date,
      entry_direction text,
      entry_type_id uuid,
      vendor_type_id uuid,
      vendor_id uuid,
      pocket_id uuid,
      action_by_id uuid,
      explanation text,
      amount numeric,
      currency_code text,
      remark text,
      responsible_actor_id uuid,
      is_credit boolean,
      is_future_credit boolean,
      is_debt boolean,
      transaction_type_id uuid
    )
  loop
    if r.id is not null then
      update public.business_ledger_entries e
      set
        entry_date = r.entry_date,
        entry_direction = r.entry_direction,
        entry_type_id = r.entry_type_id,
        vendor_type_id = r.vendor_type_id,
        vendor_id = r.vendor_id,
        pocket_id = r.pocket_id,
        action_by_id = r.action_by_id,
        explanation = r.explanation,
        amount = r.amount,
        currency_code = r.currency_code,
        remark = nullif(r.remark, ''),
        responsible_actor_id = r.responsible_actor_id,
        is_credit = coalesce(r.is_credit, false),
        is_future_credit = coalesce(r.is_future_credit, false),
        is_debt = coalesce(r.is_debt, false),
        transaction_type_id = r.transaction_type_id,
        updated_by = v_actor
      where e.id = r.id
        and e.group_id = p_group_id
        and (
          e.entry_date, e.entry_direction, e.entry_type_id, e.vendor_type_id, e.vendor_id,
          e.pocket_id, e.action_by_id, e.explanation, e.amount, e.currency_code, e.remark,
          e.responsible_actor_id, e.is_credit, e.is_future_credit, e.is_debt, e.transaction_type_id
        ) is distinct from (
          r.entry_date, r.entry_direction, r.entry_type_id, r.vendor_type_id, r.vendor_id,
          r.pocket_id, r.action_by_id, r.explanation, r.amount::numeric(18, 4), r.currency_code,
          nullif(r.remark, ''), r.responsible_actor_id, coalesce(r.is_credit, false),
          coalesce(r.is_future_credit, false), coalesce(r.is_debt, false), r.transaction_type_id
        );
      get diagnostics v_changed = row_count;
      if v_changed > 0 then
        v_updated := v_updated || r.id;
      end if;
    else
      insert into public.business_ledger_entries (
        group_id, entry_date, entry_direction, entry_type_id, vendor_type_id, vendor_id,
        pocket_id, action_by_id, explanation, amount, currency_code, remark, responsible_actor_id,
        is_credit, is_future_credit, is_debt, transaction_type_id, created_by, updated_by
      )
      values (
        p_group_id, r.entry_date, r.entry_direction, r.entry_type_id, r.vendor_type_id, r.vendor_id,
        r.pocket_id, r.action_by_id, r.explanation, r.amount, r.currency_code, nullif(r.remark, ''),
        r.responsible_actor_id, coalesce(r.is_credit, false), coalesce(r.is_future_credit, false),
        coalesce(r.is_debt, false), r.transaction_type_id, v_actor, v_actor
      )
      returning id into v_new_id;
      v_inserted := v_inserted || v_new_id;
    end if;
  end loop;

  return jsonb_build_object(
    'updated_ids', to_jsonb(v_updated),
    'inserted_ids', to_jsonb(v_inserted),
    'deleted_ids', to_jsonb(v_remove)
  );
end;
$$;

revoke all on function public.big_book_update_group(uuid, text, text, jsonb, uuid[]) from public, anon;
grant execute on function public.big_book_update_group(uuid, text, text, jsonb, uuid[]) to authenticated;
