"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type {
  BigBookLedgerType,
  BigBookTransactionType,
  BigBookTypeTransactionTypeMap
} from "@/lib/types";
import { handleUnauthorizedResponse, secureFetch } from "@/lib/client/auth-fetch";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { BlockingOverlay } from "@/components/ui/blocking-overlay";
import { TableEmptyState } from "@/components/ui/table-empty-state";
import { sortByDisplayLabel } from "@/lib/ui/sort-by-display-label";

type Props = {
  initialMaps: BigBookTypeTransactionTypeMap[];
  types: BigBookLedgerType[];
  transactionTypes: BigBookTransactionType[];
};

function extractApiError(error: unknown, fallback: string) {
  if (typeof error === "string" && error.trim().length > 0) return error;
  if (error && typeof error === "object") {
    const maybe = error as { formErrors?: unknown; fieldErrors?: Record<string, unknown> };
    if (Array.isArray(maybe.formErrors)) {
      const formError = maybe.formErrors.find((item) => typeof item === "string" && item.trim());
      if (typeof formError === "string") return formError;
    }
    if (maybe.fieldErrors) {
      for (const value of Object.values(maybe.fieldErrors)) {
        if (Array.isArray(value)) {
          const fieldError = value.find((item) => typeof item === "string" && item.trim());
          if (typeof fieldError === "string") return fieldError;
        }
      }
    }
  }
  return fallback;
}

