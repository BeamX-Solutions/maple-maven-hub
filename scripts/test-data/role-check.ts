// Signs in as each test role and opens every page, then reports anything unexpected:
//   - a crash (server error) on any page
//   - a role let into a page it shouldn't open, or kept out of one it should
//   - a record outside someone's scope that they can find in a list or open by link (a second project run by
//     someone else is added for the run and deleted afterwards)
//   - test data missing where it should show (task lists, approval queues, overdue invoices)
// Pages are only opened: buttons (approve, record payment, upload) are not pressed.
// Needs the test accounts and project: npm run testdata:accounts && npm run testdata:seed
//   npm run testdata:check                         (the live site)
//   npm run testdata:check -- http://localhost:3000
import type { Role } from "@prisma/client";
import { createServerClient } from "@supabase/ssr";
import { TEST_EMAIL_DOMAIN, TEST_PROJECT_CODE, db, readAccounts, run, supabaseAnonKey, supabaseUrl } from "./shared";

const BASE = process.argv.find((a) => a.startsWith("http")) ?? "https://maple-maven-hub.vercel.app";

type Outcome = "ok" | "denied" | "notfound" | "redirect" | "403" | "LOGIN" | "ERROR" | "FETCH-FAILED" | `status ${number}`;
const ROLES = ["DIRECTOR", "PROJECT_MANAGER", "SITE_STAFF", "ACCOUNTS"] as const satisfies readonly Role[];
const SHORT: Record<Role, string> = { DIRECTOR: "D", PROJECT_MANAGER: "PM", SITE_STAFF: "S", ACCOUNTS: "A" };

type Check = {
  path: string;
  /** Expected outcome per role, in the order of ROLES: director, PM, site staff, accounts. */
  expect: [Outcome, Outcome, Outcome, Outcome];
  /** Text that must appear on the page for a role (only checked when the page opens). */
  shows?: Partial<Record<Role, string[]>>;
  /** Text that must not appear on the page for a role. */
  hides?: Partial<Record<Role, string[]>>;
};

/** The session cookies a browser would hold after signing in, made by the same library the app uses. */
async function signIn(credentials: { email: string; password: string }): Promise<string> {
  const jar = new Map<string, string>();
  const supabase = createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => cookies.forEach((c) => jar.set(c.name, c.value)),
    },
  });
  const { error } = await supabase.auth.signInWithPassword(credentials);
  if (error) throw new Error(`${credentials.email} can't sign in: ${error.message}`);
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

/**
 * What a response amounts to. Pages stream, so once a page has started, a redirect or not-found can't change the
 * status code: it arrives later in the body, as a refresh tag or an error digest in the page data. Next also puts
 * its default 404 template in every page's data, so not-found is recognised by the digest or the rendered heading.
 */
