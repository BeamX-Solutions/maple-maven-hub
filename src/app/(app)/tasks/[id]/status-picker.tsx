"use client";

import type { TaskStatus } from "@prisma/client";
import { useFormStatus } from "react-dom";
import { TASK_STATUS, type BadgeTone } from "@/lib/format";
import { setTaskStatus } from "../actions";

const ORDER: TaskStatus[] = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"];

// Full class names, so Tailwind can see them (it doesn't read classes built at runtime).
const PRESSED: Record<BadgeTone, string> = {
  grey: "bg-grey-bg text-grey-fg",
  blue: "bg-blue-bg text-blue-fg",
  amber: "bg-amber-bg text-amber-fg",
  red: "bg-red-bg text-red-fg",
  green: "bg-green-bg text-green-fg",
};
const DOT: Record<BadgeTone, string> = {
  grey: "bg-grey-fg",
  blue: "bg-blue-fg",
  amber: "bg-amber-fg",
  red: "bg-red-fg",
  green: "bg-green-fg",
};

/** Four buttons, one per status; the current one is pressed. Big enough to tap on site. */
export function StatusPicker({ taskId, status }: { taskId: string; status: TaskStatus }) {
  return (
    <div role="group" aria-label="Task status" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {ORDER.map((s) => (
        <form key={s} action={setTaskStatus.bind(null, taskId, s)}>
          <StatusButton status={s} current={s === status} />
        </form>
      ))}
    </div>
  );
}

function StatusButton({ status, current }: { status: TaskStatus; current: boolean }) {
  const { pending } = useFormStatus();
  const meta = TASK_STATUS[status];
  return (
    <button
      type="submit"
      aria-pressed={current}
      disabled={current || pending}
      className={`flex h-11 w-full items-center justify-center gap-2 rounded-md border text-[13.5px] font-semibold transition-colors ${
        current ? `${PRESSED[meta.tone]} border-current` : "border-border bg-surface text-muted hover:border-fg hover:text-fg"
      } disabled:cursor-default`}
    >
      <span className={`h-2 w-2 rounded-full ${current ? "bg-current" : DOT[meta.tone]}`} aria-hidden="true" />
      {pending ? "Saving…" : meta.label}
    </button>
  );
}
