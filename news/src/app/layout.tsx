import type { Metadata, Viewport } from "next";
import {
  Archivo,
  Inter,
  JetBrains_Mono,
  Montserrat,
  Newsreader,
  Noto_Sans_Bengali,
  Noto_Sans_Devanagari,
  Noto_Sans_Gujarati,
  Noto_Sans_Kannada,
  Noto_Sans_Malayalam,
  Noto_Sans_Oriya,
  Noto_Sans_Tamil,
  Noto_Sans_Telugu,
  Noto_Sans_Gurmukhi,
  Noto_Serif_Devanagari,
  Noto_Serif_Kannada,
} from "next/font/google";
import { Suspense } from "react";
import I18nProvider from "@/i18n/provider";
import { clientNamespaces } from "@/i18n/config";
import { getI18nResources, getServerI18n } from "@/i18n/server";
import AdsenseScript from "@/components/AdsenseScript";
import Analytics from "@/components/Analytics";
import CookieConsent from "@/components/CookieConsent";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import PushOptIn from "@/components/PushOptIn";
import PushRegistrar from "@/components/PushRegistrar";
import QueryProvider from "@/components/QueryProvider";
import ScrollToArticleStart from "@/components/ScrollToArticleStart";
import { getSessionUser } from "@/lib/auth";
import { requestLang } from "@/lib/requestLang";
import { siteUrl } from "@/lib/seo";
import "./globals.css";

export const instant = false;

const display2 = Newsreader({ variable: "--font-display", subsets: ["latin"] });
const heading = Archivo({ variable: "--font-heading", subsets: ["latin"] });
const sans = Inter({ variable: "--font-sans", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });
// Geometric sans for the Corporate Report / Skyline Dispatch email formats.
const geometric = Montserrat({ variable: "--font-geometric", subsets: ["latin"] });
// Regional fonts for Hindi and Kannada
const hindiSans = Noto_Sans_Devanagari({ variable: "--font-hindi-sans", subsets: ["devanagari"] });
const hindiSerif = Noto_Serif_Devanagari({ variable: "--font-hindi-serif", subsets: ["devanagari"] });
const kannadaSans = Noto_Sans_Kannada({ variable: "--font-kannada-sans", subsets: ["kannada"] });
const kannadaSerif = Noto_Serif_Kannada({ variable: "--font-kannada-serif", subsets: ["kannada"] });
const tamilSans = Noto_Sans_Tamil({ variable: "--font-tamil-sans", subsets: ["tamil"] });
const teluguSans = Noto_Sans_Telugu({ variable: "--font-telugu-sans", subsets: ["telugu"] });
const malayalamSans = Noto_Sans_Malayalam({ variable: "--font-malayalam-sans", subsets: ["malayalam"] });
const bengaliSans = Noto_Sans_Bengali({ variable: "--font-bengali-sans", subsets: ["bengali"] });
const gujaratiSans = Noto_Sans_Gujarati({ variable: "--font-gujarati-sans", subsets: ["gujarati"] });
const punjabiSans = Noto_Sans_Gurmukhi({ variable: "--font-punjabi-sans", subsets: ["gurmukhi"] });
const odiaSans = Noto_Sans_Oriya({ variable: "--font-odia-sans", subsets: ["oriya"] });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Good Morning Indian", template: "%s · Good Morning Indian" },
  description: "World, business and culture news, reported with care.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "GMI",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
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

export default async function RootLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
}) {
  const locale = await requestLang();
  const [resources, serverI18n] = await Promise.all([
    getI18nResources(locale, clientNamespaces),
    getServerI18n(["common"], locale),
  ]);
  const t = serverI18n.i18n.getFixedT(locale, "common");
  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      className={`${display2.variable} ${heading.variable} ${sans.variable} ${mono.variable} ${geometric.variable} ${hindiSans.variable} ${hindiSerif.variable} ${kannadaSans.variable} ${kannadaSerif.variable} ${tamilSans.variable} ${teluguSans.variable} ${malayalamSans.variable} ${bengaliSans.variable} ${gujaratiSans.variable} ${punjabiSans.variable} ${odiaSans.variable}`}
      suppressHydrationWarning
      data-lang={locale}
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
          {t("common.skipToContent")}
        </a>
        <Suspense fallback={null}>
          <ScrollToArticleStart />
        </Suspense>
        <I18nProvider language={locale} resources={resources}>
          <QueryProvider>
            <Header />
            <main id="main" className="container main">
              {children}
            </main>
          </QueryProvider>
          <Footer />
          {modal}
        </I18nProvider>
        <Suspense fallback={null}>
          <PushShell />
        </Suspense>
        <CookieConsent />
        <AdsenseScript />
        <Analytics />
      </body>
    </html>
  );
}
