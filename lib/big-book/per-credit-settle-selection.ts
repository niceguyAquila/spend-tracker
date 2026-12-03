export type SettleRecordMode = "single" | "per_credit";

/**
 * Lines that "one settlement per credit" starts with checked.
 * A partial table selection is kept. No selection, or every line already
 * selected, starts with every line checked so the user can leave the rest open.
 */
export function initialPerCreditIncludedIds(
  creditIds: readonly string[],
  alreadySelectedIds: ReadonlySet<string>
): Set<string> {
  const preselected = creditIds.filter((id) => alreadySelectedIds.has(id));
  if (preselected.length === 0 || preselected.length === creditIds.length) {
    return new Set(creditIds);
  }
  return new Set(preselected);
}

/**
 * "One settlement for all" keeps the whole set.
 * "One settlement per credit" keeps only the lines the user left checked.
 */
export function creditsIncludedInSettle<T extends { id: string }>(
  credits: readonly T[],
  mode: SettleRecordMode,
  includedIds: ReadonlySet<string>
): T[] {
  if (mode === "single") return [...credits];
  return credits.filter((credit) => includedIds.has(credit.id));
}
