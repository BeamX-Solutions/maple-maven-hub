"use client";

import { useActionState } from "react";
import { AlertIcon, CheckIcon } from "@/components/icons";
import { createLinkForUser, setUserActive, type AccountState } from "./actions";
import { SignInLinkCard } from "./sign-in-link";

/** Sign-in link, deactivate and reactivate, for one person. */
export function AccountPanel({
  userId,
  name,
  phone,
  active,
  neverSignedIn,
  isSelf,
}: {
  userId: string;
  name: string;
  phone: string | null;
  active: boolean;
  neverSignedIn: boolean;
  isSelf: boolean;
}) {
  const [linkState, linkAction, linkPending] = useActionState<AccountState>(createLinkForUser.bind(null, userId), {});
  const [activeState, activeAction, activePending] = useActionState<AccountState>(setUserActive.bind(null, userId, !active), {});

  return (
    <section className="card flex max-w-[560px] flex-col gap-4" aria-labelledby="account-heading">
      <h2 id="account-heading" className="text-[15.5px]">Sign-in</h2>

      {active ? (
        <>
          <p className="text-sm text-muted">
            {neverSignedIn
              ? `${name} hasn't signed in yet. If their invite link expired or got lost, create a new one.`
              : `If ${name} is locked out or forgot their password, create a link that signs them in to choose a new one.`}
          </p>
          {linkState.error && <Alert tone="error">{linkState.error}</Alert>}
          {linkState.link ? (
            <SignInLinkCard link={linkState.link} name={name} phone={phone} />
          ) : (
            <form action={linkAction}>
              <button type="submit" className="btn btn-secondary btn-sm" disabled={linkPending}>
                {linkPending ? "Creating…" : neverSignedIn ? "Create new invite link" : "Create sign-in link"}
              </button>
            </form>
          )}
        </>
      ) : (
        <p className="text-sm text-muted">{name}&apos;s account is deactivated. They can&apos;t sign in.</p>
      )}

      {!isSelf && (
        <div className="border-t border-border pt-4">
          {activeState.error && <Alert tone="error">{activeState.error}</Alert>}
          {activeState.message && <Alert tone="ok">{activeState.message}</Alert>}
          <form
            action={activeAction}
            onSubmit={(e) => {
              if (active && !confirm(`Deactivate ${name}? They won't be able to sign in until a director reactivates them.`)) {
                e.preventDefault();
              }
            }}
            className="mt-3 first:mt-0"
          >
            <button type="submit" className={`btn btn-sm ${active ? "btn-danger" : "btn-primary"}`} disabled={activePending}>
              {activePending ? "Saving…" : active ? "Deactivate account" : "Reactivate account"}
            </button>
            <p className="field-help">
              {active
                ? "Their history (tasks, expenses, approvals) stays. Nothing is deleted."
                : "They can sign in again with their old password, or with a new sign-in link."}
            </p>
          </form>
        </div>
      )}
    </section>
  );
}

function Alert({ tone, children }: { tone: "ok" | "error"; children: React.ReactNode }) {
  return (
    <p className={`alert ${tone === "ok" ? "alert-ok" : "alert-error"}`} role={tone === "ok" ? "status" : "alert"}>
      {tone === "ok" ? <CheckIcon className="icon icon-sm mt-0.5" /> : <AlertIcon className="icon icon-sm mt-0.5" />}
      {children}
    </p>
  );
}
