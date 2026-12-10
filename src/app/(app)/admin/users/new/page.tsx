import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createUser } from "../actions";
import { ROLE_OPTIONS } from "../roles";
import { UserForm } from "../user-form";

export const metadata: Metadata = { title: "Add person" };

export default async function AddPersonPage() {
  await requireUser(["DIRECTOR"]);
  if (!supabaseAdmin()) redirect("/admin/users"); // the list explains how to add the key

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/admin/users" className="hover:underline">People</Link> / Add
      </nav>
      <h1 className="mb-1 text-[21px]">Add person</h1>
      <p className="mb-6 max-w-[560px] text-sm text-muted">
        You&apos;ll get a one-time link to send them on WhatsApp. They open it, choose a password, and they&apos;re in.
      </p>
      <UserForm
        action={createUser}
        initial={{ name: "", email: "", phone: "", role: "" }}
        roles={ROLE_OPTIONS}
        submitLabel="Add and create link"
        cancelHref="/admin/users"
      />
    </>
  );
}
