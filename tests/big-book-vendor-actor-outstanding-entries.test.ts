import { beforeEach, describe, expect, it, vi } from "vitest";

type FilterCall = [string, unknown];

const callsRef: {
  eq: FilterCall[];
  is: FilterCall[];
  gte: FilterCall[];
  lte: FilterCall[];
} = {
  eq: [],
  is: [],
  gte: [],
  lte: []
};

type Payload = {
  data: Array<{
    id: string;
    entry_date: string;
    entry_direction: "spending" | "profit";
    explanation: string;
    amount: number;
    currency_code: "MYR";
    remark: string | null;
    entry_type_id: string | null;
    vendor_id: string | null;
    is_future_credit?: boolean;
    updated_at: string;
    business_ledger_types: { name: string };
    business_ledger_vendors: { name: string } | null;
  }>;
  error: null;
  count: number;
};

const payloadRef: { value: Payload } = {
  value: {
    data: [],
    error: null,
    count: 0
  }
};

function outstandingBuilder() {
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      callsRef.eq.push([column, value]);
      return builder;
    },
    is: (column: string, value: unknown) => {
      callsRef.is.push([column, value]);
      return builder;
    },
    gte: (column: string, value: unknown) => {
      callsRef.gte.push([column, value]);
      return builder;
    },
    lte: (column: string, value: unknown) => {
      callsRef.lte.push([column, value]);
      return builder;
    },
    order: () => builder,
    range: () => builder,
    then: (resolve: (value: Payload) => unknown) => resolve(payloadRef.value)
  };
  return builder;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: (table: string) => {
      if (table !== "business_ledger_entries") throw new Error(`Unexpected table: ${table}`);
      return outstandingBuilder();
    }
  }))
}));

const ACTOR_ID = "22222222-2222-4222-8222-222222222222";
const TYPE_ID = "55555555-5555-4555-8555-555555555555";

describe("getBigBookVendorActorOutstandingEntries", () => {
  beforeEach(() => {
    callsRef.eq = [];
    callsRef.is = [];
    callsRef.gte = [];
    callsRef.lte = [];
    payloadRef.value = {
      data: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          entry_date: "2026-09-01",
          entry_direction: "spending",
          explanation: "Open credit",
          amount: 8100,
          currency_code: "MYR",
          remark: null,
          entry_type_id: "33333333-3333-4333-8333-333333333333",
          vendor_id: null,
          is_future_credit: false,
          updated_at: "2026-09-01T10:00:00.000Z",
          business_ledger_types: { name: "Float" },
          business_ledger_vendors: null
        }
      ],
      error: null,
      count: 1
    };
    vi.clearAllMocks();
  });

  it("looks up unassigned types with entry_type_id IS NULL", async () => {
    const { getBigBookVendorActorOutstandingEntries } = await import("@/lib/db/queries");
    const result = await getBigBookVendorActorOutstandingEntries({
      typeId: null,
      actorId: ACTOR_ID,
      currency: "MYR"
    });

    expect(callsRef.is).toContainEqual(["entry_type_id", null]);
    expect(callsRef.eq).toContainEqual(["responsible_actor_id", ACTOR_ID]);
    expect(callsRef.eq).toContainEqual(["currency_code", "MYR"]);
    expect(callsRef.eq).toContainEqual(["is_credit", true]);
    expect(callsRef.eq).toContainEqual(["is_future_credit", false]);
    expect(callsRef.is).toContainEqual(["credit_settled_at", null]);
    expect(callsRef.is).not.toContainEqual(["vendor_type_id", null]);
    expect(result.rows).toEqual([
      {
        id: "11111111-1111-4111-8111-111111111111",
        entry_date: "2026-09-01",
        entry_direction: "spending",
        entry_type_id: "33333333-3333-4333-8333-333333333333",
        type_name: "Float",
        transaction_type_id: null,
        transaction_type_name: null,
        vendor_name: "(No vendor)",
        explanation: "Open credit",
        amount: 8100,
        currency_code: "MYR",
        remark: null,
        is_future_credit: false,
        updated_at: "2026-09-01T10:00:00.000Z"
      }
    ]);
    expect(result.totalCount).toBe(1);
  });

  it("eq-filters a concrete type and optional dates for Credit", async () => {
    const { getBigBookVendorActorOutstandingEntries } = await import("@/lib/db/queries");
    await getBigBookVendorActorOutstandingEntries({
      typeId: TYPE_ID,
      actorId: ACTOR_ID,
      currency: "MYR",
      dateFrom: "2026-01-01",
      dateTo: "2026-01-31"
    });

    expect(callsRef.eq).toContainEqual(["entry_type_id", TYPE_ID]);
    expect(callsRef.is).not.toContainEqual(["entry_type_id", null]);
    expect(callsRef.eq).not.toContainEqual(["vendor_type_id", TYPE_ID]);
    expect(callsRef.gte).toContainEqual(["entry_date", "2026-01-01"]);
    expect(callsRef.lte).toContainEqual(["entry_date", "2026-01-31"]);
  });

  it("filters Future Credit by type when futureOnly is true", async () => {
    const { getBigBookVendorActorOutstandingEntries } = await import("@/lib/db/queries");
    await getBigBookVendorActorOutstandingEntries({
      typeId: TYPE_ID,
      actorId: ACTOR_ID,
      currency: "MYR",
      futureOnly: true
    });

    expect(callsRef.eq).toContainEqual(["is_future_credit", true]);
    expect(callsRef.eq).toContainEqual(["entry_type_id", TYPE_ID]);
    expect(callsRef.is).not.toContainEqual(["vendor_type_id", null]);
    expect(callsRef.eq).not.toContainEqual(["transaction_type_id", TYPE_ID]);
  });

  it("limits Future Credit lines to one Transaction Type, or to none", async () => {
    const { getBigBookVendorActorOutstandingEntries } = await import("@/lib/db/queries");
    await getBigBookVendorActorOutstandingEntries({
      typeId: TYPE_ID,
      actorId: ACTOR_ID,
      currency: "MYR",
      futureOnly: true,
      transactionTypeId: TYPE_ID
    });
    expect(callsRef.eq).toContainEqual(["transaction_type_id", TYPE_ID]);

    await getBigBookVendorActorOutstandingEntries({
      typeId: TYPE_ID,
      actorId: ACTOR_ID,
      currency: "MYR",
      futureOnly: true,
      transactionTypeId: "none"
    });
    expect(callsRef.is).toContainEqual(["transaction_type_id", null]);
  });
});
