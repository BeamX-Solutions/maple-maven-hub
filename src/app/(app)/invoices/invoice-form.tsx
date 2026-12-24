"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AlertIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { lineNetKobo, parseQuantity, parseVatPercent, totalsFromNet } from "@/lib/invoice-math";
import { formatNaira, nairaToKobo } from "@/lib/money";
import { NEW_CLIENT } from "../projects/form-shared";
import type { InvoiceFormState } from "./actions";
import type { InvoiceFormValues, LineValues } from "./invoice-input";

type Option = { value: string; label: string };

export type InvoiceFormProps = {
  action: (prev: InvoiceFormState, formData: FormData) => Promise<InvoiceFormState>;
  initial: InvoiceFormValues;
  /** Each project's client, so choosing a project fills in who to bill. */
  projects: (Option & { clientId: string | null })[];
  clients: Option[];
  submitLabel: string;
  cancelHref: string;
};

export function InvoiceForm(props: InvoiceFormProps) {
  const [state, action, pending] = useActionState<InvoiceFormState, FormData>(props.action, {});
  // Re-mount on each failed submit so the fields show what was typed (React resets a form after its action runs).
  return <Fields key={state.attempt ?? 0} {...props} state={state} formAction={action} pending={pending} />;
}

type Row = LineValues & { key: number };
let nextKey = 1;
const blankRow = (): Row => ({ key: nextKey++, heading: false, description: "", quantity: "1", unitPrice: "" });
const headingRow = (): Row => ({ key: nextKey++, heading: true, description: "", quantity: "", unitPrice: "" });

