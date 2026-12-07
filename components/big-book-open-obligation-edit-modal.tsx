"use client";

import { useEffect, useState } from "react";
import {
  BigBookEntryFields,
  formatAmountInput,
  parseAmountInput,
  type EntryFormState
} from "@/components/big-book-entry-fields";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { handleUnauthorizedResponse, secureFetch } from "@/lib/client/auth-fetch";
import type { OpenObligationKind, OpenObligationRecord } from "@/lib/big-book/obligation-edit";
import { describeMissingFields, missingEntryFields } from "@/lib/big-book/entry-form-validation";
import { formatDateTimeDisplay } from "@/lib/display-format";
import type {
  BigBookActionBy,
  BigBookActor,
  BigBookActorPocket,
  BigBookLedgerType,
  BigBookTypeVendorTypeMap,
  BigBookVendor,
  BigBookVendorType
} from "@/lib/types";

const KIND_TITLE: Record<OpenObligationKind, string> = {
  credit: "Edit credit",
  future_credit: "Edit future credit",
  debt: "Edit debt"
};

const KIND_NOUN: Record<OpenObligationKind, string> = {
  credit: "credit",
  future_credit: "future credit",
  debt: "debt"
};

type LedgerFormCatalog = {
  types: BigBookLedgerType[];
  vendorTypes: BigBookVendorType[];
  vendors: BigBookVendor[];
  actionBy: BigBookActionBy[];
  pockets: BigBookActorPocket[];
  actors: BigBookActor[];
  typeVendorTypeMaps: BigBookTypeVendorTypeMap[];
};

let catalogPromise: Promise<LedgerFormCatalog> | null = null;

function readApiError(error: unknown, fallback: string) {
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

async function readJsonRows<T>(url: string): Promise<T[]> {
  const response = await fetch(url);
  if (handleUnauthorizedResponse(response)) {
    throw new Error("Session expired.");
  }
  const data = await response.json();
  if (!response.ok) {
    throw new Error(readApiError(data?.error, "Failed to load form options."));
  }
  return Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.actors) ? data.actors : [];
}

function loadLedgerFormCatalog() {
  if (!catalogPromise) {
    catalogPromise = Promise.all([
      readJsonRows<BigBookLedgerType>("/api/big-book/types"),
      readJsonRows<BigBookVendorType>("/api/big-book/vendor-types"),
      readJsonRows<BigBookVendor>("/api/big-book/vendors"),
      readJsonRows<BigBookActionBy>("/api/big-book/action-by"),
      readJsonRows<BigBookActorPocket>("/api/big-book/pockets"),
      readJsonRows<BigBookActor>("/api/big-book/actors"),
      readJsonRows<BigBookTypeVendorTypeMap>("/api/big-book/type-vendor-type-maps")
    ])
      .then(([types, vendorTypes, vendors, actionBy, pockets, actors, typeVendorTypeMaps]) => ({
        types,
        vendorTypes,
        vendors,
        actionBy,
        pockets,
        actors,
        typeVendorTypeMaps
      }))
      .catch((error) => {
        catalogPromise = null;
        throw error;
      });
  }
  return catalogPromise;
}

function formFromRecord(entry: OpenObligationRecord): EntryFormState {
  return {
    entry_date: entry.entry_date.slice(0, 10),
    entry_direction: entry.entry_direction,
    entry_type_id: entry.entry_type_id ?? "",
    vendor_type_id: entry.vendor_type_id ?? "",
    vendor_id: entry.vendor_id ?? "",
    pocket_id: entry.pocket_id ?? "",
    action_by_id: entry.action_by_id ?? "",
    explanation: entry.explanation,
    amount: formatAmountInput(String(entry.amount)),
    currency_code: entry.currency_code,
    gas_fee_amount: "",
    kurs_rate: "",
    kurs_amount: "",
    remark: entry.remark ?? "",
    responsible_actor_id: entry.responsible_actor_id,
    is_credit: entry.is_credit,
    is_future_credit: entry.is_future_credit,
    is_debt: entry.is_debt,
    settles: "",
    settlement_conversion_rate: "",
    settlement_note: "",
    close_credit: false,
    credit_settlement_note: "",
    close_debt: false,
    debt_settlement_note: ""
  };
}

type Props = {
  open: boolean;
  entryId: string | null;
  kind: OpenObligationKind;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
};

