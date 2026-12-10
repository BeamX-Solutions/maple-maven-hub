import { redirect } from "next/navigation";

// Admin holds People for now; sites, expense categories and settings will sit beside it.
export default function AdminPage() {
  redirect("/admin/users");
}
