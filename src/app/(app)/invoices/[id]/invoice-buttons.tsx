"use client";

import { startTransition, useActionState, useState } from "react";
import { AlertIcon, CheckIcon, MailIcon, TrashIcon } from "@/components/icons";
import {
  deleteDraft,
  deletePayment,
  issueInvoice,
  recordPayment,
  resendInvoice,
  saveClientDetails,
  voidInvoice,
  type ClientFormState,
  type ClientFormValues,
  type InvoiceActionState,
  type PaymentFormState,
} from "../actions";

/** Shows what a button did: green for done, amber for "done, but…", red for failed. */
export function ActionMessage({ state }: { state: InvoiceActionState }) {
  return (
    <>
      {state.ok && (
        <p className="alert alert-ok" role="status">
          <CheckIcon className="icon icon-sm mt-0.5" />
          {state.ok}
        </p>
      )}
      {state.warn && (
        <p className="flex items-start gap-2.5 rounded-md bg-amber-bg px-3.5 py-3 text-[13.5px] font-semibold text-amber-fg" role="status">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {state.warn}
        </p>
      )}
      {state.error && (
        <p className="alert alert-error" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {state.error}
        </p>
      )}
    </>
  );
}

/** The main actions for an invoice: issue (drafts), email again, void. */
export function InvoiceActions({ invoiceId, status, clientEmail, canVoid }: {
  invoiceId: string;
  status: "DRAFT" | "OPEN" | "CLOSED";
  clientEmail: string | null;
  canVoid: boolean;
}) {
  const [state, run, pending] = useActionState<InvoiceActionState, "issue" | "resend" | "void">(async (_prev, what) => {
    if (what === "issue") return issueInvoice(invoiceId);
    if (what === "resend") return resendInvoice(invoiceId);
    return voidInvoice(invoiceId);
  }, {});

  const confirmThen = (what: "issue" | "resend" | "void", message: string) => () => {
    if (confirm(message)) startTransition(() => run(what));
  };

  return (
    <div className="flex flex-col gap-3">
      <ActionMessage state={state} />
      <div className="flex flex-wrap gap-2">
        {status === "DRAFT" && (
          <button type="button" className="btn btn-primary" disabled={pending}
            onClick={confirmThen("issue", clientEmail
              ? `Issue this invoice? It gets its number, can't be edited afterwards, and the PDF is emailed to ${clientEmail}.`
              : "Issue this invoice? It gets its number and can't be edited afterwards. The client has no email, so you'll send the PDF yourself.")}>
            {pending ? "Working…" : clientEmail ? "Issue and email" : "Issue"}
          </button>
        )}
        {status !== "DRAFT" && clientEmail && (
          <button type="button" className="btn btn-secondary btn-sm" disabled={pending}
            onClick={confirmThen("resend", `Email the latest PDF to ${clientEmail}?`)}>
            <MailIcon className="icon icon-sm" />
            {pending ? "Sending…" : "Email again"}
          </button>
        )}
        {canVoid && (
          <button type="button" className="btn btn-ghost btn-sm text-red-fg" disabled={pending}
            onClick={confirmThen("void", "Void this invoice? It stays on record as void and can't be paid or reopened. Raise a new one if needed.")}>
            Void invoice
          </button>
        )}
      </div>
    </div>
  );
}

export function DeleteDraftButton({ invoiceId }: { invoiceId: string }) {
  return (
    <form action={deleteDraft.bind(null, invoiceId)}
      onSubmit={(e) => {
        if (!confirm("Delete this draft invoice? This can't be undone.")) e.preventDefault();
      }}>
      <button type="submit" className="btn btn-danger btn-sm">
        <TrashIcon className="icon icon-sm" />
        Delete draft
      </button>
    </form>
  );
}

