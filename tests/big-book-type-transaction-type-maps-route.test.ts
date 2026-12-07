import { beforeEach, describe, expect, it, vi } from "vitest";

const insertMock = vi.fn();
const insertSelectSingleMock = vi.fn();
const requireAdminApiMock = vi.fn();
const assertCsrfAndOriginMock = vi.fn();

vi.mock("@/lib/security/origin", () => ({
  assertCsrfAndOrigin: assertCsrfAndOriginMock,
  hasTrustedOrigin: vi.fn(() => true)
}));

vi.mock("@/lib/auth-api", () => ({
  requireAdminApi: requireAdminApiMock
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: vi.fn(() => ({}))
  }))
}));

const TYPE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TRANSACTION_TYPE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("big book type-transaction-type-maps route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    assertCsrfAndOriginMock.mockResolvedValue(true);
    requireAdminApiMock.mockResolvedValue({
      ok: true,
      activeBrandId: "brand-1",
      user: { id: "auth-user-1" }
    });
    insertMock.mockReturnValue({
      select: vi.fn(() => ({
        single: insertSelectSingleMock
      }))
    });
    insertSelectSingleMock.mockResolvedValue({
      data: { id: "map-1" },
      error: null
    });
  });

  it("creates a type → transaction type mapping", async () => {
    const typeExists = vi.fn().mockResolvedValue({ data: { id: TYPE_ID }, error: null });
    const transactionTypeExists = vi
      .fn()
      .mockResolvedValue({ data: { id: TRANSACTION_TYPE_ID }, error: null });
    const noConflict = vi.fn().mockResolvedValue({ data: null, error: null });
    const { createClient } = await import("@/lib/supabase/server");
    vi.mocked(createClient).mockResolvedValue({
      from: vi.fn((table: string) => {
        if (table === "business_ledger_types") {
          return { select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: typeExists })) })) };
        }
        if (table === "business_ledger_transaction_types") {
          return {
            select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: transactionTypeExists })) }))
          };
        }
        if (table === "business_ledger_type_transaction_type_maps") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: noConflict })) }))
            })),
            insert: insertMock
          };
        }
        return {};
      })
    } as never);

    const { POST } = await import("@/app/api/big-book/type-transaction-type-maps/route");
    const response = await POST(
      new Request("https://app.localhost/api/big-book/type-transaction-type-maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_type_id: TYPE_ID,
          transaction_type_id: TRANSACTION_TYPE_ID
        })
      })
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.id).toBe("map-1");
    expect(insertMock.mock.calls[0][0]).toEqual({
      entry_type_id: TYPE_ID,
      transaction_type_id: TRANSACTION_TYPE_ID
    });
  });

  it("rejects the same Type and Transaction Type pair twice", async () => {
    const typeExists = vi.fn().mockResolvedValue({ data: { id: TYPE_ID }, error: null });
    const transactionTypeExists = vi
      .fn()
      .mockResolvedValue({ data: { id: TRANSACTION_TYPE_ID }, error: null });
    const conflict = vi.fn().mockResolvedValue({ data: { id: "existing" }, error: null });
    const { createClient } = await import("@/lib/supabase/server");
    vi.mocked(createClient).mockResolvedValue({
      from: vi.fn((table: string) => {
        if (table === "business_ledger_types") {
          return { select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: typeExists })) })) };
        }
        if (table === "business_ledger_transaction_types") {
          return {
            select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: transactionTypeExists })) }))
          };
        }
        if (table === "business_ledger_type_transaction_type_maps") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: conflict })) }))
            })),
            insert: insertMock
          };
        }
        return {};
      })
    } as never);

    const { POST } = await import("@/app/api/big-book/type-transaction-type-maps/route");
    const response = await POST(
      new Request("https://app.localhost/api/big-book/type-transaction-type-maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_type_id: TYPE_ID,
          transaction_type_id: TRANSACTION_TYPE_ID
        })
      })
    );
    const data = await response.json();

    expect(response.status).toBe(409);
    expect(data.error).toContain("already mapped to that Transaction Type");
    expect(insertMock).not.toHaveBeenCalled();
  });
});
