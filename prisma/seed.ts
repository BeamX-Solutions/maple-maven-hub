import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

// Starting data. Sites beyond these four, PMs, expense categories, the director limit
// and invoice settings are open questions in the kickoff plan: update here once confirmed.
async function main() {
  for (const [name, city] of [
    ["Lagos", "Lagos"],
    ["Abuja", "Abuja"],
    ["Kaduna", "Kaduna"],
    ["Calabar", "Calabar"],
  ]) {
    await db.site.upsert({ where: { name }, update: {}, create: { name, city } });
  }

  // Placeholder list until accounts confirms theirs.
  for (const name of ["Materials", "Labour", "Transport", "Equipment hire", "Permits and fees", "Miscellaneous"]) {
    await db.expenseCategory.upsert({ where: { name }, update: {}, create: { name } });
  }

  const settings: Record<string, string> = {
    director_approval_limit_kobo: String(500_000n * 100n), // ₦500,000 placeholder, to confirm
    vat_rate_bp: "750", // 7.5%, to confirm with accounts
    // Carry on from the 160 invoices issued before the app: 161, 162, … (style and start editable in Admin › Invoices).
    invoice_numbering: "running",
    invoice_prefix: "",
    invoice_next_number: "161",
  };
  for (const [key, value] of Object.entries(settings)) {
    await db.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }

  // First director account; sign-up happens in Supabase Auth with the same email.
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  if (adminEmail) {
    await db.user.upsert({
      where: { email: adminEmail.toLowerCase() },
      update: {},
      create: { email: adminEmail.toLowerCase(), name: process.env.SEED_ADMIN_NAME ?? "Admin", role: "DIRECTOR" },
    });
  }
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
