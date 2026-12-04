import type { Metadata } from "next";
import { Oswald, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const oswald = Oswald({ subsets: ["latin"], variable: "--font-display", weight: ["400", "500", "600", "700"] });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-mono-data", weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "Vigil | Swap Price Guard",
  description: "On-chain swap price guard for trading agents using Coingecko data",
  keywords: ["solana", "trading", "guard", "coingecko", "vigil", "defi"],
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
    apple: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${oswald.variable} ${plexMono.variable}`}>
      <body className="min-h-screen bg-ink text-paper antialiased">
        {children}
      </body>
    </html>
  );
}
