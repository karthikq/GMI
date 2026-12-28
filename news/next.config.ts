import type { NextConfig } from "next";

// Locally the Express push service owns /api/push/* but Vercel's routing
// (vercel.json) doesn't apply, so proxy the public push endpoints to it in
// dev. /api/push/claim stays Next-owned — it reads the NextAuth session.
const devPushProxy = process.env.VERCEL
  ? []
  : ["public-key", "subscribe", "unsubscribe", "status", "events"].map((name) => ({
      source: `/api/push/${name}`,
      destination: `http://localhost:4000/api/push/${name}`,
    }));

// Content-Security-Policy ships report-only until CSP_ENFORCE=true so an
// overlooked third-party integration (Cashfree checkout, Google sign-in,
// AdSense) can't break the site. Watch the reports, then flip the env var.
const csp = [
  "default-src 'self'",
  // 'unsafe-inline' is required by Next's inline boot scripts and the theme
  // bootstrapper; AdSense/GA/Google sign-in are allow-listed.
  "script-src 'self' 'unsafe-inline' https://sdk.cashfree.com https://pagead2.googlesyndication.com https://www.googletagmanager.com https://www.google-analytics.com https://accounts.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://api.brevo.com https://*.cashfree.com https://www.google-analytics.com https://*.googlesyndication.com https://*.doubleclick.net wss:",
  "frame-src https://accounts.google.com https://*.cashfree.com https://*.googlesyndication.com https://*.doubleclick.net https://www.youtube-nocookie.com https://www.youtube.com https://youtube.com https://player.vimeo.com https://platform.twitter.com https://www.instagram.com https://www.tiktok.com https://www.facebook.com https://open.spotify.com https://w.soundcloud.com https://scorebat.com https://www.scorebat.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.cashfree.com",
  "manifest-src 'self'",
  "media-src 'self' blob: https:",
  "object-src 'none'",
  "worker-src 'self' blob:",
  "report-to csp-endpoint",
  "report-uri /api/csp-report",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(self)",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000",
  },
  process.env.CSP_ENFORCE === "true"
    ? { key: "Content-Security-Policy", value: csp }
    : { key: "Content-Security-Policy-Report-Only", value: csp },
];

const cspReportOrigin = process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://goodmorningindian.com";
const cspReportUrl = (() => {
  try {
    return new URL("/api/csp-report", cspReportOrigin).toString();
  } catch {
    return "https://goodmorningindian.com/api/csp-report";
  }
})();

const imageRemotePatterns: NonNullable<NextConfig["images"]>["remotePatterns"] = [
  { protocol: "https", hostname: "res.cloudinary.com", pathname: "/**" },
  { protocol: "https", hostname: "picsum.photos", pathname: "/**" },
];
if (process.env.NEWS_API_URL) {
  try {
    const apiUrl = new URL(process.env.NEWS_API_URL);
    if (apiUrl.protocol === "http:" || apiUrl.protocol === "https:") {
      imageRemotePatterns.push({
        protocol: apiUrl.protocol.slice(0, -1) as "http" | "https",
        hostname: apiUrl.hostname,
        ...(apiUrl.port ? { port: apiUrl.port } : {}),
        pathname: "/**",
      });
    }
  } catch {
    console.warn("[next] NEWS_API_URL is invalid; API-hosted images will not be optimized.");
  }
}

const nextConfig: NextConfig = {
  /* config options here */
  images: { remotePatterns: imageRemotePatterns, qualities: [75, 90] },
  async redirects() {
    return [{ source: "/sports/footbal", destination: "/sports/football", permanent: true }];
  },
  async rewrites() {
    return devPushProxy;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...securityHeaders,
          {
            key: "Reporting-Endpoints",
            value: `csp-endpoint="${cspReportUrl}"`,
          },
        ],
      },
    ];
  },
  experimental: {
    agentFeedback: true,
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["mongodb", "web-push", "kokoro-js", "@huggingface/transformers", "onnxruntime-node", "sharp", "amphtml-validator"],
};

export default nextConfig;
