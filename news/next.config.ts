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
  // bootstrapper; AdSense/GA/Cashfree/Google sign-in are allow-listed.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://pagead2.googlesyndication.com https://www.googletagmanager.com https://www.google-analytics.com https://accounts.google.com https://sdk.cashfree.com https://*.cashfree.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://api.brevo.com https://www.google-analytics.com https://*.googlesyndication.com https://*.doubleclick.net https://*.cashfree.com wss:",
  "frame-src https://accounts.google.com https://*.cashfree.com https://*.googlesyndication.com https://*.doubleclick.net",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self' https://*.cashfree.com",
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

const nextConfig: NextConfig = {
  /* config options here */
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
