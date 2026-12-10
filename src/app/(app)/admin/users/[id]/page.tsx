import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { lastSignIns } from "@/lib/sign-in-links";
import { AccountPanel } from "../account-panel";
import { accountStatus } from "../account-status";
import { updateUser } from "../actions";
import { ROLE_OPTIONS } from "../roles";
import { UserForm } from "../user-form";

export const metadata: Metadata = { title: "Person" };

export default async function PersonPage(props: PageProps<"/admin/users/[id]">) {
  const me = await requireUser(["DIRECTOR"]);
  const { id } = await props.params;
  const [user, signIns] = await Promise.all([db.user.findUnique({ where: { id } }), lastSignIns()]);
  if (!user) notFound();

  const status = accountStatus(user, signIns);
  const lastSeen = user.authUserId ? signIns?.get(user.authUserId) : null;
  const isSelf = user.id === me.id;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/admin/users" className="hover:underline">People</Link> / {user.name}
      </nav>
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <h1 className="text-[21px]">{user.name}</h1>
        <StatusBadge meta={status} />
      </div>
      <p className="mb-6 text-sm text-muted">
        Added {formatDate(user.createdAt)}
        {lastSeen ? ` · last signed in ${formatDate(new Date(lastSeen))}` : ""}
      </p>

      <div className="flex flex-col gap-8">
        <UserForm
          action={updateUser.bind(null, user.id)}
          initial={{ name: user.name, email: user.email, phone: user.phone ?? "", role: user.role }}
          roles={ROLE_OPTIONS}
          roleLockedReason={isSelf ? "You can't change your own role. Another director can." : undefined}
          submitLabel="Save changes"
          cancelHref="/admin/users"
        />
        <AccountPanel
          userId={user.id}
          name={user.name}
          phone={user.phone}
          active={user.active}
          neverSignedIn={status.neverSignedIn}
          isSelf={isSelf}
        />
      </div>
    </>
  );
}
