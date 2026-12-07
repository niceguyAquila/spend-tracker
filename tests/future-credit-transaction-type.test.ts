import { describe, expect, it } from "vitest";
import {
  ALL_TRANSACTION_TYPES_KEY,
  UNASSIGNED_TRANSACTION_TYPE_KEY,
  filterFutureCreditRowsByTransactionType,
  mergeFutureCreditRowsByType,
  summarizeFutureCreditsByTransactionType
} from "@/lib/big-book/future-credit-transaction-type";
import type { BigBookVendorActorOutstandingRow } from "@/lib/types";

const RENT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

describe("summarizeFutureCreditsByTransactionType", () => {
  it("sums types that share a transaction type and keeps currencies apart", () => {
    const summary = summarizeFutureCreditsByTransactionType([
      {
        transaction_type_id: RENT,
        transaction_type_name: "Rent",
        entry_type_id: "type-a",
        currency: "IDR",
        outstanding: 100,
        open_credit_count: 1
      },
      {
        transaction_type_id: RENT,
        transaction_type_name: "Rent",
        entry_type_id: "type-b",
        currency: "IDR",
        outstanding: 40,
        open_credit_count: 2
      },
      {
        transaction_type_id: RENT,
        transaction_type_name: "Rent",
        entry_type_id: "type-a",
        currency: "USDT",
        outstanding: 5,
        open_credit_count: 1
      },
      {
        transaction_type_id: OTHER,
        transaction_type_name: "Salary",
        entry_type_id: "type-c",
        currency: "IDR",
        outstanding: 10,
        open_credit_count: 1
      }
    ]);

    expect(summary.map((row) => [row.transaction_type_name, row.currency, row.outstanding, row.type_count])).toEqual([
      ["Rent", "IDR", 140, 2],
      ["Salary", "IDR", 10, 1],
      ["Rent", "USDT", 5, 1]
    ]);
    expect(summary[0]?.open_credit_count).toBe(3);
  });

  it("keeps unmapped types in an Unassigned bucket instead of dropping them", () => {
    const summary = summarizeFutureCreditsByTransactionType([
      {
        transaction_type_id: null,
        transaction_type_name: null,
        entry_type_id: "type-d",
        currency: "MYR",
        outstanding: 7,
        open_credit_count: 1
      },
      {
        transaction_type_id: null,
        transaction_type_name: null,
        entry_type_id: "type-e",
        currency: "MYR",
        outstanding: 3,
        open_credit_count: 1
      }
    ]);

    expect(summary).toEqual([
      {
        key: UNASSIGNED_TRANSACTION_TYPE_KEY,
        transaction_type_id: null,
        transaction_type_name: null,
        currency: "MYR",
        outstanding: 10,
        open_credit_count: 2,
        type_count: 2
      }
    ]);
  });
});

describe("filterFutureCreditRowsByTransactionType", () => {
  const rows = [
    { transaction_type_id: RENT, entry_type_id: "type-a" },
    { transaction_type_id: null, entry_type_id: "type-b" },
    { transaction_type_id: OTHER, entry_type_id: "type-c" }
  ];

  it("returns every row for the all key", () => {
    expect(filterFutureCreditRowsByTransactionType(rows, ALL_TRANSACTION_TYPES_KEY)).toHaveLength(3);
  });

  it("keeps one transaction type, or only the unmapped rows", () => {
    expect(filterFutureCreditRowsByTransactionType(rows, RENT).map((row) => row.entry_type_id)).toEqual([
      "type-a"
    ]);
    expect(
      filterFutureCreditRowsByTransactionType(rows, UNASSIGNED_TRANSACTION_TYPE_KEY).map(
        (row) => row.entry_type_id
      )
    ).toEqual(["type-b"]);
  });
});

describe("mergeFutureCreditRowsByType", () => {
  function slice(
    overrides: Partial<BigBookVendorActorOutstandingRow> &
      Pick<BigBookVendorActorOutstandingRow, "transaction_type_id" | "transaction_type_name" | "outstanding">
  ): BigBookVendorActorOutstandingRow {
    return {
      row_key: "slice",
      vendor_id: null,
      vendor_name: "-",
      vendor_type_id: null,
      vendor_type_name: "-",
      entry_type_id: "office",
      type_name: "Office",
      actor_id: "actor-a",
      actor_code: "A",
      actor_display_name: "Actor A",
      currency: "IDR",
      open_credit_count: 1,
      open_future_credit_count: 1,
      unknown_balance_count: 0,
      ...overrides
    };
  }

  it("keeps one Type row when the same Office Future Credits use Rent and Food", () => {
    const [merged] = mergeFutureCreditRowsByType([
      slice({
        transaction_type_id: RENT,
        transaction_type_name: "Rent",
        outstanding: 100,
        open_credit_count: 1,
        open_future_credit_count: 1
      }),
      slice({
        transaction_type_id: OTHER,
        transaction_type_name: "Food",
        outstanding: 40,
        open_credit_count: 2,
        open_future_credit_count: 2,
        unknown_balance_count: 1
      })
    ]);

    expect(merged).toMatchObject({
      row_key: "type:office:actor-a:IDR",
      entry_type_id: "office",
      transaction_type_id: null,
      transaction_type_name: "Food, Rent",
      transaction_type_unassigned_only: false,
      outstanding: 140,
      open_credit_count: 3,
      open_future_credit_count: 3,
      unknown_balance_count: 1
    });
  });

  it("keeps the class id when every Future Credit in the Type shares it", () => {
    const [merged] = mergeFutureCreditRowsByType([
      slice({
        transaction_type_id: RENT,
        transaction_type_name: "Rent",
        outstanding: 10
      }),
      slice({
        transaction_type_id: RENT,
        transaction_type_name: "Rent",
        outstanding: 5
      })
    ]);

    expect(merged?.transaction_type_id).toBe(RENT);
    expect(merged?.transaction_type_name).toBe("Rent");
    expect(merged?.outstanding).toBe(15);
    expect(merged?.transaction_type_unassigned_only).toBe(false);
  });

  it("marks a Type row unassigned when none of its Future Credits chose a class", () => {
    const [merged] = mergeFutureCreditRowsByType([
      slice({
        transaction_type_id: null,
        transaction_type_name: null,
        outstanding: 5
      })
    ]);

    expect(merged?.transaction_type_id).toBeNull();
    expect(merged?.transaction_type_name).toBeNull();
    expect(merged?.transaction_type_unassigned_only).toBe(true);
  });
});
