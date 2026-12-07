-- Transaction Type classifies a ledger Type. It is not stored on ledger entries.
-- Future Credit reads it through the Type → Transaction Type map.

create table if not exists public.business_ledger_transaction_types (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_ledger_transaction_types_code_check check (char_length(trim(code)) >= 2),
  constraint business_ledger_transaction_types_name_check check (char_length(trim(name)) >= 2)
);

create unique index if not exists uq_business_ledger_transaction_types_code
  on public.business_ledger_transaction_types(lower(trim(code)));

create unique index if not exists uq_business_ledger_transaction_types_name
  on public.business_ledger_transaction_types(lower(trim(name)));

create index if not exists idx_business_ledger_transaction_types_active_sort
  on public.business_ledger_transaction_types(is_active, sort_order, name);

drop trigger if exists trg_business_ledger_transaction_types_updated_at
  on public.business_ledger_transaction_types;
create trigger trg_business_ledger_transaction_types_updated_at
before update on public.business_ledger_transaction_types
for each row execute function public.set_row_updated_at();

-- One Type maps to at most one Transaction Type. Many Types may share one.
create table if not exists public.business_ledger_type_transaction_type_maps (
  id uuid primary key default gen_random_uuid(),
  entry_type_id uuid not null references public.business_ledger_types(id) on delete cascade,
  transaction_type_id uuid not null references public.business_ledger_transaction_types(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_business_ledger_type_transaction_type_maps_type
  on public.business_ledger_type_transaction_type_maps(entry_type_id);

create index if not exists idx_business_ledger_type_transaction_type_maps_tx_type
  on public.business_ledger_type_transaction_type_maps(transaction_type_id);

drop trigger if exists trg_business_ledger_type_transaction_type_maps_updated_at
  on public.business_ledger_type_transaction_type_maps;
create trigger trg_business_ledger_type_transaction_type_maps_updated_at
before update on public.business_ledger_type_transaction_type_maps
for each row execute function public.set_row_updated_at();

alter table public.business_ledger_transaction_types enable row level security;
alter table public.business_ledger_type_transaction_type_maps enable row level security;

grant select, insert, update, delete on table public.business_ledger_transaction_types to authenticated;
grant select, insert, update, delete on table public.business_ledger_transaction_types to service_role;
grant select, insert, update, delete on table public.business_ledger_type_transaction_type_maps to authenticated;
grant select, insert, update, delete on table public.business_ledger_type_transaction_type_maps to service_role;

drop policy if exists business_ledger_transaction_types_select_admin
  on public.business_ledger_transaction_types;
create policy business_ledger_transaction_types_select_admin
on public.business_ledger_transaction_types
for select
to authenticated
using (public.is_admin());

drop policy if exists business_ledger_transaction_types_write_admin
  on public.business_ledger_transaction_types;
create policy business_ledger_transaction_types_write_admin
on public.business_ledger_transaction_types
for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists business_ledger_type_transaction_type_maps_select_admin
  on public.business_ledger_type_transaction_type_maps;
create policy business_ledger_type_transaction_type_maps_select_admin
on public.business_ledger_type_transaction_type_maps
for select
to authenticated
using (public.is_admin());

drop policy if exists business_ledger_type_transaction_type_maps_write_admin
  on public.business_ledger_type_transaction_type_maps;
create policy business_ledger_type_transaction_type_maps_write_admin
on public.business_ledger_type_transaction_type_maps
for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

-- Future Credit outstanding stays bucketed by Type + Actor + Currency.
-- Transaction Type is joined for display and for the separate summary.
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
    tt.id as transaction_type_id,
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
  left join public.business_ledger_type_transaction_type_maps m on m.entry_type_id = e.entry_type_id
  left join public.business_ledger_transaction_types tt on tt.id = m.transaction_type_id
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
    tt.id, tt.name,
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
