import type { Metadata } from "next";
import Image from "next/image";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  link: "That link has expired or was already used. Request a new one below.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  const notice = typeof error === "string" ? NOTICES[error] : undefined;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-[392px]">
        <div className="card px-7 py-8">
          <Image
            src="/logo.png"
            width={72}
            height={69}
            alt="Maple Maven Designs"
            priority
            className="mx-auto mb-4.5 h-[69px] w-[72px] object-contain"
          />
          <div className="mb-7 text-center">
            <h1 className="ds-display mb-1 text-[21px]">Sign in</h1>
            <p className="text-[13.5px] text-muted">Maple Maven Operations Platform</p>
          </div>
          <LoginForm notice={notice} />
          <p className="mt-5.5 text-center text-[12.5px] text-muted">
            No sign-up: a director creates your account and sends you a link to set your password.
          </p>
        </div>
      </div>
    </main>
  );
}
