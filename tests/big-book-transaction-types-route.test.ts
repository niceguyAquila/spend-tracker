import { beforeEach, describe, expect, it, vi } from "vitest";

const insertMock = vi.fn();
const selectListMock = vi.fn();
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
    from: vi.fn(() => ({
      select: selectListMock,
      insert: insertMock
    }))
  }))
}));

describe("big book transaction types route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    assertCsrfAndOriginMock.mockResolvedValue(true);
    requireAdminApiMock.mockResolvedValue({
      ok: true,
      user: { id: "admin-1" },
      activeBrandId: "brand-1"
    });
    insertMock.mockReturnValue({
      select: vi.fn(() => ({
        single: vi.fn().mockResolvedValue({ data: { id: "tx-1" }, error: null })
      }))
    });
    selectListMock.mockResolvedValue({
      data: [{ code: "RENT", name: "Rent", is_active: true, sort_order: 10 }],
      error: null
    });
  });

  it("creates a transaction type", async () => {
    const { POST } = await import("@/app/api/big-book/transaction-types/route");
    const request = new Request("https://app.localhost/api/big-book/transaction-types", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "SALARY",
        name: "Salary"
      })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.id).toBe("tx-1");
    expect(insertMock.mock.calls[0][0]).toMatchObject({
      code: "SALARY",
      name: "Salary",
      sort_order: 20
    });
  });

  it("returns a readable conflict when the name already exists", async () => {
    const { POST } = await import("@/app/api/big-book/transaction-types/route");
    const request = new Request("https://app.localhost/api/big-book/transaction-types", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "RENT2",
        name: "rent"
      })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(409);
    expect(data.error).toContain('already uses the name "rent"');
    expect(insertMock).not.toHaveBeenCalled();
  });
});
