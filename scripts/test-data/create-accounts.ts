// Creates the four test people (one per role) with password logins and saves the passwords to .accounts.tsv.
// People who already exist are left alone. A login left behind without its person gets a new password.
//   npm run testdata:accounts
import crypto from "node:crypto";
import fs from "node:fs";
import type { Role } from "@prisma/client";
import { ACCOUNTS_FILE, TEST_PEOPLE, authAdmin, db, readAccounts, run, writeAccounts } from "./shared";

run(async () => {
  const admin = authAdmin();
  const accounts = fs.existsSync(ACCOUNTS_FILE) ? readAccounts() : new Map<Role, { email: string; password: string }>();

  for (const { role, name, email } of TEST_PEOPLE) {
    if (await db.user.findUnique({ where: { email } })) {
      console.log(`${role}: ${email} already exists, unchanged`);
      continue;
    }
    const password = "Mmd-" + crypto.randomBytes(9).toString("base64url");
    let { data, error } = await admin.createUser({ email, password, email_confirm: true });
    if (error) {
      // The login survived an earlier clean-up without --users: reuse it with a new password.
      const { data: list } = await admin.listUsers({ perPage: 1000 });
      const existing = list?.users.find((u) => u.email === email);
      if (!existing) throw new Error(`${email}: ${error.message}`);
      ({ data, error } = await admin.updateUserById(existing.id, { password, email_confirm: true, ban_duration: "none" }));
      if (error) throw new Error(`${email}: ${error.message}`);
    }
    await db.user.create({ data: { authUserId: data.user!.id, name, email, role } });
    accounts.set(role, { email, password });
    console.log(`${role}: ${email}  password ${password}`);
  }

  writeAccounts(accounts);
  console.log(`Passwords saved in ${ACCOUNTS_FILE}`);
});
