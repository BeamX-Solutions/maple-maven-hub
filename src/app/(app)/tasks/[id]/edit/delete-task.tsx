"use client";

import { useFormStatus } from "react-dom";

export function DeleteTaskButton({ action, title }: { action: () => Promise<void>; title: string }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Delete the task “${title}” with its comments and photos?`)) e.preventDefault();
      }}
    >
      <Submit />
    </form>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-danger btn-sm" disabled={pending}>
      {pending ? "Deleting…" : "Delete task"}
    </button>
  );
}
