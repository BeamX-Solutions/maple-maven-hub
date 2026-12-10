import "server-only";
import type { User } from "@prisma/client";
import { db } from "@/lib/db";
import { invoiceableProjects } from "./invoice-input";

export async function invoiceFormOptions(user: Pick<User, "id" | "role">) {
  const [projects, clients] = await Promise.all([
    db.project.findMany({
      where: invoiceableProjects(user),
      select: { id: true, code: true, name: true, clientId: true },
      orderBy: { code: "asc" },
    }),
    db.client.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return {
    projects: projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}`, clientId: p.clientId })),
    clients: clients.map((c) => ({ value: c.id, label: c.name })),
  };
}
