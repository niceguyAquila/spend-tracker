import { roundBigBookAmount } from "@/lib/big-book/totals";
import type { BigBookCashflowCurrency } from "@/lib/types";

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
 * Roll Future Credit type rows up by Transaction Type + currency.
 * Currencies stay separate. Unmapped Types share one Unassigned bucket per currency
 * so their outstanding is still visible.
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
