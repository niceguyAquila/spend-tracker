import { roundBigBookAmount } from "@/lib/big-book/totals";
import type { BigBookCashflowCurrency, BigBookVendorActorOutstandingRow } from "@/lib/types";

/** Filter value for Future Credit rows whose Type has no Transaction Type. */
export const UNASSIGNED_TRANSACTION_TYPE_KEY = "unassigned";

/** Filter value that keeps every Future Credit type row. */
export const ALL_TRANSACTION_TYPES_KEY = "all";

const CURRENCY_ORDER: readonly BigBookCashflowCurrency[] = ["IDR", "MYR", "USDT", "TRX"];

export type FutureCreditTransactionTypeSource = {
  transaction_type_id?: string | null;
  transaction_type_name?: string | null;
  entry_type_id: string | null;
  currency: BigBookCashflowCurrency;
  outstanding: number;
  open_credit_count: number;
};

export type FutureCreditTransactionTypeSummary = {
  /** Transaction type id, or `unassigned` when the Type has no map row. */
  key: string;
  transaction_type_id: string | null;
  /** Null when the Type is unmapped. The summary labels that bucket Unassigned. */
  transaction_type_name: string | null;
  currency: BigBookCashflowCurrency;
  outstanding: number;
  open_credit_count: number;
  type_count: number;
};

function currencyRank(currency: string) {
  const index = CURRENCY_ORDER.indexOf(currency as BigBookCashflowCurrency);
  return index === -1 ? CURRENCY_ORDER.length : index;
}

function mappedTransactionTypeId(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Roll Future Credit slices up by Transaction Type + currency.
 * A slice is one Type + one chosen Transaction Type + actor + currency.
 * Currencies stay separate. Entries with no Transaction Type share Unassigned.
 */
export function summarizeFutureCreditsByTransactionType(
  rows: readonly FutureCreditTransactionTypeSource[]
): FutureCreditTransactionTypeSummary[] {
  const groups = new Map<
    string,
    Omit<FutureCreditTransactionTypeSummary, "type_count"> & { typeIds: Set<string> }
  >();

  for (const row of rows) {
    const transactionTypeId = mappedTransactionTypeId(row.transaction_type_id);
    const name = row.transaction_type_name?.trim() ? row.transaction_type_name.trim() : null;
    const key = transactionTypeId ?? UNASSIGNED_TRANSACTION_TYPE_KEY;
    const groupKey = `${key}:${row.currency}`;
    const existing = groups.get(groupKey);
    if (!existing) {
      groups.set(groupKey, {
        key,
        transaction_type_id: transactionTypeId,
        transaction_type_name: transactionTypeId ? name : null,
        currency: row.currency,
        outstanding: roundBigBookAmount(row.outstanding),
        open_credit_count: row.open_credit_count,
        typeIds: new Set([row.entry_type_id ?? "none"])
      });
      continue;
    }
    existing.outstanding = roundBigBookAmount(existing.outstanding + row.outstanding);
    existing.open_credit_count += row.open_credit_count;
    existing.typeIds.add(row.entry_type_id ?? "none");
    if (!existing.transaction_type_name && name && transactionTypeId) {
      existing.transaction_type_name = name;
    }
  }

  return [...groups.values()]
    .map((group) => ({
      key: group.key,
      transaction_type_id: group.transaction_type_id,
      transaction_type_name: group.transaction_type_name,
      currency: group.currency,
      outstanding: group.outstanding,
      open_credit_count: group.open_credit_count,
      type_count: group.typeIds.size
    }))
    .sort((left, right) => {
      const currencyDiff = currencyRank(left.currency) - currencyRank(right.currency);
      if (currencyDiff !== 0) return currencyDiff;
      const leftUnassigned = left.transaction_type_id ? 0 : 1;
      const rightUnassigned = right.transaction_type_id ? 0 : 1;
      if (leftUnassigned !== rightUnassigned) return leftUnassigned - rightUnassigned;
      const nameDiff = (left.transaction_type_name ?? "").localeCompare(right.transaction_type_name ?? "");
      if (nameDiff !== 0) return nameDiff;
      return right.outstanding - left.outstanding;
    });
}

export function filterFutureCreditRowsByTransactionType<
  T extends { transaction_type_id?: string | null }
>(rows: readonly T[], key: string): T[] {
  if (!key || key === ALL_TRANSACTION_TYPES_KEY) return [...rows];
  if (key === UNASSIGNED_TRANSACTION_TYPE_KEY) {
    return rows.filter((row) => !mappedTransactionTypeId(row.transaction_type_id));
  }
  return rows.filter((row) => row.transaction_type_id === key);
}

/**
 * Collapse Type + Transaction Type slices into the settlement bucket
 * Type + Actor + Currency. Mixed classes keep every name and do not pin one id,
 * so expanding the row shows every Future Credit in that Type.
 */
export function mergeFutureCreditRowsByType(
  rows: readonly BigBookVendorActorOutstandingRow[]
): BigBookVendorActorOutstandingRow[] {
  const groups = new Map<
    string,
    BigBookVendorActorOutstandingRow & { names: Set<string>; ids: Set<string> }
  >();

  for (const row of rows) {
    const key = `${row.entry_type_id ?? "none"}:${row.actor_id}:${row.currency}`;
    const existing = groups.get(key);
    const name = row.transaction_type_name?.trim() ?? "";
    const id = mappedTransactionTypeId(row.transaction_type_id);
    if (!existing) {
      groups.set(key, {
        ...row,
        row_key: `type:${key}`,
        transaction_type_id: id,
        transaction_type_name: name || null,
        transaction_type_unassigned_only: !id,
        names: new Set(name ? [name] : []),
        ids: new Set(id ? [id] : [])
      });
      continue;
    }
    existing.outstanding = roundBigBookAmount(existing.outstanding + row.outstanding);
    existing.open_credit_count += row.open_credit_count;
    existing.open_future_credit_count += row.open_future_credit_count;
    existing.unknown_balance_count += row.unknown_balance_count;
    if (name) existing.names.add(name);
    if (id) existing.ids.add(id);
  }

  return [...groups.values()]
    .map((group) => {
      const names = [...group.names].sort((left, right) => left.localeCompare(right));
      const singleId = group.ids.size === 1 ? [...group.ids][0] : null;
      return {
        row_key: group.row_key,
        vendor_id: group.vendor_id,
        vendor_name: group.vendor_name,
        vendor_type_id: group.vendor_type_id,
        vendor_type_name: group.vendor_type_name,
        entry_type_id: group.entry_type_id,
        type_name: group.type_name,
        transaction_type_id: singleId,
        transaction_type_name: names.length ? names.join(", ") : null,
        transaction_type_unassigned_only: group.ids.size === 0,
        actor_id: group.actor_id,
        actor_code: group.actor_code,
        actor_display_name: group.actor_display_name,
        currency: group.currency,
        outstanding: group.outstanding,
        open_credit_count: group.open_credit_count,
        open_future_credit_count: group.open_future_credit_count,
        unknown_balance_count: group.unknown_balance_count
      };
    })
    .sort((left, right) => {
      const currencyDiff = currencyRank(left.currency) - currencyRank(right.currency);
      if (currencyDiff !== 0) return currencyDiff;
      if (left.outstanding !== right.outstanding) return right.outstanding - left.outstanding;
      const nameDiff = left.type_name.localeCompare(right.type_name);
      if (nameDiff !== 0) return nameDiff;
      return left.actor_display_name.localeCompare(right.actor_display_name);
    });
}
