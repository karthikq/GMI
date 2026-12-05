import type { Metadata, Viewport } from "next";
import { Archivo, Inter, JetBrains_Mono, Montserrat, Newsreader } from "next/font/google";
import Script from "next/script";
import { Suspense } from "react";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import PushOptIn from "@/components/PushOptIn";
import PushRegistrar from "@/components/PushRegistrar";
import QueryProvider from "@/components/QueryProvider";
import ScrollToArticleStart from "@/components/ScrollToArticleStart";
import { getSessionUser } from "@/lib/auth";
import "./globals.css";

const display2 = Newsreader({ variable: "--font-display", subsets: ["latin"] });
const heading = Archivo({ variable: "--font-heading", subsets: ["latin"] });
const sans = Inter({ variable: "--font-sans", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });
// Geometric sans for the Corporate Report / Skyline Dispatch email formats.
const geometric = Montserrat({ variable: "--font-geometric", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
  title: { default: "Good Morning Indian", template: "%s · Good Morning Indian" },
  description: "World, business and culture news, reported with care.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "GMI",
    statusBarStyle: "default",
  },
  icons: {
    icon: [{ url: "/icon-192.png", sizes: "192x192" }, { url: "/icon-512.png", sizes: "512x512" }],
    apple: [{ url: "/icon-192.png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#c8102e",
};

// Client-side push lifecycle: service worker registration, subscription
// reconciliation, account claim and the opt-in card. Suspense so the page
// never waits on the session read.
async function PushShell() {
  const user = await getSessionUser();
  return (
    <>
      <PushRegistrar signedIn={!!user} />
      <PushOptIn signedIn={!!user} />
    </>
  );
}

export default function RootLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${display2.variable} ${heading.variable} ${sans.variable} ${mono.variable} ${geometric.variable}`}
      suppressHydrationWarning
    >
      <body id="top" suppressHydrationWarning>
        {/* Set the theme before paint to avoid a flash of the wrong colours. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{var t=localStorage.getItem("theme");document.documentElement.dataset.theme=t||(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light")}catch(e){document.documentElement.dataset.theme="light"}',
          }}
        />
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Suspense fallback={null}>
          <ScrollToArticleStart />
        </Suspense>
        <QueryProvider>
          <Header />
          <main id="main" className="container main">
            {children}
          </main>
        </QueryProvider>
        <Footer />
        {modal}
        <Suspense fallback={null}>
          <PushShell />
        </Suspense>
        <Script
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4820958076016822"
          strategy="afterInteractive"
          crossOrigin="anonymous"
        />
      </body>
    </html>
  );
}
