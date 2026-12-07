"use client";

import type { BigBookVendorActorOutstandingRow } from "@/lib/types";
import { formatAmount, getAmountColorClass } from "@/lib/display-format";
import {
  ALL_TRANSACTION_TYPES_KEY,
  UNASSIGNED_TRANSACTION_TYPE_KEY,
  summarizeFutureCreditsByTransactionType
} from "@/lib/big-book/future-credit-transaction-type";

type Props = {
  rows: BigBookVendorActorOutstandingRow[];
  selectedKey: string;
  onSelect: (key: string) => void;
};

function summaryLabel(name: string | null, transactionTypeId: string | null) {
  if (!transactionTypeId) return "Unassigned";
  return name?.trim() || "Transaction type";
}

export function BigBookFutureCreditTransactionTypeSummary({ rows, selectedKey, onSelect }: Props) {
  const summary = summarizeFutureCreditsByTransactionType(rows);
  if (!summary.length) return null;

  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold">By Transaction Type</h4>
      <p className="mt-1 text-sm text-muted">
        Totals for each class, across Types and actors. Currencies stay separate. Choose a class to
        narrow the Type rows below. Settle, invoice, and Actualize stay on those Type rows.
      </p>
      {selectedKey !== ALL_TRANSACTION_TYPES_KEY ? (
        <button
          type="button"
          className="btn-secondary btn-sm mt-3"
          onClick={() => onSelect(ALL_TRANSACTION_TYPES_KEY)}
        >
          Show every type
        </button>
      ) : null}
      <div className="mt-3 overflow-x-auto">
        <table className="data-table min-w-[640px]">
          <thead>
            <tr>
              <th className="px-3 py-2">Transaction Type</th>
              <th className="px-3 py-2">Currency</th>
              <th className="px-3 py-2">Outstanding</th>
              <th className="px-3 py-2">Open Future Credits</th>
              <th className="px-3 py-2">Types</th>
            </tr>
          </thead>
          <tbody>
            {summary.map((row) => {
              const label = summaryLabel(row.transaction_type_name, row.transaction_type_id);
              const selected = selectedKey === row.key;
              return (
                <tr
                  key={`${row.key}:${row.currency}`}
                  className={selected ? "bg-[rgb(var(--info)/0.12)]" : undefined}
                >
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      className="font-medium underline decoration-transparent hover:decoration-current"
                      aria-pressed={selected}
                      onClick={() => onSelect(selected ? ALL_TRANSACTION_TYPES_KEY : row.key)}
                    >
                      {label}
                    </button>
                  </td>
                  <td className="px-3 py-2">{row.currency}</td>
                  <td className={`px-3 py-2 font-medium ${getAmountColorClass(row.outstanding)}`}>
                    {formatAmount(row.outstanding, {
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 4
                    })}
                  </td>
                  <td className="px-3 py-2">{row.open_credit_count}</td>
                  <td className="px-3 py-2">{row.type_count}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {selectedKey === UNASSIGNED_TRANSACTION_TYPE_KEY ? (
        <p className="mt-2 text-xs text-muted">
          Unassigned is every Type that does not have a Transaction Type yet.
        </p>
      ) : null}
    </div>
  );
}
