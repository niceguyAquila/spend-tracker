import { describe, expect, it } from "vitest";
import {
  classifyOpenObligationForEdit,
  isSettledObligation,
  settledObligationEditMessage,
  SETTLED_OBLIGATION_EDIT_MESSAGE
} from "@/lib/big-book/obligation-edit";

const openCredit = {
  is_credit: true,
  is_future_credit: false,
  is_debt: false,
  credit_settled_at: null,
  debt_settled_at: null
};

describe("open obligation edit", () => {
  it("allows an open credit, future credit, or debt", () => {
    expect(classifyOpenObligationForEdit(openCredit, "credit")).toBeNull();
    expect(
      classifyOpenObligationForEdit({ ...openCredit, is_future_credit: true }, "future_credit")
    ).toBeNull();
    expect(
      classifyOpenObligationForEdit(
        { ...openCredit, is_credit: false, is_debt: true },
        "debt"
      )
    ).toBeNull();
  });

  it("refuses a settled credit, future credit, or debt", () => {
    const settledCredit = { ...openCredit, credit_settled_at: "2026-05-01T00:00:00.000Z" };
    const settledFuture = {
      ...openCredit,
      is_future_credit: true,
      credit_status: "settled" as const
    };
    const settledDebt = {
      is_credit: false,
      is_future_credit: false,
      is_debt: true,
      debt_settled_at: "2026-05-01T00:00:00.000Z"
    };

    expect(classifyOpenObligationForEdit(settledCredit, "credit")?.code).toBe("settled");
    expect(classifyOpenObligationForEdit(settledFuture, "future_credit")?.error).toBe(
      SETTLED_OBLIGATION_EDIT_MESSAGE
    );
    expect(classifyOpenObligationForEdit(settledDebt, "debt")?.status).toBe(409);
    expect(settledObligationEditMessage(settledDebt)).toBe(SETTLED_OBLIGATION_EDIT_MESSAGE);
    expect(isSettledObligation(settledFuture)).toBe(true);
    expect(isSettledObligation(openCredit)).toBe(false);
  });

  it("refuses a row that no longer matches the outstanding list", () => {
    expect(classifyOpenObligationForEdit(openCredit, "future_credit")?.code).toBe("kind_mismatch");
    expect(classifyOpenObligationForEdit(openCredit, "debt")?.code).toBe("kind_mismatch");
    expect(
      classifyOpenObligationForEdit(
        { is_credit: false, is_debt: false, credit_settled_at: null, debt_settled_at: null },
        "credit"
      )?.code
    ).toBe("not_obligation");
    expect(classifyOpenObligationForEdit(null, "debt")?.status).toBe(404);
  });
});
