export type OpenObligationKind = "credit" | "future_credit" | "debt";

export type OpenObligationRecord = {
  id: string;
  entry_date: string;
  entry_direction: "spending" | "profit";
  entry_type_id: string | null;
  vendor_type_id: string | null;
  vendor_id: string | null;
  pocket_id: string | null;
  action_by_id: string | null;
  explanation: string;
  amount: number;
  currency_code: "IDR" | "MYR" | "USDT" | "TRX";
  remark: string | null;
  responsible_actor_id: string;
  is_credit: boolean;
  is_future_credit: boolean;
  is_debt: boolean;
  credit_settled_at: string | null;
  debt_settled_at: string | null;
  updated_at: string;
};

export type OpenObligationEditBlock = {
  code: "not_found" | "not_obligation" | "kind_mismatch" | "settled";
  status: 400 | 404 | 409;
  error: string;
};

const KIND_LABEL: Record<OpenObligationKind, string> = {
  credit: "credit",
  future_credit: "future credit",
  debt: "debt"
};

export const SETTLED_OBLIGATION_EDIT_MESSAGE =
  "This credit, future credit, or debt is already settled. Reopen it before editing.";

type ObligationFlags = {
  is_credit?: boolean | null;
  is_future_credit?: boolean | null;
  is_debt?: boolean | null;
  credit_settled_at?: string | null;
  debt_settled_at?: string | null;
  credit_status?: "open" | "settled" | null;
  debt_status?: "open" | "settled" | null;
};

function isCreditSettled(row: ObligationFlags) {
  return Boolean(row.is_credit) && (row.credit_status === "settled" || Boolean(row.credit_settled_at));
}

function isDebtSettled(row: ObligationFlags) {
  return Boolean(row.is_debt) && (row.debt_status === "settled" || Boolean(row.debt_settled_at));
}

/** Ledger rows that must be reopened before Edit record is offered. */
export function isSettledObligation(row: ObligationFlags) {
  return isCreditSettled(row) || isDebtSettled(row);
}

/** PATCH guard: settled obligations are read-only until reopened. */
export function settledObligationEditMessage(row: ObligationFlags | null): string | null {
  if (!row || !isSettledObligation(row)) return null;
  return SETTLED_OBLIGATION_EDIT_MESSAGE;
}

function matchesKind(row: ObligationFlags, kind: OpenObligationKind) {
  if (kind === "debt") return Boolean(row.is_debt) && !row.is_credit;
  if (!row.is_credit || row.is_debt) return false;
  return kind === "future_credit" ? Boolean(row.is_future_credit) : !row.is_future_credit;
}

/**
 * Whether an outstanding-list Edit may load this row.
 * Settled rows and rows that changed kind (for example Actualize) are refused.
 */
export function classifyOpenObligationForEdit(
  row: ObligationFlags | null,
  kind: OpenObligationKind
): OpenObligationEditBlock | null {
  if (!row) {
    return { code: "not_found", status: 404, error: "Entry not found." };
  }
  if (!row.is_credit && !row.is_debt) {
    return {
      code: "not_obligation",
      status: 400,
      error: "Only open credit, future credit, or debt records can be edited here."
    };
  }
  if (isSettledObligation(row)) {
    return { code: "settled", status: 409, error: SETTLED_OBLIGATION_EDIT_MESSAGE };
  }
  if (!matchesKind(row, kind)) {
    const label = KIND_LABEL[kind];
    return {
      code: "kind_mismatch",
      status: 409,
      error: `This record is no longer an open ${label}. Refresh and try again.`
    };
  }
  return null;
}
