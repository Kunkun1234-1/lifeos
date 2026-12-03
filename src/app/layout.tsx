import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Cinzel } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { RewardToasts } from "@/components/reward-toasts";
import { PwaRegistration } from "@/components/pwa-registration";
import { LifeGameShell } from "@/components/life-game-shell";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const cinzel = Cinzel({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "LifeOS · 人生游戏",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "LifeOS", statusBarStyle: "default" },
  icons: { apple: [{ url: "/pwa/icon-180.png", sizes: "180x180", type: "image/png" }] },
  description:
    "Game Life — personal life management system (PARA + GTD + OKR + gamified).",
};

export const viewport: Viewport = { themeColor: "#f7f7ed" };

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${cinzel.variable} antialiased`}
      >
        <Providers>
          <LifeGameShell>{children}</LifeGameShell>
          <RewardToasts />
          <PwaRegistration />
        </Providers>
      </body>
    </html>
  );
}
