import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminApiMock = vi.fn();
const getBigBookOpenObligationForEditMock = vi.fn();

vi.mock("@/lib/auth-api", () => ({
  requireAdminApi: requireAdminApiMock
}));

vi.mock("@/lib/db/queries", () => ({
  getBigBookOpenObligationForEdit: getBigBookOpenObligationForEditMock
}));

const ENTRY_ID = "55555555-5555-4555-8555-555555555555";

const openDebt = {
  id: ENTRY_ID,
  entry_date: "2026-04-23",
  entry_direction: "spending" as const,
  entry_type_id: "11111111-1111-4111-8111-111111111111",
  vendor_type_id: null,
  vendor_id: null,
  pocket_id: null,
  action_by_id: null,
  explanation: "Vendor advance",
  amount: 250,
  currency_code: "USDT" as const,
  remark: null,
  responsible_actor_id: "22222222-2222-4222-8222-222222222222",
  is_credit: false,
  is_future_credit: false,
  is_debt: true,
  credit_settled_at: null,
  debt_settled_at: null,
  updated_at: "2026-04-23T10:00:00.000Z"
};

describe("open obligation edit route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminApiMock.mockResolvedValue({
      ok: true,
      user: { id: "auth-user-1" }
    });
    getBigBookOpenObligationForEditMock.mockResolvedValue(openDebt);
  });

  it("returns the open debt for the edit form", async () => {
    const { GET } = await import("@/app/api/big-book/entries/open-obligation/route");
    const response = await GET(
      new Request(
        `https://app.localhost/api/big-book/entries/open-obligation?id=${ENTRY_ID}&kind=debt`
      )
    );
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data.entry.explanation).toBe("Vendor advance");
    expect(getBigBookOpenObligationForEditMock).toHaveBeenCalledWith(ENTRY_ID);
  });

  it("refuses a settled credit", async () => {
    getBigBookOpenObligationForEditMock.mockResolvedValueOnce({
      ...openDebt,
      is_credit: true,
      is_debt: false,
      credit_settled_at: "2026-05-01T00:00:00.000Z"
    });
    const { GET } = await import("@/app/api/big-book/entries/open-obligation/route");
    const response = await GET(
      new Request(
        `https://app.localhost/api/big-book/entries/open-obligation?id=${ENTRY_ID}&kind=credit`
      )
    );
    const data = await response.json();
    expect(response.status).toBe(409);
    expect(data.code).toBe("settled");
  });

  it("returns 400 when kind is missing", async () => {
    const { GET } = await import("@/app/api/big-book/entries/open-obligation/route");
    const response = await GET(
      new Request(`https://app.localhost/api/big-book/entries/open-obligation?id=${ENTRY_ID}`)
    );
    expect(response.status).toBe(400);
    expect(getBigBookOpenObligationForEditMock).not.toHaveBeenCalled();
  });
});
