"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AlertIcon } from "@/components/icons";
import { formatNaira, nairaToKobo } from "@/lib/money";
import type { ProjectFormState, ProjectFormValues } from "./actions";
import { NEW_CLIENT } from "./form-shared";

type Option = { value: string; label: string };

export type ProjectFormProps = {
  action: (prev: ProjectFormState, formData: FormData) => Promise<ProjectFormState>;
  initial: ProjectFormValues;
  sites: Option[];
  pms: Option[];
  clients: Option[];
  statuses: Option[];
  /** For a PM editing their own project: code, site and PM are shown read-only; the budget is hidden. */
  directorFieldsLocked?: boolean;
  submitLabel: string;
  cancelHref: string;
};

export function ProjectForm(props: ProjectFormProps) {
  const [state, action, pending] = useActionState<ProjectFormState, FormData>(props.action, {});
  // Re-mount on each failed submit so the fields show what was typed (React resets a form after its action runs).
  return <Fields key={state.attempt ?? 0} {...props} state={state} formAction={action} pending={pending} />;
}

function Fields({
  initial,
  sites,
  pms,
  clients,
  statuses,
  directorFieldsLocked = false,
  submitLabel,
  cancelHref,
  state,
  formAction,
  pending,
}: ProjectFormProps & { state: ProjectFormState; formAction: (fd: FormData) => void; pending: boolean }) {
  const v = state.values ?? initial;
  const errors = state.errors ?? {};
  const [clientChoice, setClientChoice] = useState(v.clientId);
  const [budget, setBudget] = useState(v.budget);
  const locked = directorFieldsLocked;
  const errorCount = Object.keys(errors).length;

  return (
    <form action={formAction} className="flex max-w-[560px] flex-col gap-4.5" noValidate>
      {(state.formError || errorCount > 0) && (
        <p className="alert alert-error" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {state.formError ?? (errorCount === 1 ? "One field needs fixing." : `${errorCount} fields need fixing.`)}
        </p>
      )}

      <Field id="name" label="Project name" required error={errors.name}>
        <input className="input" id="name" name="name" defaultValue={v.name} placeholder="e.g. Admiralty Way Residence"
          maxLength={120} required {...invalid("name", errors.name)} />
      </Field>

      <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2 sm:gap-3">
        <Field id="siteId" label="Site" required error={errors.siteId}>
          <SelectBox id="siteId" defaultValue={v.siteId} placeholder="Choose a site" options={sites} disabled={locked}
            error={errors.siteId} />
        </Field>
        <Field id="pmId" label="Project manager" required error={errors.pmId}
          help={pms.length <= 1 && !locked ? "Only people with the project manager or director role are listed." : undefined}>
          <SelectBox id="pmId" defaultValue={v.pmId} placeholder="Choose a PM" options={pms} disabled={locked} error={errors.pmId} />
        </Field>
      </div>

      <Field id="clientId" label="Client" error={errors.clientId}>
        <div className="select-wrap">
          <select className="select" id="clientId" name="clientId" value={clientChoice}
            onChange={(e) => setClientChoice(e.target.value)} {...invalid("clientId", errors.clientId)}>
            <option value="">No client yet</option>
            {clients.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
            <option value={NEW_CLIENT}>+ New client…</option>
          </select>
        </div>
      </Field>
      {clientChoice === NEW_CLIENT && (
        <Field id="newClientName" label="New client's name" required error={errors.newClientName}
          help="Their contact details can be added when you raise the first invoice.">
          <input className="input" id="newClientName" name="newClientName" defaultValue={v.newClientName} maxLength={120}
            autoFocus required {...invalid("newClientName", errors.newClientName)} />
        </Field>
      )}

      {/* PMs don't see budgets, so the field is left out of their form; the server keeps the current budget. */}
      {!locked && (
        <Field id="budget" label="Budget (₦)" required error={errors.budget} help={budgetPreview(budget)}>
          <input className="input ds-mono text-lg font-semibold" id="budget" name="budget" inputMode="decimal" value={budget}
            onChange={(e) => setBudget(e.target.value)} placeholder="0.00" required
            {...invalid("budget", errors.budget)} />
        </Field>
      )}

      <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2 sm:gap-3">
        <Field id="startDate" label="Start date" required error={errors.startDate}>
          <input className="input" id="startDate" name="startDate" type="date" defaultValue={v.startDate} required
            {...invalid("startDate", errors.startDate)} />
        </Field>
        <Field id="endDate" label="Planned end date" required error={errors.endDate}>
          <input className="input" id="endDate" name="endDate" type="date" defaultValue={v.endDate} required
            {...invalid("endDate", errors.endDate)} />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2 sm:gap-3">
        <Field id="status" label="Status" required error={errors.status}>
          <SelectBox id="status" defaultValue={v.status} options={statuses} error={errors.status} />
        </Field>
        <Field id="code" label="Project code" error={errors.code}
          help={locked ? undefined : v.code ? undefined : "Leave blank to number it automatically, e.g. LAG-2027-001."}>
          <input className="input ds-mono uppercase" id="code" name="code" defaultValue={v.code} placeholder="Automatic"
            maxLength={24} disabled={locked} autoCapitalize="characters" spellCheck={false} {...invalid("code", errors.code)} />
        </Field>
      </div>

      <Field id="description" label="Description" error={errors.description}>
        <textarea className="textarea" id="description" name="description" defaultValue={v.description} maxLength={5000}
          placeholder="Scope, location and anything the team should know" {...invalid("description", errors.description)} />
      </Field>

      <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row">
        <Link href={cancelHref} className="btn btn-secondary">Cancel</Link>
        <button type="submit" className="btn btn-primary sm:min-w-44" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

function budgetPreview(raw: string): string | undefined {
  if (!raw.trim()) return undefined;
  try {
    return formatNaira(nairaToKobo(raw));
  } catch {
    return undefined; // the server explains what's wrong on submit
  }
}

const invalid = (id: string, error?: string) =>
  error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};

function Field({
  id,
  label,
  required = false,
  help,
  error,
  children,
}: {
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

function SelectBox({
  id,
  defaultValue,
  placeholder,
  options,
  disabled = false,
  error,
}: {
  id: string;
  defaultValue: string;
  placeholder?: string;
  options: Option[];
  disabled?: boolean;
  error?: string;
}) {
  return (
    <div className="select-wrap">
      <select className={`select ${error ? "has-error" : ""}`} id={id} name={id} defaultValue={defaultValue}
        disabled={disabled} required {...invalid(id, error)}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}
