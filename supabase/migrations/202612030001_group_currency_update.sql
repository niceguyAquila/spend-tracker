-- Grouped-transaction currency edits were rejected in two places:
--
-- 1. business_ledger_entry_pocket_matches raised when an IDR pocket stayed
--    attached to an entry whose currency changed. Pockets are IDR-only and the
--    editor no longer shows them, so a currency change detaches the pocket
--    instead of aborting the whole group save.
--
-- 2. trg_settlement_entry_guard refused any currency change on a settlement
--    payment. The obligation balance is the stored applied amount, not a
--    recomputation from the payment currency, so the payment's currency can be
--    corrected. Amount, rate, and cash flow stay locked. A credit or debt that
--    already has payments still cannot change currency: those applied amounts
--    are denominated in the obligation currency.

create or replace function public.business_ledger_entry_pocket_matches()
returns trigger
language plpgsql
as $$
declare
  pocket_actor_id uuid;
  pocket_currency text;
begin
  if NEW.pocket_id is null then
    return NEW;
  end if;

  select p.actor_id, p.currency_code
    into pocket_actor_id, pocket_currency
  from public.big_book_actor_pockets p
  where p.id = NEW.pocket_id;

  if pocket_actor_id is null then
    raise exception 'pocket_id (%) does not exist', NEW.pocket_id;
  end if;

  if pocket_actor_id <> NEW.responsible_actor_id then
    raise exception 'pocket_id (%) does not belong to responsible_actor_id (%)',
      NEW.pocket_id, NEW.responsible_actor_id;
  end if;

  if pocket_currency <> NEW.currency_code then
    NEW.pocket_id := null;
  end if;

  return NEW;
end;
$$;

create or replace function public.business_ledger_settlement_entry_guard()
returns trigger
language plpgsql
as $$
begin
  if (OLD.is_credit or OLD.is_debt)
    and (
      NEW.is_credit is distinct from OLD.is_credit
      or NEW.is_debt is distinct from OLD.is_debt
      or NEW.currency_code is distinct from OLD.currency_code
    )
    and exists (
      select 1 from public.business_ledger_settlement_allocations a
      where a.obligation_entry_id = OLD.id
    )
  then
    raise exception using
      errcode = 'PT409',
      message = 'A credit or debt with recorded payments cannot change its settlement type or currency.';
  end if;

  if (
      NEW.amount is distinct from OLD.amount
      or NEW.settlement_conversion_rate is distinct from OLD.settlement_conversion_rate
      or NEW.entry_direction is distinct from OLD.entry_direction
      or (NEW.is_credit and not OLD.is_credit)
      or (NEW.is_debt and not OLD.is_debt)
      or (NEW.is_future_credit and not OLD.is_future_credit)
    )
    and exists (
      select 1 from public.business_ledger_settlement_allocations a
      where a.payment_entry_id = OLD.id
    )
  then
    raise exception using
      errcode = 'PT409',
      message = 'A settlement payment''s amount, rate, and cash flow cannot change. Delete the linked set and record it again.';
  end if;

  return NEW;
end;
$$;
