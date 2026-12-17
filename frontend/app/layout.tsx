import type { Metadata } from "next";
import { Libre_Baskerville, Pinyon_Script } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const baskerville = Libre_Baskerville({
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  variable: "--font-baskerville",
});

const pinyon = Pinyon_Script({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-pinyon",
});

const SITE_TITLE = "Blotto Arena — Colonel Blotto AI Strategy Platform";
const SITE_DESCRIPTION =
  "Write stateful Python bots to command 100 troops across 5 citadels. Beat the House Bot Gauntlet, spar against live strategies, and climb the Elo leaderboard.";

export const metadata: Metadata = {
  // Absolute base for og:image and other metadata URLs. Set NEXT_PUBLIC_SITE_URL in production.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: "Blotto Arena",
  openGraph: {
    type: "website",
    siteName: "Blotto Arena",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${baskerville.variable} ${pinyon.variable}`}>
      <body className="font-[family-name:var(--font-baskerville),Baskerville,Georgia,serif] antialiased">
        {children}
        <Analytics />
      </body>
    </html>
  );
}