export function BigBookTypeTransactionTypeMapSection({
  initialMaps,
  types,
  transactionTypes
}: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [entryTypeId, setEntryTypeId] = useState("");
  const [transactionTypeId, setTransactionTypeId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingAdd, setPendingAdd] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<BigBookTypeTransactionTypeMap | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTransactionTypeId, setEditTransactionTypeId] = useState("");
  const [editSubmitting, setEditSubmitting] = useState(false);

  const activeTypes = useMemo(
    () => sortByDisplayLabel(types.filter((row) => row.is_active), (row) => row.name),
    [types]
  );
  const activeTransactionTypes = useMemo(
    () => sortByDisplayLabel(transactionTypes.filter((row) => row.is_active), (row) => row.name),
    [transactionTypes]
  );
  const usedTransactionTypeIds = useMemo(() => {
    const used = new Set(
      initialMaps
        .filter((row) => row.entry_type_id === entryTypeId)
        .map((row) => row.transaction_type_id)
    );
    return used;
  }, [entryTypeId, initialMaps]);
  const addTransactionTypes = useMemo(
    () => activeTransactionTypes.filter((row) => !usedTransactionTypeIds.has(row.id)),
    [activeTransactionTypes, usedTransactionTypeIds]
  );

  useEffect(() => {
    if (transactionTypeId && !addTransactionTypes.some((row) => row.id === transactionTypeId)) {
      setTransactionTypeId("");
    }
  }, [addTransactionTypes, transactionTypeId]);

  function triggerRefresh() {
    startTransition(() => router.refresh());
  }

  async function addMapping() {
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const response = await secureFetch("/api/big-book/type-transaction-type-maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_type_id: entryTypeId,
          transaction_type_id: transactionTypeId
        })
      });
      if (handleUnauthorizedResponse(response)) return;
      const data = await response.json();
      if (!response.ok) {
        setError(extractApiError(data.error, "Failed to add Type → Transaction Type mapping."));
        return;
      }
      setMessage("Type → Transaction Type mapping added.");
      setPendingAdd(false);
      setEntryTypeId("");
      setTransactionTypeId("");
      triggerRefresh();
    } catch {
      setError("Failed to add mapping due to a network error.");
    } finally {
      setSubmitting(false);
    }
  }

  async function saveEdit() {
    if (!editingId) return;
    setEditSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const response = await secureFetch("/api/big-book/type-transaction-type-maps", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          transaction_type_id: editTransactionTypeId
        })
      });
      if (handleUnauthorizedResponse(response)) return;
      const data = await response.json();
      if (!response.ok) {
        setError(extractApiError(data.error, "Failed to update mapping."));
        return;
      }
      setMessage("Type → Transaction Type mapping updated.");
      setEditingId(null);
      setEditTransactionTypeId("");
      triggerRefresh();
    } catch {
      setError("Failed to update mapping due to a network error.");
    } finally {
      setEditSubmitting(false);
    }
  }

  async function deleteMapping() {
    if (!pendingDelete) return;
    setDeleting(true);
    setError(null);
    setMessage(null);
    try {
      const response = await secureFetch("/api/big-book/type-transaction-type-maps", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pendingDelete.id })
      });
      if (handleUnauthorizedResponse(response)) return;
      const data = await response.json();
      if (!response.ok) {
        setError(extractApiError(data.error, "Failed to delete mapping."));
        return;
      }
      setMessage("Type → Transaction Type mapping removed.");
      setPendingDelete(null);
      triggerRefresh();
    } catch {
      setError("Failed to delete mapping due to a network error.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="card relative" aria-busy={submitting || deleting || editSubmitting}>
      <BlockingOverlay
        active={submitting || deleting || editSubmitting}
        label="Processing type mappings..."
      />
      <h2 className="text-lg font-semibold">Type → Transaction Type Mapping</h2>
      <p className="mt-1 text-sm text-muted">
        A Type can allow several Transaction Types. Each Future Credit of that Type picks one, so
        Office can be Rent on one Future Credit and Food on another. A Future Credit can still be
        saved with no Transaction Type.
      </p>
      {message ? <p className="mt-2 text-sm text-[rgb(var(--success))]">{message}</p> : null}
      {error ? <p className="mt-2 text-sm text-[rgb(var(--danger))]">{error}</p> : null}

      <div className="mt-4 grid grid-cols-1 gap-2 lg:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block text-muted">Type</span>
          <select
            className="field w-full"
            value={entryTypeId}
            onChange={(event) => setEntryTypeId(event.target.value)}
            aria-label="Type"
          >
            <option value="">Select type…</option>
            {activeTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-muted">Transaction Type</span>
          <select
            className="field w-full"
            value={transactionTypeId}
            onChange={(event) => setTransactionTypeId(event.target.value)}
            aria-label="Transaction Type"
          >
            <option value="">Select transaction type…</option>
            {addTransactionTypes.map((transactionType) => (
              <option key={transactionType.id} value={transactionType.id}>
                {transactionType.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <button
            className="btn w-full"
            disabled={!entryTypeId || !transactionTypeId || submitting}
            onClick={() => setPendingAdd(true)}
          >
            Add Mapping
          </button>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="data-table data-table-zebra min-w-[640px]">
          <thead>
            <tr>
              <th>Type</th>
              <th>Transaction Type</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {initialMaps.length ? (
              initialMaps.map((row) => {
                const isEditing = editingId === row.id;
                return (
                  <tr key={row.id} className="align-middle">
                    <td className="px-3 py-2 font-medium">
                      {row.type_name ?? types.find((type) => type.id === row.entry_type_id)?.name ?? "—"}
                    </td>
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <select
                          className="field"
                          value={editTransactionTypeId}
                          onChange={(event) => setEditTransactionTypeId(event.target.value)}
                          aria-label={`Transaction Type for ${row.type_name ?? "type"}`}
                        >
                          {activeTransactionTypes
                            .filter((transactionType) => {
                              const taken = initialMaps.some(
                                (map) =>
                                  map.id !== row.id &&
                                  map.entry_type_id === row.entry_type_id &&
                                  map.transaction_type_id === transactionType.id
                              );
                              return !taken;
                            })
                            .map((transactionType) => (
                              <option key={transactionType.id} value={transactionType.id}>
                                {transactionType.name}
                              </option>
                            ))}
                        </select>
                      ) : (
                        row.transaction_type_name ??
                        transactionTypes.find((item) => item.id === row.transaction_type_id)?.name ??
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {isEditing ? (
                          <>
                            <button
                              className="btn btn-sm"
                              onClick={() => void saveEdit()}
                              disabled={!editTransactionTypeId || editSubmitting}
                            >
                              Save
                            </button>
                            <button
                              className="btn-secondary btn-sm"
                              onClick={() => {
                                setEditingId(null);
                                setEditTransactionTypeId("");
                              }}
                              disabled={editSubmitting}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              className="btn-secondary btn-sm"
                              onClick={() => {
                                setEditingId(row.id);
                                setEditTransactionTypeId(row.transaction_type_id);
                              }}
                              disabled={editSubmitting || deleting}
                            >
                              Edit
                            </button>
                            <button
                              className="btn-secondary btn-sm"
                              onClick={() => setPendingDelete(row)}
                              disabled={editSubmitting || deleting}
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <TableEmptyState
                colSpan={3}
                message="No mappings yet. Map a Type to a Transaction Type above."
              />
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={pendingAdd}
        onOpenChange={setPendingAdd}
        title="Add Type → Transaction Type mapping?"
        description="Future Credits of this Type can then choose this Transaction Type. Each Future Credit stores its own choice."
        confirmLabel="Add Mapping"
        confirming={submitting}
        closeOnBackdrop={false}
        onConfirm={addMapping}
      />
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
        title="Remove mapping?"
        description="New Future Credits of this Type will no longer offer this Transaction Type. Saved Future Credits keep the choice until you edit them."
        confirmLabel="Remove"
        confirming={deleting}
        variant="danger"
        closeOnBackdrop={false}
        onConfirm={deleteMapping}
      />
    </section>
  );
}
