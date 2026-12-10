"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  CloseIcon,
  DashboardIcon,
  FolderIcon,
  InvoiceIcon,
  KeyIcon,
  MenuIcon,
  ReceiptIcon,
  SettingsIcon,
  SignOutIcon,
  TaskIcon,
} from "@/components/icons";
import type { NavIcon, NavItem } from "@/lib/nav";
import { signOut } from "./actions";

const ICONS: Record<NavIcon, React.ComponentType<{ className?: string }>> = {
  dashboard: DashboardIcon,
  projects: FolderIcon,
  tasks: TaskIcon,
  expenses: ReceiptIcon,
  invoices: InvoiceIcon,
  admin: SettingsIcon,
};

// Pages that aren't in the sidebar still get a title in the top bar.
const OTHER_TITLES: Record<string, string> = { "/account/password": "Account" };

type ShellUser ={ name: string; initials: string; role: string };

export function ShellFrame({ user, nav, children }: { user: ShellUser; nav: NavItem[]; children: React.ReactNode }) {
  const pathname = usePathname();
  // The phone menu remembers the page it was opened on, so it closes by itself after navigating.
  const [navOpenOn, setNavOpenOn] = useState<string | null>(null);
  const navOpen = navOpenOn === pathname;
  const setNavOpen = (open: boolean) => setNavOpenOn(open ? pathname : null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const title = nav.find((item) => isActive(item.href))?.label ?? OTHER_TITLES[pathname] ?? "";

  // Close both menus on Escape, and the account menu on an outside click.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNavOpenOn(null);
        setMenuOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, []);

  return (
    <div className="grid min-h-screen lg:grid-cols-[var(--sidebar-w)_1fr]">
      <div className={`scrim ${navOpen ? "is-open" : ""}`} onClick={() => setNavOpen(false)} />

      <aside className={`sidebar ${navOpen ? "is-open" : ""}`} aria-label="Main menu">
        <div className="flex items-start justify-between">
          <Link href="/dashboard" className="flex items-center gap-2.5 px-2.5 pt-1 pb-5">
            <Image src="/logo-mark.png" width={30} height={30} alt="" priority />
            <span>
              <span className="ds-display block text-[15.5px] leading-tight font-semibold">Maple Maven</span>
              <span className="block text-[10.5px] tracking-[0.08em] text-muted uppercase">Operations</span>
            </span>
          </Link>
          <button className="btn-icon lg:hidden" onClick={() => setNavOpen(false)} aria-label="Close menu">
            <CloseIcon />
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto" aria-label="Primary">
          {nav.map((item) => {
            const Icon = ICONS[item.icon];
            if (!item.ready) {
              return (
                <span key={item.href} className="nav-item is-soon" title="Not built yet">
                  <Icon />
                  <span className="flex-1">{item.label}</span>
                  <span className="tag">Soon</span>
                </span>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-item ${isActive(item.href) ? "is-active" : ""}`}
                aria-current={isActive(item.href) ? "page" : undefined}
              >
                <Icon />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-2 flex items-center gap-2.5 border-t border-border p-3 pt-4">
          <div className="avatar">{user.initials}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold">{user.name}</div>
            <div className="truncate text-xs text-muted">{user.role}</div>
          </div>
          <form action={signOut}>
            <button className="btn-icon" aria-label="Sign out" title="Sign out">
              <SignOutIcon className="icon icon-sm" />
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="topbar">
          <button
            className="btn-icon lg:hidden"
            onClick={() => setNavOpen(true)}
            aria-label="Open menu"
            aria-expanded={navOpen}
          >
            <MenuIcon />
          </button>
          <div className="min-w-0 flex-1 truncate text-[16.5px] font-semibold">{title}</div>
          <div className="relative" ref={menuRef}>
            <button
              className="btn-icon"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Account menu"
              aria-expanded={menuOpen}
            >
              <span className="avatar h-8! w-8! text-xs!">{user.initials}</span>
            </button>
            {menuOpen && (
              <div className="menu-panel" role="menu">
                <div className="flex items-center gap-2.5 p-2">
                  <div className="avatar">{user.initials}</div>
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-semibold">{user.name}</div>
                    <div className="truncate text-xs text-muted">{user.role}</div>
                  </div>
                </div>
                <div className="mx-0.5 my-1.5 h-px bg-border" />
                <Link href="/account/password" className="menu-item" role="menuitem" onClick={() => setMenuOpen(false)}>
                  <KeyIcon className="icon icon-sm" />
                  Change password
                </Link>
                <form action={signOut}>
                  <button className="menu-item" role="menuitem">
                    <SignOutIcon className="icon icon-sm" />
                    Sign out
                  </button>
                </form>
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-5 pb-12 lg:px-7 lg:pt-7 lg:pb-14">{children}</main>
      </div>
    </div>
  );
}
