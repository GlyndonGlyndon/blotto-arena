import type { Metadata } from "next";
import { Libre_Baskerville, Pinyon_Script } from "next/font/google";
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

export const metadata: Metadata = {
  title: "L'Arène de Colonel Blotto",
  description: "An 18th-century cartographic Colonel Blotto strategy arena.",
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
      </body>
    </html>
  );
}