function Fields({
  initial,
  projects,
  clients,
  submitLabel,
  cancelHref,
  state,
  formAction,
  pending,
}: InvoiceFormProps & { state: InvoiceFormState; formAction: (fd: FormData) => void; pending: boolean }) {
  const v = state.values ?? initial;
  const errors = state.errors ?? {};
  const [projectId, setProjectId] = useState(v.projectId);
  const [clientId, setClientId] = useState(v.clientId);
  const [vat, setVat] = useState(v.vatPercent);
  const [rows, setRows] = useState<Row[]>(() =>
    v.lines.length ? v.lines.map((l) => ({ ...l, key: nextKey++ })) : [blankRow()],
  );
  const errorCount = Object.keys(errors).length;

  function chooseProject(id: string) {
    const before = projects.find((p) => p.value === projectId)?.clientId ?? "";
    const after = projects.find((p) => p.value === id)?.clientId ?? "";
    // Follow the project's client unless someone picked a different client by hand.
    if (after && (!clientId || clientId === before)) setClientId(after);
    setProjectId(id);
  }

  const update = (key: number, patch: Partial<LineValues>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const amounts = rows.map((r) => lineAmount(r));
  const net = amounts.reduce<bigint>((s, a) => s + (a ?? 0n), 0n);
  const vatBp = parseVatPercent(vat);
  const totals = totalsFromNet(net, vatBp ?? 0);

  return (
    <form action={formAction} className="flex max-w-[860px] flex-col gap-4.5" noValidate>
      {(state.formError || errorCount > 0) && (
        <p className="alert alert-error" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {state.formError ?? (errorCount === 1 ? "One field needs fixing." : `${errorCount} fields need fixing.`)}
        </p>
      )}

      <div className="grid max-w-[560px] grid-cols-1 gap-4.5">
        <Field id="projectId" label="Project" required error={errors.projectId}>
          <div className="select-wrap">
            <select className="select" id="projectId" name="projectId" value={projectId} onChange={(e) => chooseProject(e.target.value)}
              required {...invalid("projectId", errors.projectId)}>
              <option value="">Choose a project</option>
              {projects.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </Field>

        <Field id="clientId" label="Bill to" required error={errors.clientId}>
          <div className="select-wrap">
            <select className="select" id="clientId" name="clientId" value={clientId} onChange={(e) => setClientId(e.target.value)}
              required {...invalid("clientId", errors.clientId)}>
              <option value="">Choose a client</option>
              {clients.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
              <option value={NEW_CLIENT}>+ New client…</option>
            </select>
          </div>
        </Field>

        {clientId === NEW_CLIENT && (
          <div className="flex flex-col gap-4.5 rounded-md border border-border bg-surface-2 p-4">
            <Field id="newClientName" label="Client's name" required error={errors.newClientName}>
              <input className="input" id="newClientName" name="newClientName" defaultValue={v.newClientName} maxLength={120}
                autoFocus required {...invalid("newClientName", errors.newClientName)} />
            </Field>
            <Field id="newClientEmail" label="Email" error={errors.newClientEmail} help="The invoice PDF is emailed here when you issue it.">
              <input className="input" id="newClientEmail" name="newClientEmail" type="email" defaultValue={v.newClientEmail}
                maxLength={200} autoComplete="off" {...invalid("newClientEmail", errors.newClientEmail)} />
            </Field>
            <Field id="newClientAddress" label="Address" error={errors.newClientAddress}>
              <textarea className="textarea min-h-20!" id="newClientAddress" name="newClientAddress" defaultValue={v.newClientAddress}
                maxLength={500} {...invalid("newClientAddress", errors.newClientAddress)} />
            </Field>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2 sm:gap-3">
          <Field id="dueDate" label="Due date" required error={errors.dueDate}>
            <input className="input" id="dueDate" name="dueDate" type="date" defaultValue={v.dueDate} required
              {...invalid("dueDate", errors.dueDate)} />
          </Field>
          <Field id="vatPercent" label="VAT (%)" required error={errors.vatPercent}>
            <input className="input ds-mono" id="vatPercent" name="vatPercent" inputMode="decimal" value={vat}
              onChange={(e) => setVat(e.target.value)} required {...invalid("vatPercent", errors.vatPercent)} />
          </Field>
        </div>
      </div>

      <fieldset className="min-w-0">
        <legend className="field-label">
          Line items<span className="req" aria-hidden="true">*</span>
        </legend>
        {errors.lines && (
          <p className="field-error mb-2" id="lines-error">
            <AlertIcon className="icon icon-sm" />
            {errors.lines}
          </p>
        )}
        <div className="hidden grid-cols-[1fr_150px_90px_140px_40px] gap-2 px-1 pb-1.5 text-xs font-semibold text-muted md:grid" aria-hidden="true">
          <span>Item</span>
          <span className="text-right">Price (₦)</span>
          <span className="text-right">Quantity</span>
          <span className="text-right">Amount</span>
          <span />
        </div>
        <ol className="flex flex-col gap-3 md:gap-2">
          {rows.map((r, i) => {
            const e = (f: string) => errors[`lines.${i}.${f}`];
            const id = (f: string) => `line-${r.key}-${f}`;
            const rowErrors = [e("description"), e("quantity"), e("unitPrice")].filter(Boolean);
            const remove = (
              <button type="button" className="btn-icon" aria-label={`Remove line ${i + 1}`} disabled={rows.length === 1}
                onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                <TrashIcon className="icon icon-sm" />
              </button>
            );
            if (r.heading) {
              return (
                <li key={r.key} className="rounded-md border border-border bg-surface-2 p-3 md:mt-2 md:border-0 md:bg-transparent md:p-0">
                  {/* Quantity and price keep the form's lists in step; a heading has neither. */}
                  <input type="hidden" name="lineKind" value="heading" />
                  <input type="hidden" name="lineQuantity" value="" />
                  <input type="hidden" name="lineUnitPrice" value="" />
                  <div className="grid grid-cols-[1fr_40px] items-start gap-2">
                    <div>
                      <label className="field-label md:sr-only" htmlFor={id("d")}>Heading</label>
                      <input className="input font-semibold uppercase" id={id("d")} name="lineDescription" value={r.description}
                        maxLength={500} placeholder="Section heading, e.g. Gypsum board installation"
                        onChange={(ev) => update(r.key, { description: ev.target.value })}
                        aria-invalid={e("description") ? true : undefined} />
                    </div>
                    <div className="flex justify-end md:h-[42px] md:items-center">{remove}</div>
                  </div>
                  {rowErrors.length > 0 && (
                    <p className="field-error">
                      <AlertIcon className="icon icon-sm" />
                      {rowErrors.join(" ")}
                    </p>
                  )}
                </li>
              );
            }
            return (
              <li key={r.key} className="rounded-md border border-border p-3 md:border-0 md:p-0">
                <input type="hidden" name="lineKind" value="item" />
                <div className="grid grid-cols-[1fr_1fr] gap-2 md:grid-cols-[1fr_150px_90px_140px_40px] md:items-start">
                  <div className="col-span-2 md:col-span-1">
                    <label className="field-label md:sr-only" htmlFor={id("d")}>Line {i + 1} item</label>
                    <input className="input" id={id("d")} name="lineDescription" value={r.description} maxLength={500}
                      placeholder="e.g. Board (12mm)" onChange={(ev) => update(r.key, { description: ev.target.value })}
                      aria-invalid={e("description") ? true : undefined} />
                  </div>
                  <div>
                    <label className="field-label md:sr-only" htmlFor={id("p")}>Price (₦)</label>
                    <input className="input ds-mono text-right" id={id("p")} name="lineUnitPrice" inputMode="decimal" value={r.unitPrice}
                      placeholder="0.00" onChange={(ev) => update(r.key, { unitPrice: ev.target.value })}
                      aria-invalid={e("unitPrice") ? true : undefined} />
                  </div>
                  <div>
                    <label className="field-label md:sr-only" htmlFor={id("q")}>Quantity</label>
                    <input className="input ds-mono text-right" id={id("q")} name="lineQuantity" inputMode="decimal" value={r.quantity}
                      onChange={(ev) => update(r.key, { quantity: ev.target.value })} aria-invalid={e("quantity") ? true : undefined} />
                  </div>
                  <p className="ds-mono flex h-full items-center text-sm font-semibold md:h-[42px] md:justify-end">
                    <span className="mr-2 font-sans text-xs font-normal text-muted md:hidden">Amount</span>
                    {amounts[i] === null ? "—" : formatNaira(amounts[i]!)}
                  </p>
                  <div className="flex justify-end md:h-[42px] md:items-center">{remove}</div>
                </div>
                {rowErrors.length > 0 && (
                  <p className="field-error">
                    <AlertIcon className="icon icon-sm" />
                    {rowErrors.join(" ")}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRows((rs) => [...rs, blankRow()])}
            disabled={rows.length >= 100}>
            <PlusIcon className="icon icon-sm" />
            Add line
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRows((rs) => [...rs, headingRow()])}
            disabled={rows.length >= 100}>
            <PlusIcon className="icon icon-sm" />
            Add heading
          </button>
        </div>

        <dl className="mt-3 ml-auto flex max-w-[320px] flex-col gap-1.5 border-t border-border pt-3 text-sm">
          <Total label="Subtotal" value={formatNaira(totals.net)} />
          <Total label={`VAT${vatBp !== null ? ` (${vatBp / 100}%)` : ""}`} value={vatBp === null ? "—" : formatNaira(totals.vat)} />
          <Total label="Total" value={formatNaira(totals.gross)} strong />
        </dl>
      </fieldset>

      <div className="max-w-[560px]">
        <Field id="notes" label="Notes on the invoice" error={errors.notes} help="Printed on the PDF, e.g. the stage of work this covers.">
          <textarea className="textarea" id="notes" name="notes" defaultValue={v.notes} maxLength={2000} {...invalid("notes", errors.notes)} />
        </Field>
      </div>

      <p className="text-[13px] text-muted">
        This saves a draft. You can check it and download the PDF before issuing it, which gives it its number and emails the client.
      </p>
      <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
        <Link href={cancelHref} className="btn btn-secondary">Cancel</Link>
        <button type="submit" className="btn btn-primary sm:min-w-44" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

function lineAmount(r: LineValues): bigint | null {
  if (r.heading) return null;
  const q = parseQuantity(r.quantity);
  if (q === null || !r.unitPrice.trim()) return null;
  try {
    return lineNetKobo(q, nairaToKobo(r.unitPrice));
  } catch {
    return null;
  }
}

function Total({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "border-t border-border pt-1.5 text-base font-bold" : "text-muted"}`}>
      <dt>{label}</dt>
      <dd className={`ds-mono ${strong ? "" : "text-fg"}`}>{value}</dd>
    </div>
  );
}

const invalid = (id: string, error?: string) =>
  error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};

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
