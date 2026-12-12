// Removes the TEST project and everything under it, and the TEST client. With --users it also deletes the
// @example.com test people and their Supabase logins. Photos or receipts uploaded while testing stay in Storage.
// Run before launch, and before switching email on (the daily jobs would otherwise mail the test addresses).
//   npm run testdata:remove            (project only)
//   npm run testdata:remove -- --users (project and people)
import fs from "node:fs";
import { ACCOUNTS_FILE, TEST_CLIENT_NAME, TEST_EMAIL_DOMAIN, TEST_PROJECT_CODE, authAdmin, db, run } from "./shared";

run(async () => {
  const project = await db.project.findUnique({ where: { code: TEST_PROJECT_CODE } });
  if (project) {
    await db.$transaction(
      async (tx) => {
        await tx.payment.deleteMany({ where: { invoice: { projectId: project.id } } });
        await tx.invoice.deleteMany({ where: { projectId: project.id } });
        await tx.expense.deleteMany({ where: { projectId: project.id } });
        await tx.task.deleteMany({ where: { projectId: project.id } });
        await tx.project.delete({ where: { id: project.id } });
        await tx.client.deleteMany({ where: { name: TEST_CLIENT_NAME, projects: { none: {} }, invoices: { none: {} } } });
      },
      { timeout: 120_000, maxWait: 20_000 },
    );
    console.log(`Removed ${TEST_PROJECT_CODE} and its data.`);
  } else {
    console.log(`No ${TEST_PROJECT_CODE} project.`);
  }

  if (!process.argv.includes("--users")) return;
  const admin = authAdmin();
  for (const user of await db.user.findMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } })) {
    await db.notification.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
    if (user.authUserId) await admin.deleteUser(user.authUserId);
    console.log(`Deleted ${user.email}`);
  }
  fs.rmSync(ACCOUNTS_FILE, { force: true });
});
