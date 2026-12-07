"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BigBookTransactionType } from "@/lib/types";
import { handleUnauthorizedResponse, secureFetch } from "@/lib/client/auth-fetch";
import { ENTITY_CODE_HINT, ENTITY_CODE_MAX_LENGTH, normalizeEntityCode } from "@/lib/entity-code";
import { useEntityEditor } from "@/lib/entity-editor";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EntityEditDialog } from "@/components/ui/entity-edit-dialog";
import { BlockingOverlay } from "@/components/ui/blocking-overlay";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { TableEmptyState } from "@/components/ui/table-empty-state";
import { sliceForPage, useTablePagination } from "@/lib/table-pagination";

type StatusFilter = "all" | "active" | "inactive";

type Props = {
  initialTransactionTypes: BigBookTransactionType[];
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

export function BigBookTransactionTypesSection({ initialTransactionTypes }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const editor = useEntityEditor<BigBookTransactionType>();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [pendingAdd, setPendingAdd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingToggle, setPendingToggle] = useState<BigBookTransactionType | null>(null);
  const [toggleSubmitting, setToggleSubmitting] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return initialTransactionTypes.filter((row) => {
      if (statusFilter === "active" && !row.is_active) return false;
      if (statusFilter === "inactive" && row.is_active) return false;
      if (!needle) return true;
      return row.name.toLowerCase().includes(needle) || row.code.toLowerCase().includes(needle);
    });
  }, [initialTransactionTypes, query, statusFilter]);

  const pagination = useTablePagination(filtered.length, 10);

  useEffect(() => {
    pagination.setPage(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, statusFilter]);

  const paged = useMemo(
    () => sliceForPage(filtered, pagination.page, pagination.pageSize),
    [filtered, pagination.page, pagination.pageSize]
  );

  const busy = submitting || toggleSubmitting || editor.submitting;

  function triggerRefresh() {
    startTransition(() => router.refresh());
  }

  async function addTransactionType() {
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const response = await secureFetch("/api/big-book/transaction-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: normalizeEntityCode(code),
          name: name.trim()
        })
      });
      if (handleUnauthorizedResponse(response)) return;
      const data = await response.json();
      if (!response.ok) {
        setError(extractApiError(data.error, "Failed to add transaction type."));
        return;
      }
      setMessage("Transaction type added.");
      setPendingAdd(false);
      setCode("");
      setName("");
      triggerRefresh();
    } catch {
      setError("Failed to add transaction type due to a network error.");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleTransactionType() {
    if (!pendingToggle) return;
    setToggleSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const response = await secureFetch("/api/big-book/transaction-types", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: pendingToggle.id,
          is_active: !pendingToggle.is_active
        })
      });
      if (handleUnauthorizedResponse(response)) return;
      const data = await response.json();
      if (!response.ok) {
        setError(extractApiError(data.error, "Failed to update transaction type."));
        return;
      }
      setMessage(`Transaction type ${pendingToggle.is_active ? "deactivated" : "activated"}.`);
      setPendingToggle(null);
      triggerRefresh();
    } catch {
      setError("Failed to update transaction type due to a network error.");
    } finally {
      setToggleSubmitting(false);
    }
  }

  async function saveEdit() {
    const target = editor.target;
    if (!target) return;
    editor.setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const response = await secureFetch("/api/big-book/transaction-types", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: target.id,
          code: normalizeEntityCode(editor.draft.code),
          name: editor.draft.name.trim()
        })
      });
      if (handleUnauthorizedResponse(response)) return;
      const data = await response.json();
      if (!response.ok) {
        setError(extractApiError(data.error, "Failed to update transaction type."));
        return;
      }
      setMessage("Transaction type updated.");
      editor.reset();
      triggerRefresh();
    } catch {
      setError("Failed to update transaction type due to a network error.");
    } finally {
      editor.setSubmitting(false);
    }
  }

  return (
    <section className="card relative" aria-busy={busy}>
      <BlockingOverlay active={busy} label="Processing transaction types..." />
      <h2 className="text-lg font-semibold">Transaction Type Management</h2>
      <p className="mt-1 text-sm text-muted">
        Transaction Types classify ledger Types, for example Rent or any other class you add. They are
        not chosen on a ledger entry. Map each Type on the Type → Transaction Type tab. Future Credit
        uses that map to group classes.
      </p>
      {message ? <p className="mt-2 text-sm text-[rgb(var(--success))]">{message}</p> : null}
      {error ? <p className="mt-2 text-sm text-[rgb(var(--danger))]">{error}</p> : null}
      <div className="mt-4 grid grid-cols-1 gap-2 lg:grid-cols-3">
        <input
          className="field"
          placeholder="Code (e.g. RENT)"
          maxLength={ENTITY_CODE_MAX_LENGTH}
          value={code}
          onChange={(event) => setCode(normalizeEntityCode(event.target.value))}
          aria-label="Transaction type code"
        />
        <input
          className="field"
          placeholder="Transaction Type Name"
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Transaction type name"
        />
        <button
          className="btn"
          disabled={code.trim().length < 2 || name.trim().length < 2 || submitting}
          onClick={() => setPendingAdd(true)}
        >
          Add Transaction Type
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">{ENTITY_CODE_HINT}</p>
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="text-sm text-muted sm:col-span-2">
          <span className="mb-1 block">Search</span>
          <input
            className="field w-full"
            placeholder="Search by name or code..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="text-sm text-muted">
          <span className="mb-1 block">Status</span>
          <select
            className="field w-full"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          >
            <option value="all">All</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </label>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="data-table data-table-zebra min-w-[640px]">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Sort</th>
              <th>Status</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {paged.length ? (
              paged.map((row) => (
                <tr key={row.id} className="align-middle">
                  <td className="px-3 py-2 font-mono text-xs">{row.code}</td>
                  <td className="px-3 py-2 font-medium">{row.name}</td>
                  <td className="px-3 py-2 text-xs text-[rgb(var(--text-muted))]">{row.sort_order}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${
                        row.is_active
                          ? "bg-[rgb(var(--success)/0.15)] text-[rgb(var(--success))]"
                          : "bg-[rgb(var(--surface-muted))] text-muted"
                      }`}
                    >
                      {row.is_active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        className="btn-secondary btn-sm"
                        onClick={() => editor.start(row)}
                        disabled={busy}
                      >
                        Edit
                      </button>
                      <button
                        className="btn-secondary btn-sm"
                        onClick={() => setPendingToggle(row)}
                        disabled={busy}
                      >
                        {row.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <TableEmptyState
                colSpan={5}
                message={
                  initialTransactionTypes.length
                    ? "No transaction types match the current filters."
                    : "No transaction types yet. Use the form above to add one."
                }
              />
            )}
          </tbody>
        </table>
      </div>
      <TablePaginationBar
        totalCount={filtered.length}
        page={pagination.page}
        setPage={pagination.setPage}
        pageSize={pagination.pageSize}
        setPageSize={pagination.setPageSize}
        pageCount={pagination.pageCount}
        rangeLabel={pagination.rangeLabel}
      />

      <ConfirmDialog
        open={pendingAdd}
        onOpenChange={setPendingAdd}
        title="Add new transaction type?"
        description="You can then map ledger Types to this Transaction Type. Future Credit will use that map."
        confirmLabel="Add Transaction Type"
        confirming={submitting}
        closeOnBackdrop={false}
        onConfirm={addTransactionType}
      />
      <ConfirmDialog
        open={Boolean(pendingToggle)}
        onOpenChange={(open) => {
          if (!open && !toggleSubmitting) setPendingToggle(null);
        }}
        title={pendingToggle?.is_active ? "Deactivate transaction type?" : "Activate transaction type?"}
        description="Inactive transaction types stay on existing maps and Future Credit rows. They cannot be chosen for a new map."
        confirmLabel={pendingToggle?.is_active ? "Deactivate" : "Activate"}
        confirming={toggleSubmitting}
        closeOnBackdrop={false}
        onConfirm={toggleTransactionType}
      />
      <EntityEditDialog
        editor={editor}
        entityLabel="Transaction Type"
        description="Existing Type mappings keep pointing at this transaction type; only its code and name change."
        onSave={() => void saveEdit()}
      />
    </section>
  );
}
