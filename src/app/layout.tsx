import type { Metadata } from "next";
import { Playfair_Display, Poppins } from "next/font/google";
import "./globals.css";

// Brand fonts, as on maplemavendesigns.com and the letterhead: Poppins for text, Playfair Display for headings.
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});
const playfair = Playfair_Display({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-playfair",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Maple Maven Operations", template: "%s · Maple Maven Operations" },
  description: "Projects, tasks, expenses and invoices across all sites",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-NG" className={`h-full ${poppins.variable} ${playfair.variable}`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
