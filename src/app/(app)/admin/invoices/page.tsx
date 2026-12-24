import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { lagosToday, toDateInput } from "@/lib/format";
import { vatPercentLabel } from "@/lib/invoice-math";
import { nextInvoiceNumber } from "@/lib/invoices";
import { invoiceNumbering, invoiceTemplate, vatRateBp } from "@/lib/settings";
import { signedUrls } from "@/lib/storage";
import { supabaseService } from "@/lib/supabase/admin";
import { AdminTabs } from "../admin-tabs";
import { InvoiceSettingsForm } from "./settings-form";
import { SignaturePanel } from "./signature-panel";

export const metadata: Metadata = { title: "Invoice settings" };

export default async function InvoiceSettingsPage() {
  await requireUser(["DIRECTOR"]);
  const [template, rate, numbering] = await Promise.all([invoiceTemplate(), vatRateBp(), invoiceNumbering()]);
  const year = Number(toDateInput(lagosToday(new Date()).start).slice(0, 4));
  const [nextNumber, urls] = await Promise.all([
    nextInvoiceNumber(db, numbering, year),
    template.signaturePath ? signedUrls([template.signaturePath]) : new Map<string, string>(),
  ]);

  return (
    <>
      <AdminTabs current="/admin/invoices" />
      <div className="mb-4.5 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-[19px]">Invoice settings</h1>
          <p className="mt-1 text-sm text-muted">
            What every invoice PDF prints besides its lines. The next invoice issued will be number <strong>{nextNumber}</strong>.
          </p>
        </div>
        <a href="/admin/invoices/sample-pdf" target="_blank" rel="noopener" className="btn btn-secondary btn-sm">
          Open a sample PDF
        </a>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
        <InvoiceSettingsForm
          initial={{
            companyName: template.companyName,
            company: template.company,
            payment: template.payment,
            terms: template.terms,
            vatPercent: vatPercentLabel(rate),
            style: numbering.style,
            prefix: numbering.prefix,
            nextNumber: String(numbering.start),
          }}
        />
        <SignaturePanel
          url={template.signaturePath ? (urls.get(template.signaturePath) ?? null) : null}
          storageReady={Boolean(supabaseService())}
        />
      </div>
    </>
  );
}
