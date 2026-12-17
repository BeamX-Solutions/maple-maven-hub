// Shared bits for the test-data scripts. These write to whatever database .env points at (today: the live one),
// so everything they create is labelled TEST and uses @example.com addresses, which can never receive mail.
import fs from "node:fs";
import path from "node:path";
import { PrismaClient, type Role } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";

export const db = new PrismaClient();

export const TEST_PROJECT_CODE = "TEST-001";
export const TEST_CLIENT_NAME = "TEST Client Ltd";
export const TEST_EMAIL_DOMAIN = "@example.com";

export const TEST_PEOPLE: { role: Role; name: string; email: string }[] = [
  { role: "DIRECTOR", name: "Test Director", email: "test.director@example.com" },
  { role: "PROJECT_MANAGER", name: "Test Project Manager", email: "test.pm@example.com" },
  { role: "SITE_STAFF", name: "Test Site Staff", email: "test.site@example.com" },
  { role: "ACCOUNTS", name: "Test Accounts", email: "test.accounts@example.com" },
];

/** Sample projects for client reviews (`seed-demo.ts`): codes and issued invoice numbers start with this. */
export const DEMO_CODE_PREFIX = "DEMO-";

/** Sample colleagues on the demo projects. No logins: they only fill out the people list and the projects. */
export const DEMO_PEOPLE: { key: string; role: Role; name: string; email: string; phone: string }[] = [
  { key: "pm2", role: "PROJECT_MANAGER", name: "Tunde Bakare", email: "tunde.bakare@example.com", phone: "+2348030000001" },
  { key: "pm3", role: "PROJECT_MANAGER", name: "Ngozi Umeh", email: "ngozi.umeh@example.com", phone: "+2348030000002" },
  { key: "staff2", role: "SITE_STAFF", name: "Halima Yusuf", email: "halima.yusuf@example.com", phone: "+2348030000003" },
];

/** Passwords of the test logins, one "ROLE<tab>email<tab>password" per line. Gitignored: never commit it. */
export const ACCOUNTS_FILE = path.join(process.cwd(), "scripts", "test-data", ".accounts.tsv");

export function readAccounts(): Map<Role, { email: string; password: string }> {
  if (!fs.existsSync(ACCOUNTS_FILE)) throw new Error(`No ${ACCOUNTS_FILE}. Run npm run testdata:accounts first.`);
  const rows = fs.readFileSync(ACCOUNTS_FILE, "utf8").trim().split("\n");
  return new Map(
    rows.map((line) => {
      const [role, email, password] = line.trim().split("\t");
      return [role as Role, { email, password }];
    }),
  );
}

export function writeAccounts(accounts: Map<Role, { email: string; password: string }>) {
  const lines = [...accounts].map(([role, a]) => `${role}\t${a.email}\t${a.password}`);
  fs.writeFileSync(ACCOUNTS_FILE, lines.join("\n") + "\n");
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Run with: tsx --env-file=.env ...`);
  return value;
}

export const supabaseUrl = () => env("NEXT_PUBLIC_SUPABASE_URL");
export const supabaseAnonKey = () => env("NEXT_PUBLIC_SUPABASE_ANON_KEY");

/** Supabase Auth admin (secret key): create, update and delete logins. */
export function authAdmin() {
  return createClient(supabaseUrl(), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin;
}

/** Midnight in Lagos, `offset` calendar days from today, as the app's date inputs store dates. */
export function lagosDay(offset: number): Date {
  const lagosNow = new Date(Date.now() + 60 * 60 * 1000);
  const d = new Date(Date.UTC(lagosNow.getUTCFullYear(), lagosNow.getUTCMonth(), lagosNow.getUTCDate() + offset));
  return new Date(`${d.toISOString().slice(0, 10)}T00:00:00+01:00`);
}

export const naira = (amount: number) => BigInt(amount) * 100n;

/** Runs a script's main, prints any error and always disconnects. */
export function run(main: () => Promise<void>) {
  main()
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
