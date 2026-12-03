import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Vigil | Swap Price Guard",
  description: "On-chain swap price guard for trading agents using Coingecko data",
  keywords: ["solana", "trading", "guard", "coingecko", "vigil", "defi"],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-gradient-to-br from-dark-950 via-dark-900 to-dark-800 text-dark-50">
        {children}
      </body>
    </html>
  );
}