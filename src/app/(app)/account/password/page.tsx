import type { Metadata } from "next";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Change password" };

export default async function ChangePasswordPage({ searchParams }: PageProps<"/account/password">) {
  // ?welcome=1: arrived from an invite link, so this is their first password, not a change.
  const welcome = (await searchParams).welcome === "1";
  return (
    <div className="max-w-md">
      <h1 className="mb-1 text-[21px]">{welcome ? "Choose your password" : "Change password"}</h1>
      <p className="mb-6 text-sm text-muted">
        {welcome
          ? "You're signed in. Choose a password of at least 8 characters to use next time."
          : "Use at least 8 characters. You stay signed in on this device."}
      </p>
      <div className="card">
        <PasswordForm />
      </div>
    </div>
  );
}
