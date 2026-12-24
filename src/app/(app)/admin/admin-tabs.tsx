import Link from "next/link";

const TABS = [
  { href: "/admin/users", label: "People" },
  { href: "/admin/invoices", label: "Invoices" },
  { href: "/admin/notifications", label: "Notifications" },
] as const;

export function AdminTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav className="tabs mb-5" aria-label="Admin sections">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className="tab-btn" aria-current={t.href === current ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
