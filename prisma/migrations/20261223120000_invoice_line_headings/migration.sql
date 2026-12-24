-- Section headings on invoices ("GYPSUM BOARD INSTALLATION"): a line with no quantity or price.
ALTER TABLE "InvoiceLine" ADD COLUMN "isHeading" BOOLEAN NOT NULL DEFAULT false;
