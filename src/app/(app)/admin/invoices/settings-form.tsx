"use client";

import { useActionState } from "react";
import { AlertIcon, CheckIcon } from "@/components/icons";
import { saveInvoiceSettings, type InvoiceSettingsState } from "./actions";
import type { InvoiceSettingsValues } from "./settings-input";

export function InvoiceSettingsForm({ initial }: { initial: InvoiceSettingsValues }) {
  const [state, action, pending] = useActionState<InvoiceSettingsState, FormData>(saveInvoiceSettings, {});
  const v = state.values ?? initial;
  const errors = state.errors ?? {};
  const errorCount = Object.keys(errors).length;

  return (
    // Re-mount after each save so the fields show what was saved or typed (React resets a form after its action).
    <form key={state.attempt ?? 0} action={action} className="flex flex-col gap-4.5" noValidate>
      {errorCount > 0 && (
        <p className="alert alert-error" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {errorCount === 1 ? "One field needs fixing." : `${errorCount} fields need fixing.`}
        </p>
      )}
      {state.saved && (
        <p className="alert alert-ok" role="status">
          <CheckIcon className="icon icon-sm mt-0.5" />
          Saved. New PDFs use these settings, including invoices already issued when they are opened or emailed again.
        </p>
      )}

      <Field id="companyName" label="Company name" required error={errors.companyName}
        help="Printed at the top and on the signature block. Invoices double as contracts, so use the registered name.">
        <input className="input" id="companyName" name="companyName" defaultValue={v.companyName} maxLength={120} required />
      </Field>
      <Field id="company" label="Company details" error={errors.company} help="One item per line: address, phone, email, TIN.">
        <textarea className="textarea" id="company" name="company" defaultValue={v.company} maxLength={1000} rows={4} />
      </Field>
      <Field id="payment" label="How to pay" error={errors.payment}
        help="Bank, account name and number, one per line. Left blank, the PDF has no payment section.">
        <textarea className="textarea" id="payment" name="payment" defaultValue={v.payment} maxLength={1000} rows={3} />
      </Field>
      <Field id="terms" label="Terms printed above the signature" error={errors.terms}>
        <textarea className="textarea" id="terms" name="terms" defaultValue={v.terms} maxLength={3000} rows={4} />
      </Field>

      <Field id="vatPercent" label="Default VAT for new invoices (%)" required error={errors.vatPercent}
        help="Each invoice keeps the rate it was saved with; this only fills in new ones.">
        <input className="input ds-mono max-w-32" id="vatPercent" name="vatPercent" inputMode="decimal" defaultValue={v.vatPercent} required />
      </Field>

      <fieldset className="flex flex-col gap-3 rounded-md border border-border p-4">
        <legend className="field-label px-1">Invoice numbers</legend>
        <label className="flex items-start gap-2.5 text-sm">
          <input type="radio" name="style" value="running" defaultChecked={v.style !== "yearly"} className="mt-1" />
          <span>
            <strong className="font-semibold">Running number</strong>: 161, 162, 163… carrying on from invoices issued before the app.
          </span>
        </label>
        <label className="flex items-start gap-2.5 text-sm">
          <input type="radio" name="style" value="yearly" defaultChecked={v.style === "yearly"} className="mt-1" />
          <span>
            <strong className="font-semibold">By year</strong>: 2027-0001, restarting each January.
          </span>
        </label>
        {errors.style && <p className="field-error"><AlertIcon className="icon icon-sm" />{errors.style}</p>}
        <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2 sm:gap-3">
          <Field id="prefix" label="Prefix" error={errors.prefix} help="Optional, e.g. MMD-. Blank gives plain numbers.">
            <input className="input ds-mono" id="prefix" name="prefix" defaultValue={v.prefix} maxLength={12} autoComplete="off" />
          </Field>
          <Field id="nextNumber" label="Start running numbers at" error={errors.nextNumber}
            help="161 if 160 invoices were issued before. Numbers never go below the highest already issued.">
            <input className="input ds-mono" id="nextNumber" name="nextNumber" inputMode="numeric" defaultValue={v.nextNumber} />
          </Field>
        </div>
      </fieldset>

      <div>
        <button type="submit" className="btn btn-primary sm:min-w-44" disabled={pending}>
          {pending ? "Saving…" : "Save settings"}
        </button>
      </div>
    </form>
  );
}

function Field({ id, label, required = false, help, error, children }: {
  id: string;
  label: string;
  required?: boolean;
  help?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label className="field-label" htmlFor={id}>
        {label}
        {required && <span className="req" aria-hidden="true">*</span>}
      </label>
      {children}
      {error ? (
        <p className="field-error" id={`${id}-error`}>
          <AlertIcon className="icon icon-sm" />
          {error}
        </p>
      ) : (
        help && <p className="field-help">{help}</p>
      )}
    </div>
  );
}
