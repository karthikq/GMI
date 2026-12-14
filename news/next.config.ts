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
// overlooked third-party integration (PayU/Cashfree checkout, Google sign-in,
// AdSense) can't break the site. Watch the reports, then flip the env var.
const csp = [
  "default-src 'self'",
  // 'unsafe-inline' is required by Next's inline boot scripts and the theme
  // bootstrapper; AdSense/GA/Google sign-in are allow-listed.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://sdk.cashfree.com https://pagead2.googlesyndication.com https://www.googletagmanager.com https://www.google-analytics.com https://accounts.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://api.brevo.com https://api.cashfree.com https://sandbox.cashfree.com https://sdk.cashfree.com https://www.google-analytics.com https://*.googlesyndication.com https://*.doubleclick.net wss:",
  "frame-src https://accounts.google.com https://*.cashfree.com https://*.googlesyndication.com https://*.doubleclick.net",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self' https://test.payu.in https://secure.payu.in https://*.cashfree.com",
  "object-src 'none'",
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
  images: { remotePatterns: imageRemotePatterns },
  async rewrites() {
    return devPushProxy;
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  experimental: {
    agentFeedback: true,
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["mongodb", "web-push", "kokoro-js", "@huggingface/transformers", "onnxruntime-node", "sharp"],
};

export default nextConfig;
