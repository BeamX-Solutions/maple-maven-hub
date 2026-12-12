// Adds one TEST project run by the test PM, with something to see for every role: phases and milestones, tasks
// (overdue, due today, due tomorrow, blocked, done), expenses at every approval stage (one above the director
// limit), a draft invoice, an overdue part-paid one and one not yet due. Does nothing if it already exists.
// Issued test invoices are numbered TEST-2026-000x, so the real MMD-2026-0001 sequence is untouched.
//   npm run testdata:seed
import type { ExpenseStatus, Role, TaskStatus, User } from "@prisma/client";
import { TEST_CLIENT_NAME, TEST_EMAIL_DOMAIN, TEST_PROJECT_CODE, db, lagosDay as day, naira, run } from "./shared";

run(async () => {
  if (await db.project.findUnique({ where: { code: TEST_PROJECT_CODE } })) {
    console.log(`${TEST_PROJECT_CODE} already exists; nothing done.`);
    return;
  }
  const people = await db.user.findMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
  const byRole = (role: Role) => {
    const u = people.find((p) => p.role === role);
    if (!u) throw new Error(`No test ${role}. Run npm run testdata:accounts first.`);
    return u;
  };
  const [pm, staff, accounts] = [byRole("PROJECT_MANAGER"), byRole("SITE_STAFF"), byRole("ACCOUNTS")];
  byRole("DIRECTOR");

  const site = await db.site.findFirstOrThrow({ where: { active: true }, orderBy: { name: "asc" } });
  const categories = await db.expenseCategory.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  if (!categories.length) throw new Error("No active expense categories.");
  const category = (i: number) => categories[i % categories.length].id;
  const vatRateBp = Number((await db.setting.findUnique({ where: { key: "vat_rate_bp" } }))?.value ?? 750);

  // The database is far away: give the transaction more than Prisma's default 5 seconds.
  await db.$transaction(
    async (tx) => {
      const client = await tx.client.create({
        data: { name: TEST_CLIENT_NAME, email: "test.client@example.com", phone: "+2348000000000", address: "1 Test Close, Victoria Island, Lagos" },
      });
      const project = await tx.project.create({
        data: {
          code: TEST_PROJECT_CODE,
          name: "TEST Duplex, Lekki",
          description: "Test data for walking through the app. Safe to delete.",
          status: "ACTIVE",
          budgetKobo: naira(25_000_000),
          startDate: day(-30),
          endDate: day(120),
          siteId: site.id,
          pmId: pm.id,
          clientId: client.id,
        },
      });

      const phase = (name: string, order: number, start: number, end: number) =>
        tx.phase.create({ data: { projectId: project.id, name, order, startDate: day(start), endDate: day(end) } });
      const prep = await phase("Site preparation", 1, -30, -10);
      const foundation = await phase("Foundation", 2, -9, 20);
      const structure = await phase("Structure", 3, 21, 80);
      await tx.milestone.createMany({
        data: [
          { phaseId: prep.id, name: "Site cleared", dueDate: day(-20), completedAt: day(-21) },
          { phaseId: prep.id, name: "Setting out approved", dueDate: day(-12), completedAt: day(-11) },
          { phaseId: foundation.id, name: "Excavation complete", dueDate: day(-2) },
          { phaseId: foundation.id, name: "Foundation concrete cast", dueDate: day(15) },
          { phaseId: structure.id, name: "Ground floor slab", dueDate: day(50) },
        ],
      });

      const task = (title: string, status: TaskStatus, due: number, phaseId: string, assignee: User = staff, description?: string) =>
        tx.task.create({
          data: {
            projectId: project.id, phaseId, title, status, description, dueDate: day(due),
            assigneeId: assignee.id, createdById: pm.id, completedAt: status === "DONE" ? day(due) : null,
          },
        });
      const trench = await task("Finish trench excavation on east side", "TODO", -2, foundation.id);
      await task("Receive cement delivery and check bags", "IN_PROGRESS", 0, foundation.id);
      await task("Set out column bases", "TODO", 1, foundation.id);
      await task("Fix water pump for dewatering", "BLOCKED", 5, foundation.id, staff, "Waiting for a replacement part.");
      await task("Clear vegetation and debris", "DONE", -22, prep.id);
      await task("Confirm rebar schedule with structural engineer", "TODO", 3, foundation.id, pm);
      await tx.taskComment.createMany({
        data: [
          { taskId: trench.id, authorId: staff.id, body: "Hit hard soil on the north corner, slowing us down." },
          { taskId: trench.id, authorId: pm.id, body: "Okay. Get the extra labourer from tomorrow." },
        ],
      });

      type Decision = [User, "APPROVED" | "REJECTED", string | null];
      const expense = async (i: number, description: string, amount: number, status: ExpenseStatus, spent: number, by: User, decisions: Decision[] = []) => {
        const e = await tx.expense.create({
          data: { projectId: project.id, categoryId: category(i), amountKobo: naira(amount), spentOn: day(spent), description, status, submittedById: by.id },
        });
        for (const [approver, decision, note] of decisions) {
          await tx.expenseApproval.create({ data: { expenseId: e.id, approverId: approver.id, role: approver.role, decision, note } });
        }
      };
      await expense(0, "TEST 20 bags of cement", 45_000, "SUBMITTED", -1, staff);
      await expense(1, "TEST Roofing sheets deposit (above director limit)", 750_000, "AWAITING_DIRECTOR", -3, staff, [[pm, "APPROVED", null]]);
      await expense(2, "TEST Sand and granite, 2 trips", 120_000, "APPROVED", -6, staff, [[accounts, "APPROVED", null]]);
      await expense(3, "TEST Lunch for crew", 30_000, "REJECTED", -4, staff, [[pm, "REJECTED", "Not a project cost. Claim from the site float instead."]]);
      await expense(4, "TEST Survey drawings printing", 60_000, "SUBMITTED", -2, pm);

      type Line = [string, number, number];
      const invoice = (number: string, status: "DRAFT" | "SENT" | "PART_PAID", issue: number | null, due: number, lines: Line[], notes: string) =>
        tx.invoice.create({
          data: {
            number, projectId: project.id, clientId: client.id, status, vatRateBp, notes, createdById: accounts.id,
            issueDate: issue === null ? null : day(issue), dueDate: day(due),
            lines: { create: lines.map(([description, quantity, price], order) => ({ description, quantity, unitPriceKobo: naira(price), order })) },
          },
        });
      await invoice(`DRAFT-${crypto.randomUUID()}`, "DRAFT", null, 30, [["Structure phase: first stage payment", 1, 4_000_000], ["Site supervision (months)", 2, 250_000]], "Test draft invoice.");
      const overdue = await invoice("TEST-2026-0001", "PART_PAID", -40, -10, [["Mobilisation and site preparation", 1, 2_500_000], ["Foundation works: 40% stage payment", 1, 3_000_000]], "Test invoice, overdue and part-paid.");
      await tx.payment.create({
        data: { invoiceId: overdue.id, amountKobo: naira(2_000_000), paidOn: day(-15), method: "Bank transfer", reference: "TEST-TRF-001", recordedById: accounts.id },
      });
      await invoice("TEST-2026-0002", "SENT", -5, 25, [["Design fees: final instalment", 1, 1_200_000]], "Test invoice, not yet due.");
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
  console.log(`Added ${TEST_PROJECT_CODE} on the ${site.name} site: 3 phases, 6 tasks, 5 expenses, 3 invoices.`);
});
