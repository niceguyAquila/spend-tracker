-- Open credit, future credit, and debt rows can be corrected until they are
-- settled. After credit_settled_at or debt_settled_at is set, the record's
-- contents stay put. Reopen (clearing those timestamps) is still allowed, and
-- so are updated_by / settlement-note columns written by that reopen.

create or replace function public.business_ledger_settlement_entry_guard()
returns trigger
language plpgsql
as $$
begin
  if (OLD.credit_settled_at is not null or OLD.debt_settled_at is not null)
    and (
      NEW.entry_date is distinct from OLD.entry_date
      or NEW.entry_direction is distinct from OLD.entry_direction
      or NEW.entry_type_id is distinct from OLD.entry_type_id
      or NEW.vendor_type_id is distinct from OLD.vendor_type_id
      or NEW.vendor_id is distinct from OLD.vendor_id
      or NEW.pocket_id is distinct from OLD.pocket_id
      or NEW.action_by_id is distinct from OLD.action_by_id
      or NEW.explanation is distinct from OLD.explanation
      or NEW.amount is distinct from OLD.amount
      or NEW.currency_code is distinct from OLD.currency_code
      or NEW.remark is distinct from OLD.remark
      or NEW.responsible_actor_id is distinct from OLD.responsible_actor_id
      or NEW.is_credit is distinct from OLD.is_credit
      or NEW.is_future_credit is distinct from OLD.is_future_credit
      or NEW.is_debt is distinct from OLD.is_debt
      or NEW.group_id is distinct from OLD.group_id
    )
  then
    raise exception using
      errcode = 'PT409',
      message = 'This credit, future credit, or debt is already settled. Reopen it before editing.';
  end if;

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
