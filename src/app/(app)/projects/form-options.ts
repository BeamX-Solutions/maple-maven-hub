import "server-only";
import { db } from "@/lib/db";
import { PROJECT_STATUS } from "@/lib/format";

/** Dropdown choices for the project form. Sites, PMs and clients aren't secret to the roles who can open it. */
export async function projectFormOptions() {
  const [sites, pms, clients] = await Promise.all([
    db.site.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.user.findMany({
      where: { active: true, role: { in: ["PROJECT_MANAGER", "DIRECTOR"] } },
      select: { id: true, name: true, role: true },
      orderBy: [{ role: "desc" }, { name: "asc" }], // PROJECT_MANAGER sorts before DIRECTOR
    }),
    db.client.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return {
    sites: sites.map((s) => ({ value: s.id, label: s.name })),
    pms: pms.map((u) => ({ value: u.id, label: u.role === "DIRECTOR" ? `${u.name} (director)` : u.name })),
    clients: clients.map((c) => ({ value: c.id, label: c.name })),
    statuses: Object.entries(PROJECT_STATUS).map(([value, meta]) => ({ value, label: meta.label })),
  };
}
