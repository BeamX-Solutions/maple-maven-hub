import type { Metadata } from "next";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Change password" };

export default function ChangePasswordPage() {
  return (
    <div className="max-w-md">
      <h1 className="mb-1 text-[21px]">Change password</h1>
      <p className="mb-6 text-sm text-muted">Use at least 8 characters. You stay signed in on this device.</p>
      <div className="card">
        <PasswordForm />
      </div>
    </div>
  );
}