export function BigBookOpenObligationEditModal({
  open,
  entryId,
  kind,
  onOpenChange,
  onSaved
}: Props) {
  const [catalog, setCatalog] = useState<LedgerFormCatalog | null>(null);
  const [form, setForm] = useState<EntryFormState | null>(null);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<string | null>(null);
  const [updatedAtLabel, setUpdatedAtLabel] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !entryId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setForm(null);
    setCatalog(null);
    setExpectedUpdatedAt(null);
    setConfirming(false);

    void (async () => {
      try {
        const [nextCatalog, response] = await Promise.all([
          loadLedgerFormCatalog(),
          fetch(`/api/big-book/entries/open-obligation?id=${encodeURIComponent(entryId)}&kind=${kind}`)
        ]);
        if (cancelled) return;
        if (handleUnauthorizedResponse(response)) return;
        const data = await response.json();
        if (!response.ok) {
          setError(readApiError(data?.error, "Failed to load this record."));
          setLoading(false);
          return;
        }
        const entry = data.entry as OpenObligationRecord;
        setCatalog(nextCatalog);
        setForm(formFromRecord(entry));
        setExpectedUpdatedAt(entry.updated_at);
        setUpdatedAtLabel(formatDateTimeDisplay(entry.updated_at));
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Failed to load this record.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, entryId, kind]);

  const missingHint = form ? describeMissingFields(missingEntryFields(form)) : null;
  const noun = KIND_NOUN[kind];

  async function save() {
    if (!entryId || !form || !expectedUpdatedAt) return;
    const amountValue = Number(parseAmountInput(form.amount));
    if (!form.entry_type_id) {
      setError("Type is required.");
      setConfirming(false);
      return;
    }
    if (!form.responsible_actor_id) {
      setError("Responsible actor is required.");
      setConfirming(false);
      return;
    }
    if (!Number.isFinite(amountValue) || amountValue <= 0) {
      setError("Amount must be greater than 0.");
      setConfirming(false);
      return;
    }

    const isDebt = kind === "debt";
    const isFuture = kind === "future_credit";
    setSubmitting(true);
    setError(null);
    try {
      const response = await secureFetch("/api/big-book/entries", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: entryId,
          expected_updated_at: expectedUpdatedAt,
          entry_date: form.entry_date,
          entry_direction: isDebt ? "spending" : isFuture ? "profit" : form.entry_direction,
          entry_type_id: form.entry_type_id,
          vendor_type_id: form.vendor_type_id || null,
          vendor_id: form.vendor_id || null,
          pocket_id: form.pocket_id || null,
          action_by_id: form.action_by_id || null,
          explanation: form.explanation.trim(),
          amount: amountValue,
          currency_code: form.currency_code,
          remark: form.remark,
          responsible_actor_id: form.responsible_actor_id,
          is_credit: !isDebt,
          is_future_credit: isFuture,
          is_debt: isDebt
        })
      });
      if (handleUnauthorizedResponse(response)) return;
      const data = await response.json();
      if (!response.ok) {
        setConfirming(false);
        setError(readApiError(data?.error, "Failed to update this record."));
        return;
      }
      setConfirming(false);
      onOpenChange(false);
      onSaved();
    } catch {
      setConfirming(false);
      setError("Failed to update this record due to a network error.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Modal
        open={open}
        onOpenChange={(next) => {
          if (!submitting) onOpenChange(next);
        }}
        title={KIND_TITLE[kind]}
        size="xl"
        dismissible={!submitting}
        closeOnBackdrop={!submitting}
        footer={
          <>
            {missingHint ? <p className="mr-auto text-xs text-muted">{missingHint}</p> : null}
            <button
              type="button"
              className="btn-secondary"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn"
              disabled={submitting || loading || !form || Boolean(missingHint)}
              onClick={() => setConfirming(true)}
            >
              {submitting ? "Saving..." : "Continue"}
            </button>
          </>
        }
      >
        <p className="mb-3 text-sm text-muted">
          Correct this open {noun} before it is settled. Settlement type stays as recorded.
          {kind === "debt"
            ? " Cash flow stays Out."
            : kind === "future_credit"
              ? " Cash flow stays In, and the amount stays out of cash totals until Actualize."
              : ""}
        </p>
        {updatedAtLabel ? (
          <p className="mb-3 text-xs text-muted">
            Last updated at <span className="font-medium text-[rgb(var(--text))]">{updatedAtLabel}</span>
          </p>
        ) : null}
        {error ? <p className="mb-3 text-sm text-[rgb(var(--danger))]">{error}</p> : null}
        {loading || !form || !catalog ? (
          <p className="text-sm text-muted">{error ? "" : "Loading record…"}</p>
        ) : (
          <BigBookEntryFields
            value={form}
            onChange={setForm}
            types={catalog.types}
            vendorTypes={catalog.vendorTypes}
            vendors={catalog.vendors}
            actionByOptions={catalog.actionBy}
            pockets={catalog.pockets}
            actors={catalog.actors}
            typeVendorTypeMaps={catalog.typeVendorTypeMaps}
            hideCreditToggle
          />
        )}
      </Modal>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Save ${noun} changes?`}
        description={`This updates the open ${noun}. Settled records cannot be edited until they are reopened.`}
        confirmLabel="Save changes"
        confirming={submitting}
        closeOnBackdrop={false}
        onConfirm={() => void save()}
      />
    </>
  );
}
