"use client";

import {
  BigBookVendorActorOutstandingTable,
  type OutstandingDetailFilters
} from "@/components/big-book-vendor-actor-outstanding-table";
import type { BigBookVendorActorOutstandingRow } from "@/lib/types";

type Props = {
  rows: BigBookVendorActorOutstandingRow[];
  detailFilters?: OutstandingDetailFilters;
  onActualized?: () => void;
  emptyMessage?: string;
};

/** Future Credit outstanding: settle and invoice. Actualize stays hidden for now. */
export function BigBookVendorActorOutstandingFutureTable({
  rows,
  detailFilters,
  onActualized,
  emptyMessage
}: Props) {
  return (
    <BigBookVendorActorOutstandingTable
      rows={rows}
      detailFilters={detailFilters}
      creditKind="future"
      onSettled={onActualized}
      emptyMessage={emptyMessage}
    />
  );
}
