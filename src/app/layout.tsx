import type { Metadata } from "next";
import { Fraunces, Manrope } from "next/font/google";
import { SiteHeader } from "@/components/SiteHeader";
import { getCurrentProfile } from "@/lib/auth";
import { sql } from "@/lib/db";
import "./globals.css";

const display = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
});

const body = Manrope({
  subsets: ["latin"],
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "Bangor African Market",
  description:
    "Order West African groceries for pickup or delivery in Bangor, Maine.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { profile, authSource } = await getCurrentProfile();
  let cartCount = 0;
  if (profile) {
    const rows = await sql<{ count: string }>(
      "select coalesce(sum(quantity),0)::text as count from cart_items where shopper_id = $1",
      [profile.id],
    );
    cartCount = Number(rows[0]?.count ?? 0);
  }

  return (
    <html lang="en">
      <body className={`${display.variable} ${body.variable} antialiased`}>
        <SiteHeader profile={profile} cartCount={cartCount} authSource={authSource} />
        <main className="mx-auto min-h-[calc(100vh-5rem)] max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
