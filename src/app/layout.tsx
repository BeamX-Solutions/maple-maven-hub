import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Maple Maven Operations", template: "%s · Maple Maven Operations" },
  description: "Projects, tasks, expenses and invoices across all sites",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-NG" className="h-full">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
