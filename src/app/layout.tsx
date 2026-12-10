import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { RewardToasts } from "@/components/reward-toasts";
import { PwaRegistration } from "@/components/pwa-registration";
import { LifeGameShell } from "@/components/life-game-shell";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "LifeOS · 人生游戏",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "LifeOS", statusBarStyle: "black-translucent" },
  icons: {
    icon: [{ url: "/pwa/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/pwa/icon-180.png", sizes: "180x180", type: "image/png" }],
  },
  description:
    "Game Life — personal life management system (PARA + GTD + OKR + gamified).",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f7f7ed",
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=JSON.parse(localStorage.getItem("life-game-theme-v1")||"null");if(t){var reHex=/^#[0-9a-fA-F]{3,8}$/;var reGlow=/^(#[0-9a-fA-F]{3,8}|rgba?\\(\\s*\\d{1,3}\\s*,\\s*\\d{1,3}\\s*,\\s*\\d{1,3}\\s*(,\\s*(0|1|0?\\.\\d+))?\\s*\\))$/;var reRgb=/^\\d{1,3},\\s?\\d{1,3},\\s?\\d{1,3}$/;var w=t.wallpaper||{};var on=w.kind&&w.kind!=="none"&&w.src;var num=function(v,min,max,fb){v=+v;return v>=min&&v<=max?v:fb};var s=num(t.surface&&t.surface.opacity,0.55,0.98,0.82);var cv=function(v){return typeof v==="string"&&reHex.test(v)?v:null};var c=":root{--surface-opacity:"+s+";--wallpaper-blur:"+num(w.blur,0,20,0)+"px;--wallpaper-wash:"+(1-num(w.visibility==null?0.7:w.visibility,0.2,1,0.7))+";";var k=t.palette&&t.palette.mode==="auto"&&t.palette.auto?t.palette.auto:null;var x=function(v){return on?"color-mix(in srgb, "+v+" calc(var(--surface-opacity) * 100%), transparent)":v};if(k){var m={accent:"--accent",accentStrong:"--accent-strong",accentGlow:"--accent-glow",accentStrongRgb:"--accent-strong-rgb",panelInk:"--bg-panel-ink",gold:"--gold",goldDeep:"--gold-deep",goldBright:"--gold-bright",goldPale:"--gold-pale",borderStrong:"--border-strong",success:"--success",bgPage:"--bg-page",bgSunken:"--bg-sunken"};for(var n in m){var v=k[n];var re=n==="accentGlow"?reGlow:n==="accentStrongRgb"?reRgb:reHex;if(typeof v==="string"&&re.test(v))c+=m[n]+":"+v+";"}var bp=cv(k.bgPage);if(bp)c+="--bg:"+bp+";";var bc=cv(k.bgCard)||"#fffffa";var br=cv(k.bgRaised)||"#fafbf3";c+="--bg-card:"+x(bc)+";--bg-raised:"+x(br)+";--bg-elevated:"+x(bc)+";--bg-panel:"+x(bc)+";"}else if(on){c+="--bg-card:"+x("#fffffa")+";--bg-raised:"+x("#fafbf3")+";--bg-elevated:"+x("#fffffa")+";--bg-panel:"+x("#fffffa")+";"}c+="}";if(on)c+="body{background:transparent}.panel-cream{backdrop-filter:blur(14px) saturate(1.1);-webkit-backdrop-filter:blur(14px) saturate(1.1)}";var e=document.createElement("style");e.id="theme-init";e.textContent=c;document.currentScript.after(e)}}catch(e){}`,
          }}
        />
      </head>
      <body className="antialiased">
        <Providers>
          <LifeGameShell>{children}</LifeGameShell>
          <RewardToasts />
          <PwaRegistration />
        </Providers>
      </body>
    </html>
  );
}
