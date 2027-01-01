import type { Metadata, Viewport } from "next";
import { Archivo, Geist, IBM_Plex_Mono, Newsreader, Noto_Sans_Devanagari, Noto_Sans_Kannada, Noto_Serif_Devanagari, Noto_Serif_Kannada } from "next/font/google";
import { Suspense } from "react";
import AdsenseVerificationMeta from "@/components/AdsenseVerificationMeta";
import Analytics from "@/components/Analytics";
import AuthReturnTracker from "@/components/AuthReturnTracker";
import CookieConsent from "@/components/CookieConsent";
import Footer from "@/components/Footer";
import GlobalLiveMatchWidget from "@/components/sports/GlobalLiveMatchWidget";
import { LiveMatchPinProvider } from "@/components/sports/LiveMatchPinProvider";
import Header from "@/components/Header";
import { InstallAppProvider } from "@/components/InstallApp";
import JsonLd from "@/components/JsonLd";
import PushOptIn from "@/components/PushOptIn";
import PushRegistrar from "@/components/PushRegistrar";
import QueryProvider from "@/components/QueryProvider";
import RouteAwareLayout, { RouteAwareFooter } from "@/components/RouteAwareLayout";
import ScrollToArticleStart from "@/components/ScrollToArticleStart";
import { getSessionUser } from "@/lib/auth";
import { LanguageProvider } from "@/components/LanguageProvider";
import { canonical, publisherJsonLd, siteUrl, SITE_NAME } from "@/lib/seo";
import "./globals.css";
import "./news-compass.css";

const editorial = Newsreader({ variable: "--font-newsreader", subsets: ["latin"] });
const interfaceFont = Geist({ variable: "--font-geist", subsets: ["latin"] });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"] });
const mono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});
// Regional fonts for Hindi and Kannada
const hindiSans = Noto_Sans_Devanagari({ variable: "--font-hindi-sans", subsets: ["devanagari"] });
const hindiSerif = Noto_Serif_Devanagari({ variable: "--font-hindi-serif", subsets: ["devanagari"] });
const kannadaSans = Noto_Sans_Kannada({ variable: "--font-kannada-sans", subsets: ["kannada"] });
const kannadaSerif = Noto_Serif_Kannada({ variable: "--font-kannada-serif", subsets: ["kannada"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://goodmorningindian.com"),
  title: { default: "Good Morning Indian", template: "%s | Good Morning Indian" },
  description:
    "Independent reporting on India, world affairs, business, technology and culture, with trusted news and analysis every day.",
  alternates: { canonical: "https://goodmorningindian.com/" },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: SITE_NAME,
    url: "https://goodmorningindian.com/",
    title: "Good Morning Indian",
    description:
      "Independent reporting on India, world affairs, business, technology and culture, with trusted news and analysis every day.",
    images: ["https://goodmorningindian.com/logo.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Good Morning Indian",
    description:
      "Independent reporting on India, world affairs, business, technology and culture, with trusted news and analysis every day.",
    images: ["https://goodmorningindian.com/logo.png"],
  },
  ...(process.env.GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }
    : {}),
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
    },
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "GMI",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any", type: "image/x-icon" },
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
      { url: "/web-app-manifest-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/web-app-manifest-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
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
      data-scroll-behavior="smooth"
      className={`${editorial.variable} ${interfaceFont.variable} ${archivo.variable} ${mono.variable} ${hindiSans.variable} ${hindiSerif.variable} ${kannadaSans.variable} ${kannadaSerif.variable}`}
      suppressHydrationWarning
    >
      <head>
        <Suspense fallback={null}>
          <AdsenseVerificationMeta />
        </Suspense>
      </head>
      <body id="top" suppressHydrationWarning>
        <InstallAppProvider>
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@graph": [
              publisherJsonLd(),
              {
                "@type": "WebSite",
                "@id": `${siteUrl()}/#website`,
                url: canonical("/"),
                name: SITE_NAME,
                inLanguage: "en-IN",
                publisher: { "@id": `${siteUrl()}/#organization` },
              },
            ],
          }}
        />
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
          <AuthReturnTracker />
        </Suspense>
        <Suspense fallback={null}>
          <ScrollToArticleStart />
        </Suspense>
        <QueryProvider>
          <LiveMatchPinProvider>
            <LanguageProvider>
              <RouteAwareLayout header={<Header />}>
                {children}
              </RouteAwareLayout>
            </LanguageProvider>
            <GlobalLiveMatchWidget />
          </LiveMatchPinProvider>
        </QueryProvider>
        <RouteAwareFooter>
          <Footer />
        </RouteAwareFooter>
        {modal}
        <Suspense fallback={null}>
          <PushShell />
        </Suspense>
        <CookieConsent />
        <Analytics />
        </InstallAppProvider>
      </body>
    </html>
  );
}
