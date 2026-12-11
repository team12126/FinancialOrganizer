import type { Metadata } from "next";
import { IBM_Plex_Sans, Tektur } from "next/font/google";
import "./globals.css";

// Same faces as crabbots.com: Tektur for headings and figures, IBM Plex Sans for everything else.
const tektur = Tektur({
  variable: "--font-tektur",
  subsets: ["latin"],
});

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "CrabBots Purchasing Tracker",
  description: "Robot BOM, purchasing and budget tracker",
  icons: { icon: "/crabbots-mark.svg" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${tektur.variable} ${plex.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
