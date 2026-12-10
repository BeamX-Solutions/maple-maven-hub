"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AlertIcon, CheckIcon } from "@/components/icons";
import type { UserFormState } from "./actions";
import type { UserFormValues } from "./user-input";
import { SignInLinkCard } from "./sign-in-link";

type RoleOption = { value: string; label: string; help: string };

type Props = {
  action: (prev: UserFormState, formData: FormData) => Promise<UserFormState>;
  initial: UserFormValues;
  roles: RoleOption[];
  /** Set when editing yourself: your own role is fixed. */
  roleLockedReason?: string;
  submitLabel: string;
  cancelHref: string;
};

export function UserForm(props: Props) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(props.action, {});

  if (state.created) {
    const c = state.created;
    return (
      <div className="flex max-w-[560px] flex-col gap-4">
        <p className="alert alert-ok" role="status">
          <CheckIcon className="icon icon-sm mt-0.5" />
          {c.name} has been added. Send them the link below so they can sign in.
        </p>
        {c.link && <SignInLinkCard link={c.link} name={c.name} phone={c.phone} />}
        <div className="flex flex-wrap gap-2.5">
          <Link href="/admin/users" className="btn btn-secondary">Back to people</Link>
          <Link href={`/admin/users/${c.id}`} className="btn btn-ghost">Open {c.name.split(" ")[0]}&apos;s account</Link>
        </div>
      </div>
    );
  }

  return <Fields key={state.attempt ?? 0} {...props} state={state} formAction={action} pending={pending} />;
}

function Fields({
  initial,
  roles,
  roleLockedReason,
  submitLabel,
  cancelHref,
  state,
  formAction,
  pending,
}: Props & { state: UserFormState; formAction: (fd: FormData) => void; pending: boolean }) {
  const v = state.values ?? initial;
  const errors = state.errors ?? {};
  const errorCount = Object.keys(errors).length;

  return (
    <form action={formAction} className="flex max-w-[560px] flex-col gap-4.5" noValidate>
      {state.saved && (
        <p className="alert alert-ok" role="status">
          <CheckIcon className="icon icon-sm mt-0.5" />
          Changes saved.
        </p>
      )}
      {(state.formError || errorCount > 0) && (
        <p className="alert alert-error" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {state.formError ?? (errorCount === 1 ? "One field needs fixing." : `${errorCount} fields need fixing.`)}
        </p>
      )}

      <Field id="name" label="Full name" required error={errors.name}>
        <input className="input" id="name" name="name" defaultValue={v.name} autoComplete="off" maxLength={80} required
          {...invalid("name", errors.name)} />
      </Field>

      <Field id="email" label="Email" required error={errors.email} help="They sign in with this email.">
        <input className="input" id="email" name="email" type="email" defaultValue={v.email} autoComplete="off"
          autoCapitalize="none" spellCheck={false} required {...invalid("email", errors.email)} />
      </Field>

      <Field id="phone" label="WhatsApp number" error={errors.phone}
        help="Optional for now. Needed for WhatsApp notifications, e.g. 0803 123 4567.">
        <input className="input" id="phone" name="phone" type="tel" inputMode="tel" defaultValue={v.phone} autoComplete="off"
          {...invalid("phone", errors.phone)} />
      </Field>

      <fieldset aria-describedby={errors.role ? "role-error" : undefined}>
        <legend className="field-label">
          Role<span className="req" aria-hidden="true">*</span>
        </legend>
        {roleLockedReason && <input type="hidden" name="role" value={v.role} />}
        <div className="flex flex-col gap-2">
          {roles.map((r) => (
            <label key={r.value}
              className={`flex cursor-pointer items-start gap-3 rounded-md border bg-surface p-3 has-checked:border-accent-strong has-checked:bg-accent-soft has-disabled:cursor-not-allowed has-disabled:opacity-60 ${
                errors.role ? "border-red-fg" : "border-border"
              }`}>
              <input type="radio" name="role" value={r.value} defaultChecked={v.role === r.value}
                disabled={!!roleLockedReason} className="mt-1 accent-(--color-accent-strong)" required />
              <span>
                <span className="block text-sm font-semibold">{r.label}</span>
                <span className="block text-[12.5px] text-muted">{r.help}</span>
              </span>
            </label>
          ))}
        </div>
        {errors.role ? (
          <p className="field-error" id="role-error">
            <AlertIcon className="icon icon-sm" />
            {errors.role}
          </p>
        ) : (
          roleLockedReason && <p className="field-help">{roleLockedReason}</p>
        )}
      </fieldset>

      <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row">
        <Link href={cancelHref} className="btn btn-secondary">Cancel</Link>
        <button type="submit" className="btn btn-primary sm:min-w-44" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

const invalid = (id: string, error?: string) =>
  error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};

function Field({ id, label, required = false, help, error, children }: {
  id: string; label: string; required?: boolean; help?: string; error?: string; children: React.ReactNode;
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
