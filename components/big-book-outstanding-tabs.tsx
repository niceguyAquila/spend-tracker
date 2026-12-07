"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  BigBookVendorActorOutstandingDebtRow,
  BigBookVendorActorOutstandingRow
} from "@/lib/types";
import { BigBookVendorActorOutstandingTable } from "@/components/big-book-vendor-actor-outstanding-table";
import { BigBookVendorActorOutstandingFutureTable } from "@/components/big-book-vendor-actor-outstanding-future-table";
import { BigBookFutureCreditTransactionTypeSummary } from "@/components/big-book-future-credit-transaction-type-summary";
import { BigBookVendorActorOutstandingDebtTable } from "@/components/big-book-vendor-actor-outstanding-debt-table";
import { SettingsCategoryTabBar } from "@/components/settings-category-tab-bar";
import type { SettingsCategoryTab } from "@/lib/ui/settings-tabs";
import type { OutstandingDetailFilters } from "@/components/big-book-vendor-actor-outstanding-table";
import {
  ALL_TRANSACTION_TYPES_KEY,
  filterFutureCreditRowsByTransactionType,
  mergeFutureCreditRowsByType,
  summarizeFutureCreditsByTransactionType
} from "@/lib/big-book/future-credit-transaction-type";

type OutstandingTabId = "credit" | "future-credit" | "debt";

const OUTSTANDING_TABS: readonly SettingsCategoryTab<OutstandingTabId>[] = [
  { id: "credit", label: "Credit" },
  { id: "future-credit", label: "Future Credit" },
  { id: "debt", label: "Debt" }
];

type Props = {
  vendorActorOutstanding: BigBookVendorActorOutstandingRow[];
  vendorActorOutstandingFuture: BigBookVendorActorOutstandingRow[];
  vendorActorOutstandingDebt: BigBookVendorActorOutstandingDebtRow[];
  detailFilters?: OutstandingDetailFilters;
  onChanged?: () => void;
  /** Optional heading above the tab bar. */
  title?: string;
  description?: string;
};

export function BigBookOutstandingTabs({
  vendorActorOutstanding,
  vendorActorOutstandingFuture,
  vendorActorOutstandingDebt,
  detailFilters,
  onChanged,
  title = "Outstanding by Vendor / Group and Actor",
  description = "Credit and Future Credit can be settled or invoiced. Both are grouped by Type + Actor + Currency; Future Credit stays out of cash totals until Actualize. Debt payments create Out ledger entries."
}: Props) {
  const [outstandingTab, setOutstandingTab] = useState<OutstandingTabId>("credit");
  const [transactionTypeKey, setTransactionTypeKey] = useState(ALL_TRANSACTION_TYPES_KEY);
  const futureSummary = useMemo(
    () => summarizeFutureCreditsByTransactionType(vendorActorOutstandingFuture),
    [vendorActorOutstandingFuture]
  );
  const filteredFutureRows = useMemo(() => {
    if (transactionTypeKey === ALL_TRANSACTION_TYPES_KEY) {
      return mergeFutureCreditRowsByType(vendorActorOutstandingFuture);
    }
    return filterFutureCreditRowsByTransactionType(vendorActorOutstandingFuture, transactionTypeKey);
  }, [vendorActorOutstandingFuture, transactionTypeKey]);

  useEffect(() => {
    if (transactionTypeKey === ALL_TRANSACTION_TYPES_KEY) return;
    const stillVisible = futureSummary.some((row) => row.key === transactionTypeKey);
    if (!stillVisible) setTransactionTypeKey(ALL_TRANSACTION_TYPES_KEY);
  }, [futureSummary, transactionTypeKey]);

  return (
    <section className="card min-w-0 overflow-hidden">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted">{description}</p>
      <div className="mt-4">
        <SettingsCategoryTabBar
          tabs={OUTSTANDING_TABS}
          activeTab={outstandingTab}
          onChange={setOutstandingTab}
          ariaLabel="Outstanding categories"
        />
      </div>

      {outstandingTab === "credit" ? (
        <div className="mt-4">
          <h3 className="text-base font-semibold">Outstanding Credit by Type and Actor</h3>
          <p className="mt-1 text-sm text-muted">
            Open actualized credits (not yet marked settled) grouped by Type + Actor + Currency. The
            Vendor (Owes) column shows the ledger type. Expand a row for a flat list of open credits
            (vendor name shown as line metadata). Settle one row or multi-select for bulk settlement.
            One settlement per credit lets you choose which lines to settle and leave the rest open.
          </p>
          <BigBookVendorActorOutstandingTable
            rows={vendorActorOutstanding}
            detailFilters={detailFilters}
            onSettled={onChanged}
          />
        </div>
      ) : null}

      {outstandingTab === "future-credit" ? (
        <div className="mt-4">
          <h3 className="text-base font-semibold">Outstanding Future Credit</h3>
          <p className="mt-1 text-sm text-muted">
            Obligations expected later, grouped by Type + Actor + Currency — excluded from cash
            totals until Actualize. Each Future Credit picks a Transaction Type allowed for its
            Type, so Office can be Rent on one row and Food on another. The summary totals those
            classes. A Future Credit with no Transaction Type shows a blank cell and rolls into
            Unassigned.
            Settlements (inflow) are allowed without actualizing first. One settlement per credit
            lets you choose which Future Credit lines to settle and leave the rest open.
          </p>
          <BigBookFutureCreditTransactionTypeSummary
            rows={vendorActorOutstandingFuture}
            selectedKey={transactionTypeKey}
            onSelect={setTransactionTypeKey}
          />
          <h4 className="mt-6 text-sm font-semibold">By Type and Actor</h4>
          <BigBookVendorActorOutstandingFutureTable
            rows={filteredFutureRows}
            detailFilters={detailFilters}
            onActualized={onChanged}
            emptyMessage={
              transactionTypeKey === ALL_TRANSACTION_TYPES_KEY
                ? undefined
                : "No open Future Credits for this transaction type."
            }
          />
        </div>
      ) : null}

      {outstandingTab === "debt" ? (
        <div className="mt-4">
          <h3 className="text-base font-semibold">
            Outstanding Debt by Grouped Transaction and Actor
          </h3>
          <p className="mt-1 text-sm text-muted">
            Open debts (we owe the counterparty, not yet settled) by grouped transaction and actor,
            per currency. Ungrouped debts appear as their own row. Amounts are shown in red. Record
            payment creates an Out ledger entry that hits totals and can close the debt.
          </p>
          <BigBookVendorActorOutstandingDebtTable
            rows={vendorActorOutstandingDebt}
            detailFilters={detailFilters}
            onSettled={onChanged}
          />
        </div>
      ) : null}
    </section>
  );
}
