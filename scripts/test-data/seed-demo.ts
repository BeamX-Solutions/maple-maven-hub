// Adds five realistic sample projects across the four sites for client reviews, on top of the TEST project.
// Two are run by the test PM and most site tasks go to the test site staff, so every review login has plenty
// to see; three more sample people (two PMs, one site staff, no logins) run the rest. Codes start DEMO-,
// clients and people use @example.com addresses (they can never receive mail), invoices are numbered
// DEMO-2026-000x so the real MMD- sequence is untouched. `npm run testdata:remove` deletes it all.
// Does nothing if the demo projects already exist.
//   npm run testdata:demo
import type { ExpenseStatus, Prisma, ProjectStatus, Role, TaskStatus, User } from "@prisma/client";
import { DEMO_CODE_PREFIX, DEMO_PEOPLE, TEST_EMAIL_DOMAIN, db, lagosDay as day, naira, run } from "./shared";

type Tx = Prisma.TransactionClient;

run(async () => {
  if (await db.project.count({ where: { code: { startsWith: DEMO_CODE_PREFIX } } })) {
    console.log(`${DEMO_CODE_PREFIX} projects already exist; nothing done.`);
    return;
  }
  const testers = await db.user.findMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
  const tester = (role: Role) => {
    const u = testers.find((p) => p.role === role && p.email.startsWith("test."));
    if (!u) throw new Error(`No test ${role}. Run npm run testdata:accounts first.`);
    return u;
  };
  const [director, pm, staff, accounts] = [tester("DIRECTOR"), tester("PROJECT_MANAGER"), tester("SITE_STAFF"), tester("ACCOUNTS")];

  const sites = new Map((await db.site.findMany()).map((s) => [s.name, s.id]));
  const siteId = (name: string) => {
    const id = sites.get(name);
    if (!id) throw new Error(`No site called ${name}.`);
    return id;
  };
  const categories = await db.expenseCategory.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  if (!categories.length) throw new Error("No active expense categories.");
  const category = (i: number) => categories[i % categories.length].id;
  const vatRateBp = Number((await db.setting.findUnique({ where: { key: "vat_rate_bp" } }))?.value ?? 750);
  let invoiceNo = 0;
  const withVat = (naira: number) => (naira * (10_000 + vatRateBp)) / 10_000;

  await db.$transaction(
    async (tx) => {
      // Sample colleagues: no Supabase login, so they show as "Invited" under Admin › People.
      const extra = new Map<string, User>();
      for (const p of DEMO_PEOPLE) {
        extra.set(p.key, await tx.user.upsert({ where: { email: p.email }, update: {}, create: { name: p.name, email: p.email, role: p.role, phone: p.phone } }));
      }
      const tunde = extra.get("pm2")!;
      const ngozi = extra.get("pm3")!;
      const halima = extra.get("staff2")!;

      const b = builder(tx, vatRateBp, category, () => `${DEMO_CODE_PREFIX}2026-${String(++invoiceNo).padStart(4, "0")}`, accounts);

      // 1. Lagos, test PM: busy, healthy, mid-way.
      {
        const p = await b.project({
          code: "DEMO-LAG-01", name: "Ikoyi penthouse interior fit-out", site: siteId("Lagos"), pm, status: "ACTIVE",
          budget: 85_000_000, start: -75, end: 60,
          description: "Full interior fit-out of a 4-bedroom penthouse: joinery, lighting, finishes and furniture.",
          client: { name: "Mrs Folake Adeyemi", email: "folake.adeyemi@example.com", phone: "+2348031234567", address: "12 Bourdillon Road, Ikoyi, Lagos" },
        });
        const design = await b.phase(p.id, "Design sign-off", 1, -75, -50, [["Concept approved", -62, true], ["Final drawings signed", -52, true]]);
        const joinery = await b.phase(p.id, "Joinery and ceilings", 2, -49, 10, [["Kitchen units installed", -5, false], ["POP ceilings complete", 8, false]]);
        const finish = await b.phase(p.id, "Finishes and furnishing", 3, 11, 60, [["Furniture delivered", 40, false], ["Handover to client", 58, false]]);
        await b.task(p.id, design.id, "Confirm marble samples with client", "DONE", -55, staff, pm);
        const kitchen = await b.task(p.id, joinery.id, "Install kitchen base units", "IN_PROGRESS", -1, staff, pm, "Units arrived on site Monday. Wall units follow once the base is level.");
        await b.task(p.id, joinery.id, "Fix gypsum ceiling in living room", "TODO", 0, staff, pm);
        await b.task(p.id, joinery.id, "Wardrobe doors for master bedroom", "BLOCKED", 3, staff, pm, "Carpenter waiting for hinges from the supplier.");
        await b.task(p.id, finish.id, "Order pendant lights for dining area", "TODO", 6, pm, pm);
        await b.task(p.id, finish.id, "Paint touch-ups after ceiling works", "TODO", 14, staff, pm);
        await b.comments(kitchen.id, [[staff, "One base unit was damaged in transit. Photo taken, supplier informed."], [pm, "Thanks. Install the rest and leave a gap for the replacement."]]);
        await b.expense(p.id, 0, "Marine board for kitchen carcasses, 18 sheets", 486_000, "APPROVED", -20, staff, [[pm, "APPROVED", null]]);
        await b.expense(p.id, 1, "Gypsum boards and screws", 312_500, "APPROVED", -12, staff, [[accounts, "APPROVED", null]]);
        await b.expense(p.id, 2, "Imported pendant lights, deposit", 2_400_000, "APPROVED", -9, pm, [[accounts, "APPROVED", null], [director, "APPROVED", "Agreed with client on site visit."]]);
        await b.expense(p.id, 3, "Diesel for generator, 200 litres", 230_000, "SUBMITTED", -1, staff);
        await b.expense(p.id, 4, "Transport of joinery from workshop", 85_000, "SUBMITTED", 0, staff);
        await b.spentSoFar(p.id, 0, "Joinery subcontractor, stage 1", 38_500_000, -40, pm, [accounts, director]);
        await b.invoice(p, "PAID", -60, -30, [["Design fee", 1, 6_500_000], ["Mobilisation: 30% of fit-out", 1, 24_000_000]], [[withVat(30_500_000), -35]]);
        await b.invoice(p, "SENT", -6, 24, [["Joinery and ceilings: stage payment", 1, 22_000_000]], []);
      }

      // 2. Abuja, test PM: nearly over budget, one invoice overdue.
      {
        const p = await b.project({
          code: "DEMO-ABU-01", name: "Maitama office renovation", site: siteId("Abuja"), pm, status: "ACTIVE",
          budget: 42_000_000, start: -110, end: 15,
          description: "Renovation of a 3-floor office: partitions, flooring, lighting and a new reception.",
          client: { name: "Kestrel Energy Ltd", email: "facilities@kestrel.example.com", phone: "+2349012345678", address: "Plot 1102, Aguiyi Ironsi Street, Maitama, Abuja" },
        });
        const strip = await b.phase(p.id, "Strip-out", 1, -110, -80, [["Old partitions removed", -85, true]]);
        const build = await b.phase(p.id, "Partitions and flooring", 2, -79, -5, [["Floors 1 and 2 done", -30, true], ["Floor 3 done", -6, false]]);
        const close = await b.phase(p.id, "Reception and handover", 3, -4, 15, [["Reception desk installed", 7, false], ["Snag list cleared", 13, false]]);
        await b.task(p.id, strip.id, "Remove ceiling tiles on floor 3", "DONE", -82, staff, pm);
        await b.task(p.id, build.id, "Lay vinyl flooring on floor 3", "IN_PROGRESS", -3, staff, pm, "Two rooms left.");
        await b.task(p.id, close.id, "Install reception desk", "TODO", 5, staff, pm);
        await b.task(p.id, close.id, "Walk the snag list with the client", "TODO", 12, pm, pm);
        await b.spentSoFar(p.id, 1, "Partition and flooring subcontractor", 33_000_000, -50, pm, [accounts]);
        await b.expense(p.id, 2, "Vinyl flooring top-up, floor 3", 1_850_000, "APPROVED", -15, staff, [[pm, "APPROVED", null], [director, "APPROVED", null]]);
        await b.expense(p.id, 3, "Reception desk, custom build", 3_900_000, "AWAITING_DIRECTOR", -2, pm, [[accounts, "APPROVED", "Within the agreed spec. Takes the project close to budget."]]);
        await b.expense(p.id, 4, "Staff lunch on handover week", 45_000, "REJECTED", -4, staff, [[pm, "REJECTED", "Not a project cost. Claim from the site float."]]);
        await b.invoice(p, "PART_PAID", -45, -15, [["Strip-out and partitions: stage 1", 1, 18_000_000]], [[10_000_000, -20]]);
        await b.invoice(p, "DRAFT", null, 30, [["Flooring and reception: final payment", 1, 16_500_000]], []);
      }

      // 3. Kaduna, sample PM: planning, nothing spent yet.
      {
        const p = await b.project({
          code: "DEMO-KAD-01", name: "Family residence, Malali", site: siteId("Kaduna"), pm: tunde, status: "PLANNING",
          budget: 120_000_000, start: 20, end: 300,
          description: "New 5-bedroom residence: architecture and interiors.",
          client: { name: "Alhaji Musa Ibrahim", email: "musa.ibrahim@example.com", phone: "+2348061234567", address: "Malali GRA, Kaduna" },
        });
        const plan = await b.phase(p.id, "Design and approvals", 1, -20, 20, [["Architectural drawings approved", 10, false], ["Building permit received", 18, false]]);
        await b.phase(p.id, "Substructure", 2, 21, 90, [["Foundation complete", 85, false]]);
        await b.phase(p.id, "Superstructure", 3, 91, 220, []);
        await b.task(p.id, plan.id, "Submit drawings to KASUPDA", "IN_PROGRESS", 4, tunde, tunde);
        await b.task(p.id, plan.id, "Get three quotes for site clearing", "TODO", 9, halima, tunde);
        await b.invoice(p, "SENT", -10, 20, [["Architectural design fee: 50%", 1, 7_500_000]], []);
      }

      // 4. Calabar, sample PM: hotel lobby, part-paid.
      {
        const p = await b.project({
          code: "DEMO-CAL-01", name: "Boutique hotel lobby and lounge", site: siteId("Calabar"), pm: ngozi, status: "ACTIVE",
          budget: 58_000_000, start: -40, end: 70,
          description: "Lobby, lounge bar and corridor finishes for a 24-room hotel.",
          client: { name: "Marina Court Hotels", email: "projects@marinacourt.example.com", phone: "+2348091234567", address: "Marina Road, Calabar" },
        });
        const works = await b.phase(p.id, "Lobby works", 1, -40, 25, [["Feature wall complete", -3, false], ["Lounge bar installed", 20, false]]);
        await b.phase(p.id, "Corridors", 2, 26, 70, [["Corridor carpets laid", 60, false]]);
        await b.task(p.id, works.id, "Install feature wall cladding", "IN_PROGRESS", -3, halima, ngozi);
        await b.task(p.id, works.id, "Electrical first fix, lounge bar", "TODO", 2, halima, ngozi);
        await b.task(p.id, works.id, "Confirm bar counter finish with client", "DONE", -10, ngozi, ngozi);
        await b.spentSoFar(p.id, 3, "Timber cladding and fixings", 9_800_000, -25, ngozi, [accounts, director]);
        await b.expense(p.id, 1, "Cement and tiling adhesive", 410_000, "APPROVED", -8, halima, [[ngozi, "APPROVED", null]]);
        await b.expense(p.id, 2, "Electrical cables and sockets", 265_000, "SUBMITTED", -1, halima);
        await b.invoice(p, "PART_PAID", -30, 0, [["Lobby works: mobilisation 40%", 1, 23_200_000]], [[12_000_000, -25]]);
      }

      // 5. Lagos, sample PM: completed and fully paid.
      {
        const p = await b.project({
          code: "DEMO-LAG-02", name: "Lekki furniture showroom", site: siteId("Lagos"), pm: tunde, status: "COMPLETED",
          budget: 30_000_000, start: -200, end: -45,
          description: "Showroom interior with display lighting and a client lounge.",
          client: { name: "Oak & Ivory Furniture", email: "hello@oakivory.example.com", phone: "+2348021234567", address: "Admiralty Way, Lekki Phase 1, Lagos" },
        });
        const all = await b.phase(p.id, "Fit-out", 1, -200, -45, [["Showroom opened", -45, true]]);
        await b.task(p.id, all.id, "Final clean before opening", "DONE", -46, staff, tunde);
        await b.spentSoFar(p.id, 0, "Fit-out works, all stages", 26_400_000, -60, tunde, [accounts, director]);
        await b.invoice(p, "PAID", -150, -120, [["Showroom fit-out: 50%", 1, 15_000_000]], [[withVat(15_000_000), -125]]);
        await b.invoice(p, "PAID", -50, -20, [["Showroom fit-out: final 50%", 1, 15_000_000]], [[withVat(15_000_000), -28]]);
      }
    },
    { timeout: 180_000, maxWait: 20_000 },
  );
  console.log(`Added 5 ${DEMO_CODE_PREFIX} projects across the four sites, ${invoiceNo} issued invoices, ${DEMO_PEOPLE.length} sample people.`);
});

