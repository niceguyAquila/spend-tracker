import { describe, expect, it } from "vitest";
import {
  creditsIncludedInSettle,
  initialPerCreditIncludedIds
} from "@/lib/big-book/per-credit-settle-selection";

const credits = [
  { id: "a", amount: 10 },
  { id: "b", amount: 20 },
  { id: "c", amount: 30 }
];

describe("initialPerCreditIncludedIds", () => {
  it("checks every line when nothing was selected in the table", () => {
    expect(initialPerCreditIncludedIds(["a", "b", "c"], new Set())).toEqual(
      new Set(["a", "b", "c"])
    );
  });

  it("checks every line when the table already selected all of them", () => {
    expect(
      initialPerCreditIncludedIds(["a", "b", "c"], new Set(["a", "b", "c", "other"]))
    ).toEqual(new Set(["a", "b", "c"]));
  });

  it("keeps a partial table selection so the other lines start unchecked", () => {
    expect(initialPerCreditIncludedIds(["a", "b", "c"], new Set(["b"]))).toEqual(new Set(["b"]));
  });
});

describe("creditsIncludedInSettle", () => {
  it("keeps every line for one settlement for all", () => {
    expect(creditsIncludedInSettle(credits, "single", new Set(["b"]))).toEqual(credits);
  });

  it("keeps only checked lines for one settlement per credit, in list order", () => {
    expect(creditsIncludedInSettle(credits, "per_credit", new Set(["c", "a"]))).toEqual([
      credits[0],
      credits[2]
    ]);
  });

  it("drops every line when none are checked for one settlement per credit", () => {
    expect(creditsIncludedInSettle(credits, "per_credit", new Set())).toEqual([]);
  });

  it("ignores checked ids that are not in this settlement set", () => {
    expect(creditsIncludedInSettle(credits, "per_credit", new Set(["b", "missing"]))).toEqual([
      credits[1]
    ]);
  });
});
