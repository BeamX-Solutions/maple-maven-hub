"use client";

import { useState } from "react";
import { CheckIcon } from "@/components/icons";
import type { LinkResult } from "./actions";

/** The one-time link, with Copy and Send on WhatsApp. Shown once: it isn't stored anywhere. */
export function SignInLinkCard({ link, name, phone }: { link: LinkResult; name: string; phone: string | null }) {
  const [copied, setCopied] = useState(false);
  const first = name.trim().split(/\s+/)[0];
  const message =
    link.kind === "invite"
      ? `Hi ${first}, you've been added to the Maple Maven Operations Platform. Open this link to choose your password (it works once, so open it soon):\n${link.url}`
      : `Hi ${first}, here's your link to sign in to the Maple Maven Operations Platform and choose a new password (it works once, so open it soon):\n${link.url}`;
  // wa.me wants the number as digits only, without the +.
  const whatsapp = `https://wa.me/${phone ? phone.replace(/\D/g, "") : ""}?text=${encodeURIComponent(message)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (e.g. not https): the field is selectable, so it can be copied by hand.
    }
  }

  return (
    <div className="rounded-md border border-border bg-surface-2 p-4">
      <p className="mb-1 text-[13.5px] font-semibold">
        {link.kind === "invite" ? "Invite link" : "Sign-in link"} for {name}
      </p>
      <p className="mb-3 text-[12.5px] text-muted">
        Send it to them only. It signs them in once, then they choose a password. It expires after an hour (Supabase&apos;s
        default), and you can create a new one here at any time.
      </p>
      <label className="sr-only" htmlFor="sign-in-link">Sign-in link</label>
      <input id="sign-in-link" className="input ds-mono mb-3 h-10! text-xs" readOnly value={link.url}
        onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <a className="btn btn-primary btn-sm" href={whatsapp} target="_blank" rel="noreferrer">
          Send on WhatsApp
        </a>
        <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>
          {copied ? (
            <>
              <CheckIcon className="icon icon-sm text-green-fg" /> Copied
            </>
          ) : (
            "Copy link"
          )}
        </button>
      </div>
    </div>
  );
}
