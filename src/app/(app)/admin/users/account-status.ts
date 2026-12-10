import type { User } from "@prisma/client";
import type { BadgeTone } from "@/lib/format";

/** Deactivated, Invited (has never signed in) or Active. Without the admin key we can't tell invited from active. */
export function accountStatus(
  user: Pick<User, "active" | "authUserId">,
  signIns: Map<string, string | null> | null,
): { label: string; tone: BadgeTone; neverSignedIn: boolean } {
  if (!user.active) return { label: "Deactivated", tone: "grey", neverSignedIn: false };
  if (signIns && (!user.authUserId || !signIns.get(user.authUserId))) return { label: "Invited", tone: "amber", neverSignedIn: true };
  return { label: "Active", tone: "green", neverSignedIn: false };
}
