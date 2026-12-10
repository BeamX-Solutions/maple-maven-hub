import "server-only";
import { db } from "./db";

// Values accounts and directors confirm, stored in the Setting table so they can change without new code.
// The defaults match prisma/seed.ts and are placeholders until the open questions are answered.

/** Expenses above this (kobo) need a director's sign-off after the PM or accounts approve. */
export async function directorLimitKobo(): Promise<bigint> {
  const row = await db.setting.findUnique({ where: { key: "director_approval_limit_kobo" } });
  try {
    return row ? BigInt(row.value) : 50_000_000n; // ₦500,000
  } catch {
    return 50_000_000n;
  }
}
