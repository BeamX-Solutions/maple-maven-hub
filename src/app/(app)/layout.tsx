import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { initials, ROLE_LABEL } from "@/lib/format";
import { navFor, scopeLabel } from "@/lib/nav";
import { ShellFrame } from "./shell-frame";

// Every signed-in screen sits inside this shell: sidebar (off-canvas on phones), top bar, content.
// Reading the session is request-time data, so it streams in behind a Suspense boundary (Cache Components).
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <ShellFrame
      user={{ name: user.name, initials: initials(user.name), role: `${ROLE_LABEL[user.role]} · ${scopeLabel(user.role)}` }}
      nav={navFor(user.role)}
    >
      {children}
    </ShellFrame>
  );
}

function ShellFallback() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[var(--sidebar-w)_1fr]">
      <div className="hidden border-r border-border bg-surface lg:block" />
      <div className="p-7">
        <div className="skeleton mb-6 h-6 w-48" />
        <div className="skeleton h-40 w-full" />
      </div>
    </div>
  );
}
