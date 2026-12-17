// Removes the TEST project, the DEMO- sample projects and everything under them, and their clients (any client
// with an @example.com address, or the TEST client, once it has no projects or invoices). With --users it also
// deletes the @example.com people (test logins and sample colleagues) and their Supabase logins. Photos or
// receipts uploaded while testing stay in Storage.
// Run before launch, and before switching email on (the daily jobs would otherwise mail the test addresses).
//   npm run testdata:remove            (projects only)
//   npm run testdata:remove -- --users (projects and people)
import fs from "node:fs";
import { ACCOUNTS_FILE, DEMO_CODE_PREFIX, TEST_CLIENT_NAME, TEST_EMAIL_DOMAIN, TEST_PROJECT_CODE, authAdmin, db, run } from "./shared";

run(async () => {
  const projects = await db.project.findMany({
    where: { OR: [{ code: TEST_PROJECT_CODE }, { code: { startsWith: DEMO_CODE_PREFIX } }] },
    select: { id: true, code: true },
  });
  if (projects.length) {
    const ids = projects.map((p) => p.id);
    await db.$transaction(
      async (tx) => {
        await tx.payment.deleteMany({ where: { invoice: { projectId: { in: ids } } } });
        await tx.invoice.deleteMany({ where: { projectId: { in: ids } } });
        await tx.expense.deleteMany({ where: { projectId: { in: ids } } });
        await tx.task.deleteMany({ where: { projectId: { in: ids } } });
        await tx.project.deleteMany({ where: { id: { in: ids } } });
        await tx.client.deleteMany({
          where: {
            OR: [{ name: TEST_CLIENT_NAME }, { email: { endsWith: TEST_EMAIL_DOMAIN } }, { email: { endsWith: ".example.com" } }],
            projects: { none: {} },
            invoices: { none: {} },
          },
        });
      },
      { timeout: 120_000, maxWait: 20_000 },
    );
    console.log(`Removed ${projects.map((p) => p.code).join(", ")} and their data.`);
  } else {
    console.log("No test or demo projects.");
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
