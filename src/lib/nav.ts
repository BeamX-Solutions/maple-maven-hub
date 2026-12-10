import type { Role } from "@prisma/client";

export type NavIcon = "dashboard" | "projects" | "tasks" | "expenses" | "invoices" | "admin";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  roles: Role[];
  /** false until the screen is built: shown greyed out with a "Soon" tag. */
  ready: boolean;
};

const ALL: Role[] = ["DIRECTOR", "PROJECT_MANAGER", "SITE_STAFF", "ACCOUNTS"];

// Each role sees only its own items (brief: site staff see My tasks and Expenses).
// Hiding an item is not access control: every page also checks the role on the server.
export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", roles: ALL, ready: true },
  { href: "/projects", label: "Projects", icon: "projects", roles: ["DIRECTOR", "PROJECT_MANAGER", "ACCOUNTS"], ready: true },
  { href: "/tasks", label: "My tasks", icon: "tasks", roles: ALL, ready: false },
  { href: "/expenses", label: "Expenses", icon: "expenses", roles: ALL, ready: false },
  { href: "/invoices", label: "Invoices", icon: "invoices", roles: ["DIRECTOR", "PROJECT_MANAGER", "ACCOUNTS"], ready: false },
  { href: "/admin", label: "Admin", icon: "admin", roles: ["DIRECTOR"], ready: false },
];

export function navFor(role: Role): NavItem[] {
  return NAV.filter((item) => item.roles.includes(role));
}

/** Who the user covers, shown under their name: "Director · All sites". */
export function scopeLabel(role: Role): string {
  switch (role) {
    case "DIRECTOR":
    case "ACCOUNTS":
      return "All sites";
    case "PROJECT_MANAGER":
      return "Your projects";
    case "SITE_STAFF":
      return "Your tasks";
  }
}