type Decision = [User, "APPROVED" | "REJECTED", string | null];

function builder(tx: Tx, vatRateBp: number, category: (i: number) => string, nextNumber: () => string, accounts: User) {
  return {
    async project(p: {
      code: string; name: string; site: string; pm: User; status: ProjectStatus; budget: number; start: number; end: number;
      description: string; client: { name: string; email: string; phone: string; address: string };
    }) {
      const client = await tx.client.create({ data: p.client });
      const project = await tx.project.create({
        data: {
          code: p.code, name: p.name, description: p.description, status: p.status, budgetKobo: naira(p.budget),
          startDate: day(p.start), endDate: day(p.end), siteId: p.site, pmId: p.pm.id, clientId: client.id,
        },
      });
      return { ...project, pm: p.pm };
    },

    async phase(projectId: string, name: string, order: number, start: number, end: number, milestones: [string, number, boolean][]) {
      const phase = await tx.phase.create({ data: { projectId, name, order, startDate: day(start), endDate: day(end) } });
      if (milestones.length) {
        await tx.milestone.createMany({
          data: milestones.map(([n, due, done]) => ({ phaseId: phase.id, name: n, dueDate: day(due), completedAt: done ? day(due - 1) : null })),
        });
      }
      return phase;
    },

    task(projectId: string, phaseId: string, title: string, status: TaskStatus, due: number, assignee: User, by: User, description?: string) {
      return tx.task.create({
        data: {
          projectId, phaseId, title, status, description, dueDate: day(due),
          assigneeId: assignee.id, createdById: by.id, completedAt: status === "DONE" ? day(due) : null,
        },
      });
    },

    comments(taskId: string, list: [User, string][]) {
      return tx.taskComment.createMany({ data: list.map(([u, body]) => ({ taskId, authorId: u.id, body })) });
    },

    async expense(projectId: string, cat: number, description: string, amount: number, status: ExpenseStatus, spent: number, by: User, decisions: Decision[] = []) {
      const e = await tx.expense.create({
        data: { projectId, categoryId: category(cat), amountKobo: naira(amount), spentOn: day(spent), description, status, submittedById: by.id },
      });
      for (const [approver, decision, note] of decisions) {
        await tx.expenseApproval.create({ data: { expenseId: e.id, approverId: approver.id, role: approver.role, decision, note } });
      }
    },

    /** One large approved expense standing for the bulk of the spending so far, so budget bars look real. */
    spentSoFar(projectId: string, cat: number, description: string, amount: number, spent: number, by: User, approvers: User[]) {
      return this.expense(projectId, cat, description, amount, "APPROVED", spent, by, approvers.map((a) => [a, "APPROVED", null] as Decision));
    },

    /** Payments are [naira, day offset]; amounts are rounded to whole naira. */
    async invoice(
      project: { id: string; clientId: string | null },
      status: "DRAFT" | "SENT" | "PART_PAID" | "PAID",
      issue: number | null,
      due: number,
      lines: [string, number, number][],
      payments: [number, number][],
    ) {
      const invoice = await tx.invoice.create({
        data: {
          number: status === "DRAFT" ? `DRAFT-${crypto.randomUUID()}` : nextNumber(),
          projectId: project.id, clientId: project.clientId!, status, vatRateBp, createdById: accounts.id,
          issueDate: issue === null ? null : day(issue), dueDate: day(due),
          lines: { create: lines.map(([description, quantity, price], order) => ({ description, quantity, unitPriceKobo: naira(price), order })) },
        },
      });
      for (const [i, [amount, paid]] of payments.entries()) {
        await tx.payment.create({
          data: {
            invoiceId: invoice.id, amountKobo: naira(Math.round(amount)), paidOn: day(paid), method: "Bank transfer",
            reference: `TRF-${invoice.number.slice(-4)}-${i + 1}`, recordedById: accounts.id,
          },
        });
      }
    },
  };
}
