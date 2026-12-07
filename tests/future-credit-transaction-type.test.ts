import { describe, expect, it } from "vitest";
import {
  ALL_TRANSACTION_TYPES_KEY,
  UNASSIGNED_TRANSACTION_TYPE_KEY,
  filterFutureCreditRowsByTransactionType,
  summarizeFutureCreditsByTransactionType
} from "@/lib/big-book/future-credit-transaction-type";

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
