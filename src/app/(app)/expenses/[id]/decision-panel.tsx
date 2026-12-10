"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertIcon, CloseIcon } from "@/components/icons";
import { decide, withdrawExpense, type DecisionState } from "../actions";

/** Approve straight away; Reject opens a dialog that requires a note to the person who logged it. */
export function DecisionPanel({ expenseId, explain, submitterName }: { expenseId: string; explain: string; submitterName: string }) {
  const [approveState, approve, approving] = useActionState<DecisionState, FormData>(decide.bind(null, expenseId, "APPROVED"), {});
  const [rejectOpen, setRejectOpen] = useState(false);

  return (
    <section className="card" aria-labelledby="decision-heading">
      <h2 id="decision-heading" className="mb-3.5 text-[14.5px]">Your decision</h2>
      <p className="mb-4 text-sm text-muted">{explain}</p>
      {approveState.error && <Alert>{approveState.error}</Alert>}
      <div className="flex flex-wrap gap-2.5">
        <form action={approve}>
          <button type="submit" className="btn btn-primary" disabled={approving}>{approving ? "Approving…" : "Approve"}</button>
        </form>
        <button type="button" className="btn btn-danger" onClick={() => setRejectOpen(true)} disabled={approving}>Reject</button>
      </div>
      {rejectOpen && <RejectDialog expenseId={expenseId} submitterName={submitterName} onClose={() => setRejectOpen(false)} />}
    </section>
  );
}

function RejectDialog({ expenseId, submitterName, onClose }: { expenseId: string; submitterName: string; onClose: () => void }) {
  const [state, action, pending] = useActionState<DecisionState, FormData>(async (prev, fd) => {
    const result = await decide(expenseId, "REJECTED", prev, fd);
    if (!result.error && !result.noteError) onClose();
    return result;
  }, {});
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="reject-title">
        <div className="mb-3.5 flex items-start justify-between">
          <h2 id="reject-title" className="text-[16.5px]">Reject this expense</h2>
          <button type="button" className="btn-icon -mt-2 -mr-2" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </div>
        <form action={action} className="flex flex-col gap-3.5" noValidate>
          {state.error && <Alert>{state.error}</Alert>}
          <div>
            <label className="field-label" htmlFor="reject-note">
              Note to {submitterName}<span className="req" aria-hidden="true">*</span>
            </label>
            <textarea id="reject-note" name="note" className="textarea" autoFocus maxLength={1000}
              placeholder="Explain why, so they can resubmit correctly" aria-invalid={state.noteError ? true : undefined} />
            {state.noteError && (
              <p className="field-error" role="alert"><AlertIcon className="icon icon-sm" />{state.noteError}</p>
            )}
          </div>
          <div className="flex justify-end gap-2.5">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-danger" disabled={pending}>{pending ? "Rejecting…" : "Reject expense"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function WithdrawButton({ expenseId }: { expenseId: string }) {
  return (
    <form
      action={withdrawExpense.bind(null, expenseId)}
      onSubmit={(e) => {
        if (!confirm("Withdraw this expense? It will be deleted, with its receipt.")) e.preventDefault();
      }}
    >
      <button type="submit" className="btn btn-secondary btn-sm">Withdraw</button>
    </form>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p className="alert alert-error mb-3" role="alert">
      <AlertIcon className="icon icon-sm mt-0.5" />
      {children}
    </p>
  );
}