function outcome(res: Response, body: string): { kind: Outcome; detail?: string } {
  const refresh = body.match(/http-equiv="refresh" content="\d+;url=([^"]+)"/)?.[1];
  const target = res.headers.get("location") ?? refresh ?? body.match(/NEXT_REDIRECT;(?:replace|push);([^;"\\]+)/)?.[1] ?? "";
  const digests = [...body.matchAll(/digest\\?"\s*:\s*\\?"([^"\\]+)/g)]
    .map((m) => m[1])
    .filter((d) => !/^NEXT_(REDIRECT|HTTP_ERROR_FALLBACK|NOT_FOUND)/.test(d));
  if (res.status >= 500 || digests.length || /Application error|server-side exception/.test(body)) {
    return { kind: "ERROR", detail: `status ${res.status} ${digests.join(", ")}`.trim() };
  }
  if (target.includes("/login")) return { kind: "LOGIN" };
  if (target.includes("denied=1")) return { kind: "denied" };
  if (target) return { kind: "redirect", detail: target };
  if (res.status === 403) return { kind: "403" };
  if (res.status === 404 || />(Project|Task|Expense|Invoice|Person) not found<|<title>404|NEXT_HTTP_ERROR_FALLBACK;404/.test(body)) {
    return { kind: "notfound" };
  }
  return res.status === 200 ? { kind: "ok" } : { kind: `status ${res.status}` };
}

run(async () => {
  const accounts = readAccounts();
  const project = await db.project.findUnique({
    where: { code: TEST_PROJECT_CODE },
    include: { tasks: true, expenses: true, invoices: true },
  });
  if (!project) throw new Error(`No ${TEST_PROJECT_CODE}. Run npm run testdata:seed first.`);
  const people = await db.user.findMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
  const person = (role: Role) => people.find((p) => p.role === role)!;
  const taskId = (title: string) => project.tasks.find((t) => t.title.startsWith(title))!.id;
  const expenseId = (description: string) => project.expenses.find((e) => e.description.startsWith(description))!.id;
  const draft = project.invoices.find((i) => i.status === "DRAFT")!.id;
  const issued = project.invoices.find((i) => i.number === "TEST-2026-0001")!.id;

  // A second project run by the test director: the PM and site staff must not be able to see any of it.
  const site = await db.site.findFirstOrThrow({ where: { active: true }, orderBy: { name: "desc" } });
  const category = await db.expenseCategory.findFirstOrThrow({ where: { active: true } });
  const director = person("DIRECTOR");
  const other = await db.project.create({
    data: {
      code: "TEST-002", name: "TEST Other PM project", status: "ACTIVE", budgetKobo: 100_000_000n,
      startDate: new Date(), endDate: new Date(Date.now() + 100 * 864e5), siteId: site.id, pmId: director.id, clientId: project.clientId,
    },
  });
  // Text from records a role must never see; a refused page must not contain any of it.
  const secrets = ["TEST Other PM project", "TEST Other project task", "TEST Other project expense", "TEST other line", "Confirm rebar schedule", "TEST Survey drawings", "Hit hard soil"];

  const problems: string[] = [];
  let count = 0;
  try {
    const otherTask = await db.task.create({
      data: { projectId: other.id, title: "TEST Other project task", dueDate: new Date(), assigneeId: director.id, createdById: director.id },
    });
    const otherExpense = await db.expense.create({
      data: { projectId: other.id, categoryId: category.id, amountKobo: 1_000_000n, spentOn: new Date(), description: "TEST Other project expense", submittedById: director.id },
    });
    const otherInvoice = await db.invoice.create({
      data: {
        number: `DRAFT-${crypto.randomUUID()}`, projectId: other.id, clientId: project.clientId!, dueDate: new Date(), vatRateBp: 750, createdById: director.id,
        lines: { create: [{ description: "TEST other line", quantity: 1, unitPriceKobo: 100_000n, order: 0 }] },
      },
    });

    const P = project.id;
    const checks: Check[] = [
      { path: "/dashboard", expect: ["ok", "ok", "ok", "ok"] },
      { path: "/account/password", expect: ["ok", "ok", "ok", "ok"] },
      { path: "/admin", expect: ["redirect", "redirect", "redirect", "redirect"] },
      { path: "/admin/users", expect: ["ok", "denied", "denied", "denied"], shows: { DIRECTOR: ["Test Site Staff"] } },
      { path: "/admin/users/new", expect: ["ok", "denied", "denied", "denied"] },
      { path: `/admin/users/${person("SITE_STAFF").id}`, expect: ["ok", "denied", "denied", "denied"] },
      { path: "/admin/notifications", expect: ["ok", "denied", "denied", "denied"] },

      {
        path: "/projects", expect: ["ok", "ok", "denied", "ok"],
        shows: { DIRECTOR: ["TEST Duplex", "TEST Other PM"], PROJECT_MANAGER: ["TEST Duplex"], ACCOUNTS: ["TEST Duplex", "TEST Other PM"] },
        hides: { PROJECT_MANAGER: ["TEST Other PM"] },
      },
      { path: "/projects/new", expect: ["ok", "denied", "denied", "denied"] },
      { path: `/projects/${P}`, expect: ["ok", "ok", "denied", "ok"], shows: { DIRECTOR: ["TEST Duplex"], PROJECT_MANAGER: ["TEST Duplex"], ACCOUNTS: ["TEST Duplex"] } },
      ...["phases", "tasks", "expenses", "invoices"].map((tab): Check => ({ path: `/projects/${P}?tab=${tab}`, expect: ["ok", "ok", "denied", "ok"] })),
      { path: `/projects/${P}/edit`, expect: ["ok", "ok", "denied", "denied"] },
      { path: `/projects/${P}/phases`, expect: ["ok", "ok", "denied", "denied"], shows: { PROJECT_MANAGER: ["Foundation", "Excavation complete"] } },
      { path: `/projects/${other.id}`, expect: ["ok", "notfound", "denied", "ok"], shows: { DIRECTOR: ["TEST Other PM"] } },
      { path: `/projects/${other.id}/edit`, expect: ["ok", "notfound", "denied", "denied"] },
      { path: `/projects/${other.id}/phases`, expect: ["ok", "notfound", "denied", "denied"] },

      {
        path: "/tasks", expect: ["ok", "ok", "ok", "ok"],
        shows: { SITE_STAFF: ["Finish trench excavation", "Receive cement delivery"], PROJECT_MANAGER: ["Confirm rebar schedule"] },
        hides: { SITE_STAFF: ["Confirm rebar schedule", "TEST Other project task"] },
      },
      {
        path: "/tasks?who=all", expect: ["ok", "ok", "ok", "ok"],
        shows: { PROJECT_MANAGER: ["Finish trench excavation"], DIRECTOR: ["TEST Other project task"] },
        hides: { PROJECT_MANAGER: ["TEST Other project task"], SITE_STAFF: ["Confirm rebar schedule"] },
      },
      { path: `/tasks/new?project=${P}`, expect: ["ok", "ok", "denied", "denied"] },
      { path: `/tasks/${taskId("Finish trench")}`, expect: ["ok", "ok", "ok", "ok"], shows: { SITE_STAFF: ["Hit hard soil"] } },
      { path: `/tasks/${taskId("Confirm rebar")}`, expect: ["ok", "ok", "notfound", "ok"] },
      { path: `/tasks/${taskId("Finish trench")}/edit`, expect: ["ok", "ok", "denied", "denied"] },
      { path: `/tasks/${otherTask.id}`, expect: ["ok", "notfound", "notfound", "ok"], shows: { DIRECTOR: ["TEST Other project task"] } },
      { path: `/tasks/${otherTask.id}/edit`, expect: ["ok", "notfound", "denied", "denied"] },

      {
        path: "/expenses", expect: ["ok", "ok", "ok", "ok"],
        shows: { SITE_STAFF: ["TEST 20 bags of cement"], PROJECT_MANAGER: ["TEST 20 bags of cement", "TEST Survey drawings"], ACCOUNTS: ["TEST Other project expense"] },
        hides: { SITE_STAFF: ["TEST Survey drawings", "TEST Other project expense"], PROJECT_MANAGER: ["TEST Other project expense"] },
      },
      {
        // Nobody approves their own expense; above the director limit only a director can finish it.
        path: "/expenses?awaiting=1", expect: ["ok", "ok", "ok", "ok"],
        shows: { PROJECT_MANAGER: ["TEST 20 bags of cement"], ACCOUNTS: ["TEST Survey drawings"], DIRECTOR: ["TEST Roofing sheets"] },
        hides: { PROJECT_MANAGER: ["TEST Survey drawings", "TEST Roofing sheets"], ACCOUNTS: ["TEST Roofing sheets"], SITE_STAFF: ["TEST 20 bags of cement"] },
      },
      { path: `/expenses/new?project=${P}`, expect: ["ok", "ok", "ok", "ok"] },
      { path: `/expenses/${expenseId("TEST 20 bags")}`, expect: ["ok", "ok", "ok", "ok"] },
      { path: `/expenses/${expenseId("TEST Survey")}`, expect: ["ok", "ok", "notfound", "ok"] },
      { path: `/expenses/${expenseId("TEST Lunch")}`, expect: ["ok", "ok", "ok", "ok"], shows: { SITE_STAFF: ["Not a project cost"] } },
      { path: `/expenses/${otherExpense.id}`, expect: ["ok", "notfound", "notfound", "ok"], shows: { ACCOUNTS: ["TEST Other project expense"] } },
      { path: "/expenses/export", expect: ["ok", "403", "403", "ok"] },

      { path: "/invoices", expect: ["ok", "ok", "denied", "ok"], shows: { ACCOUNTS: ["TEST-2026-0001"], PROJECT_MANAGER: ["TEST-2026-0001"] } },
      { path: "/invoices?status=OVERDUE", expect: ["ok", "ok", "denied", "ok"], shows: { ACCOUNTS: ["TEST-2026-0001"] }, hides: { ACCOUNTS: ["TEST-2026-0002"] } },
      { path: `/invoices/new?project=${P}`, expect: ["ok", "denied", "denied", "ok"] },
      { path: `/invoices/${issued}`, expect: ["ok", "ok", "denied", "ok"], shows: { ACCOUNTS: ["TEST-2026-0001"] } },
      { path: `/invoices/${draft}`, expect: ["ok", "ok", "denied", "ok"] },
      { path: `/invoices/${draft}/edit`, expect: ["ok", "denied", "denied", "ok"] },
      // Only drafts can be edited: an issued invoice's edit page sends you back to the invoice.
      { path: `/invoices/${issued}/edit`, expect: ["redirect", "denied", "denied", "redirect"] },
      { path: `/invoices/${issued}/pdf`, expect: ["ok", "ok", "notfound", "ok"] },
      { path: `/invoices/${otherInvoice.id}`, expect: ["ok", "notfound", "denied", "ok"] },
      { path: `/invoices/${otherInvoice.id}/pdf`, expect: ["ok", "notfound", "notfound", "ok"] },
      { path: "/invoices/export", expect: ["ok", "403", "403", "ok"] },
    ];

    for (const [i, role] of ROLES.entries()) {
      const cookie = await signIn(accounts.get(role) ?? (() => { throw new Error(`No password for ${role} in .accounts.tsv`); })());
      for (const check of checks) {
        count++;
        const want = check.expect[i];
        let got: { kind: Outcome; detail?: string };
        let body = "";
        try {
          const res = await fetch(BASE + check.path, { headers: { cookie }, redirect: "manual" });
          body = res.headers.get("content-type")?.includes("pdf") ? "" : await res.text();
          got = outcome(res, body);
        } catch (e) {
          got = { kind: "FETCH-FAILED", detail: (e as Error).message };
        }
        const found: string[] = [];
        if (got.kind !== want) found.push(`expected ${want}, got ${got.kind}${got.detail ? ` (${got.detail})` : ""}`);
        if (got.kind === "ok") {
          for (const text of check.shows?.[role] ?? []) if (!body.includes(text)) found.push(`missing "${text}"`);
          for (const text of check.hides?.[role] ?? []) if (body.includes(text)) found.push(`shows "${text}"`);
        }
        if (got.kind === "notfound" || got.kind === "denied") {
          for (const text of secrets) if (body.includes(text)) found.push(`refused page still contains "${text}"`);
        }
        if (found.length) problems.push(`${SHORT[role].padEnd(2)} ${check.path.replace(/c[a-z0-9]{24}/g, ":id")}  ${found.join("; ")}`);
        process.stdout.write(found.length ? "x" : ".");
      }
    }
  } finally {
    await db.invoiceLine.deleteMany({ where: { invoice: { projectId: other.id } } });
    await db.invoice.deleteMany({ where: { projectId: other.id } });
    await db.expense.deleteMany({ where: { projectId: other.id } });
    await db.task.deleteMany({ where: { projectId: other.id } });
    await db.project.delete({ where: { id: other.id } });
  }

  console.log(`\n${BASE}: ${count} checks, ${problems.length} problems`);
  for (const p of problems) console.log(p);
  if (problems.length) process.exitCode = 1;
});
