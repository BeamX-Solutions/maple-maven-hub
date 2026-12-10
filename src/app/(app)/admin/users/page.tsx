import type { Metadata } from "next";
import Link from "next/link";
import type { User } from "@prisma/client";
import { AlertIcon, PlusIcon, UserIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { initials, ROLE_LABEL } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { lastSignIns } from "@/lib/sign-in-links";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { AdminTabs } from "../admin-tabs";
import { accountStatus } from "./account-status";

export const metadata: Metadata = { title: "People" };

// Columns: person, role, WhatsApp, status.
const COLS = { "--dt-cols": "2.2fr 1fr 1.1fr 0.8fr" } as React.CSSProperties;
const ROLE_ORDER: User["role"][] = ["DIRECTOR", "PROJECT_MANAGER", "ACCOUNTS", "SITE_STAFF"];

export default async function PeoplePage() {
  const me = await requireUser(["DIRECTOR"]); // can.manageUsers
  const [users, signIns] = await Promise.all([db.user.findMany({ orderBy: { name: "asc" } }), lastSignIns()]);
  const hasAdminKey = supabaseAdmin() !== null;

  // Active people first, grouped by role; deactivated at the bottom.
  const sorted = [...users].sort(
    (a, b) => Number(b.active) - Number(a.active) || ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role),
  );
  const activeCount = users.filter((u) => u.active).length;

  return (
    <>
      <AdminTabs current="/admin/users" />
      <div className="mb-4.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h1 className="text-[19px]">People</h1>
          <span className="text-[13px] text-muted">{activeCount === 1 ? "1 active account" : `${activeCount} active accounts`}</span>
        </div>
        {hasAdminKey && (
          <Link href="/admin/users/new" className="btn btn-primary btn-sm">
            <PlusIcon className="icon icon-sm" />
            Add person
          </Link>
        )}
      </div>

      {!hasAdminKey && (
        <div className="alert alert-error mb-5" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          <span>
            Adding people needs the Supabase secret key. In Supabase, open <strong>Project Settings → API Keys</strong>, copy the
            secret (service_role) key, paste it into <code>.env</code> as <code>SUPABASE_SERVICE_ROLE_KEY</code>, then restart
            the app.
          </span>
        </div>
      )}

      <div style={COLS}>
        <div className="dt-head" aria-hidden="true">
          <span>Person</span>
          <span>Role</span>
          <span>WhatsApp</span>
          <span>Status</span>
        </div>
        <ul className="flex flex-col gap-2.5 min-[900px]:gap-1.5">
          {sorted.map((u) => (
            <li key={u.id}>
              <Link href={`/admin/users/${u.id}`} className={`dt-row card-interactive ${u.active ? "" : "opacity-70"}`}>
                <span className="dt-cell gap-3">
                  <span className="avatar">{initials(u.name)}</span>
                  <span className="flex min-w-0 flex-col">
                    <strong className="truncate text-sm">
                      {u.name}
                      {u.id === me.id && <span className="font-normal text-muted"> (you)</span>}
                    </strong>
                    <span className="truncate text-xs text-muted">{u.email}</span>
                  </span>
                </span>
                <Cell label="Role">{ROLE_LABEL[u.role]}</Cell>
                <Cell label="WhatsApp">
                  {u.phone ? <span className="ds-mono text-[13px]">{formatPhone(u.phone)}</span> : <span className="text-muted">Not set</span>}
                </Cell>
                <Cell label="Status">
                  <StatusBadge meta={accountStatus(u, signIns)} />
                </Cell>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {users.length === 1 && (
        <div className="card empty-state mt-5">
          <UserIcon className="icon icon-lg mx-auto mb-3" />
          <h3>Only you so far</h3>
          <p className="text-sm">Add project managers, site staff and accounts so you can assign projects and tasks to them.</p>
        </div>
      )}
    </>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="dt-cell text-sm">
      <span className="dt-cell-label">{label}</span>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
