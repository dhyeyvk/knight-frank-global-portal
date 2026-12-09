import type { Metadata, Viewport } from "next";
import { Inter, Newsreader } from "next/font/google";
import { Cursor } from "@/components/ui/Cursor";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Knight Frank — Global Investment Portal",
  description: "Knight Frank Private Office — Global Capital Markets.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#F6F2EB",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${inter.variable} ${newsreader.variable}`}>
      <body className="overflow-x-clip">
        {children}
        <Cursor />
      </body>
    </html>
  );
}
