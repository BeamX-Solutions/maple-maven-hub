import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { acceptLink } from "./actions";

export const metadata: Metadata = { title: "Set up your account" };

// Lands here from a sign-in link a director shared. The token is only used when the person taps the button:
// WhatsApp and email scanners open links to build previews, and a plain GET would use up the one-time token.
export default async function AcceptPage({ searchParams }: PageProps<"/auth/accept">) {
  const params = await searchParams;
  const tokenHash = typeof params.token_hash === "string" ? params.token_hash : "";
  const type = params.type === "invite" || params.type === "recovery" ? params.type : null;
  const isInvite = type === "invite";

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-[392px]">
        <div className="card px-7 py-8 text-center">
          <Image src="/logo.png" width={72} height={69} alt="Maple Maven Designs" priority
            className="mx-auto mb-4.5 h-[69px] w-[72px] object-contain" />
          {tokenHash && type ? (
            <>
              <h1 className="ds-display mb-1 text-[21px]">{isInvite ? "Welcome" : "Choose a new password"}</h1>
              <p className="mb-7 text-[13.5px] text-muted">
                {isInvite
                  ? "You've been added to the Maple Maven Operations Platform. Continue to choose your password."
                  : "Continue to sign in and choose a new password."}
              </p>
              <form action={acceptLink}>
                <input type="hidden" name="token_hash" value={tokenHash} />
                <input type="hidden" name="type" value={type} />
                <button type="submit" className="btn btn-primary btn-block">
                  Continue
                </button>
              </form>
              <p className="mt-5.5 text-[12.5px] text-muted">
                This link works once. If it has expired,{" "}
                {isInvite ? "ask a director for a new one." : "ask for a new one from the sign-in page, or ask a director."}
              </p>
            </>
          ) : (
            <>
              <h1 className="ds-display mb-1 text-[21px]">This link is incomplete</h1>
              <p className="mb-7 text-[13.5px] text-muted">Open the whole link you were sent, or ask a director for a new one.</p>
              <Link href="/login" className="btn btn-secondary btn-block">
                Go to sign in
              </Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
