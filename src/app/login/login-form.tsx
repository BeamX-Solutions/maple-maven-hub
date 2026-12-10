"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertIcon, CheckIcon, CloseIcon, EyeIcon, EyeOffIcon } from "@/components/icons";
import { requestPasswordReset, signIn, type ResetState, type SignInState } from "./actions";

export function LoginForm({ notice }: { notice?: string }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  const [showPassword, setShowPassword] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  return (
    <>
      <form action={action} className="flex flex-col gap-4">
        {(state.error || notice) && (
          <p className="alert alert-error" role="alert">
            <AlertIcon className="icon icon-sm mt-0.5" />
            {state.error ?? notice}
          </p>
        )}

        <div>
          <label className="field-label" htmlFor="email">
            Email<span className="req">*</span>
          </label>
          <input
            className="input"
            type="email"
            id="email"
            name="email"
            autoComplete="username"
            placeholder="you@maplemaven.com"
            defaultValue={state.email}
            required
          />
        </div>

        <div>
          <label className="field-label" htmlFor="password">
            Password<span className="req">*</span>
          </label>
          <div className="relative">
            <input
              className="input pr-11"
              type={showPassword ? "text" : "password"}
              id="password"
              name="password"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              className="input-suffix-btn"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOffIcon className="icon icon-sm" /> : <EyeIcon className="icon icon-sm" />}
            </button>
          </div>
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              className="text-[13px] font-semibold text-accent-strong hover:underline"
              onClick={() => setForgotOpen(true)}
            >
              Forgot password?
            </button>
          </div>
        </div>

        <button type="submit" className="btn btn-primary btn-block" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>

      {forgotOpen && <ForgotPasswordDialog onClose={() => setForgotOpen(false)} />}
    </>
  );
}

function ForgotPasswordDialog({ onClose }: { onClose: () => void }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(requestPasswordReset, {});
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="forgot-title">
        <div className="mb-3.5 flex items-start justify-between">
          <h2 id="forgot-title" className="text-[16.5px]">
            Reset your password
          </h2>
          <button className="btn-icon -mt-2 -mr-2" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>

        {state.sent ? (
          <div className="flex flex-col gap-3.5 text-center">
            <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-green-bg text-green-fg">
              <CheckIcon />
            </div>
            <p className="text-sm">Check your email. If that address has an account, a reset link is on its way.</p>
            <button className="btn btn-secondary btn-block" onClick={onClose}>
              Done
            </button>
          </div>
        ) : (
          <form action={action} className="flex flex-col gap-3.5">
            <div>
              <label className="field-label" htmlFor="forgot-email">
                Work email
              </label>
              <input
                ref={inputRef}
                className={`input ${state.error ? "has-error" : ""}`}
                type="email"
                id="forgot-email"
                name="email"
                autoComplete="username"
                placeholder="you@maplemaven.com"
                required
              />
              {state.error ? (
                <p className="field-error">
                  <AlertIcon className="icon icon-sm" />
                  {state.error}
                </p>
              ) : (
                <p className="field-help">We&apos;ll email a reset link if an account exists.</p>
              )}
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={pending}>
              {pending ? "Sending…" : "Send reset link"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
