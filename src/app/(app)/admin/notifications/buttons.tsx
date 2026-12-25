"use client";

import { startTransition, useActionState } from "react";
import { AlertIcon, CheckIcon } from "@/components/icons";
import { runJob, sendTest, type AdminActionState } from "./actions";

export function TestButton() {
  const [state, run, pending] = useActionState<AdminActionState, void>(() => sendTest(), {});
  return (
    <div className="flex flex-col gap-3">
      <Result state={state} />
      <div>
        <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => startTransition(() => run())}>
          {pending ? "Sending…" : "Send me a test"}
        </button>
      </div>
    </div>
  );
}

export function RunJobButton({ job, label, confirmText }: { job: "daily" | "weekly"; label: string; confirmText: string }) {
  const [state, run, pending] = useActionState<AdminActionState, void>(() => runJob(job), {});
  return (
    <div className="flex flex-col gap-2">
      <div>
        <button type="button" className="btn btn-secondary btn-sm" disabled={pending}
          onClick={() => {
            if (confirm(confirmText)) startTransition(() => run());
          }}>
          {pending ? "Running…" : label}
        </button>
      </div>
      <Result state={state} />
    </div>
  );
}

function Result({ state }: { state: AdminActionState }) {
  if (state.ok) return <p className="alert alert-ok" role="status"><CheckIcon className="icon icon-sm mt-0.5" />{state.ok}</p>;
  if (state.warn) {
    return (
      <p className="flex items-start gap-2.5 rounded-md bg-amber-bg px-3.5 py-3 text-[13.5px] font-semibold text-amber-fg" role="status">
        <AlertIcon className="icon icon-sm mt-0.5" />
        {state.warn}
      </p>
    );
  }
  if (state.error) return <p className="alert alert-error" role="alert"><AlertIcon className="icon icon-sm mt-0.5" />{state.error}</p>;
  return null;
}
