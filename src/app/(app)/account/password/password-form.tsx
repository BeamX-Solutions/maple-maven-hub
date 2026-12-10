"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AlertIcon, CheckIcon } from "@/components/icons";
import { changePassword, type PasswordState } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, {});

  if (state.ok) {
    return (
      <div className="flex flex-col gap-4">
        <p className="alert alert-ok" role="status">
          <CheckIcon className="icon icon-sm mt-0.5" />
          Password changed. Use the new one next time you sign in.
        </p>
        <Link href="/dashboard" className="btn btn-primary self-start">
          Go to dashboard
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && (
        <p className="alert alert-error" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {state.error}
        </p>
      )}
      <div>
        <label className="field-label" htmlFor="password">
          New password
        </label>
        <input className="input" type="password" id="password" name="password" autoComplete="new-password" minLength={8} required />
      </div>
      <div>
        <label className="field-label" htmlFor="confirm">
          Type it again
        </label>
        <input className="input" type="password" id="confirm" name="confirm" autoComplete="new-password" minLength={8} required />
      </div>
      <button type="submit" className="btn btn-primary self-start" disabled={pending}>
        {pending ? "Saving…" : "Save password"}
      </button>
    </form>
  );
}