export function PaymentForm({ invoiceId, methods, today, balanceLabel }: { invoiceId: string; methods: readonly string[]; today: string; balanceLabel: string }) {
  const [state, action, pending] = useActionState<PaymentFormState, FormData>(recordPayment.bind(null, invoiceId), {});
  const v = state.ok ? undefined : state.values;
  const errors = state.errors ?? {};
  return (
    <form key={state.attempt ?? 0} action={action} className="flex flex-col gap-3.5" noValidate>
      {state.ok && (
        <p className="alert alert-ok" role="status"><CheckIcon className="icon icon-sm mt-0.5" />{state.ok}</p>
      )}
      {state.formError && (
        <p className="alert alert-error" role="alert"><AlertIcon className="icon icon-sm mt-0.5" />{state.formError}</p>
      )}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-3">
        <SmallField id="pay-amount" label="Amount received (₦)" error={errors.amount} help={`Still owed: ${balanceLabel}`}>
          <input className="input ds-mono" id="pay-amount" name="amount" inputMode="decimal" defaultValue={v?.amount} placeholder="0.00"
            aria-invalid={errors.amount ? true : undefined} />
        </SmallField>
        <SmallField id="pay-date" label="Date received" error={errors.paidOn}>
          <input className="input" id="pay-date" name="paidOn" type="date" max={today} defaultValue={v?.paidOn ?? today}
            aria-invalid={errors.paidOn ? true : undefined} />
        </SmallField>
        <SmallField id="pay-method" label="Method" error={errors.method}>
          <div className="select-wrap">
            <select className="select" id="pay-method" name="method" defaultValue={v?.method ?? methods[0]}>
              {methods.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </SmallField>
        <SmallField id="pay-ref" label="Reference" error={errors.reference}>
          <input className="input" id="pay-ref" name="reference" defaultValue={v?.reference} maxLength={100} placeholder="e.g. bank ref, cheque no." />
        </SmallField>
      </div>
      <div>
        <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Recording…" : "Record payment"}</button>
      </div>
    </form>
  );
}

export function DeletePaymentButton({ paymentId, label }: { paymentId: string; label: string }) {
  const [state, run, pending] = useActionState<InvoiceActionState, void>(() => deletePayment(paymentId), {});
  return (
    <>
      <button type="button" className="btn-icon" aria-label={`Remove payment of ${label}`} disabled={pending}
        onClick={() => {
          if (confirm(`Remove the ${label} payment? Only do this if it was entered by mistake.`)) startTransition(() => run());
        }}>
        <TrashIcon className="icon icon-sm" />
      </button>
      {state.error && <span className="text-xs text-red-fg" role="alert">{state.error}</span>}
    </>
  );
}

/** Bill-to details with an Edit toggle for issuers. Editing changes the client everywhere. */
export function ClientDetails({ invoiceId, client, canEdit }: { invoiceId: string; client: ClientFormValues; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<ClientFormState, FormData>(async (prev, fd) => {
    const result = await saveClientDetails(invoiceId, prev, fd);
    if (result.ok) setEditing(false);
    return result;
  }, {});

  if (!editing) {
    return (
      <div className="flex items-start justify-between gap-3">
        <address className="text-sm not-italic">
          <strong className="block">{client.name}</strong>
          {client.address && <span className="block whitespace-pre-line text-muted">{client.address}</span>}
          {client.email ? <span className="block">{client.email}</span> : <span className="block text-amber-fg">No email address</span>}
          {client.phone && <span className="block text-muted">{client.phone}</span>}
        </address>
        {canEdit && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit</button>
        )}
      </div>
    );
  }

  const v = state.values ?? client;
  const errors = state.errors ?? {};
  return (
    <form key={state.attempt ?? 0} action={action} className="flex flex-col gap-3" noValidate>
      <p className="text-xs text-muted">Changes apply to this client on every invoice and project.</p>
      <SmallField id="client-name" label="Name" error={errors.name}>
        <input className="input" id="client-name" name="name" defaultValue={v.name} maxLength={120} autoFocus aria-invalid={errors.name ? true : undefined} />
      </SmallField>
      <SmallField id="client-email" label="Email" error={errors.email}>
        <input className="input" id="client-email" name="email" type="email" defaultValue={v.email} maxLength={200} aria-invalid={errors.email ? true : undefined} />
      </SmallField>
      <SmallField id="client-phone" label="Phone" error={errors.phone}>
        <input className="input" id="client-phone" name="phone" type="tel" defaultValue={v.phone} maxLength={40} />
      </SmallField>
      <SmallField id="client-address" label="Address" error={errors.address}>
        <textarea className="textarea min-h-20!" id="client-address" name="address" defaultValue={v.address} maxLength={500} />
      </SmallField>
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>Cancel</button>
      </div>
    </form>
  );
}

function SmallField({ id, label, error, help, children }: { id: string; label: string; error?: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label className="field-label" htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <p className="field-error"><AlertIcon className="icon icon-sm" />{error}</p>
      ) : (
        help && <p className="field-help">{help}</p>
      )}
    </div>
  );
}
