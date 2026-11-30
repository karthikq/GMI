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

const nextConfig: NextConfig = {
  /* config options here */
  async rewrites() {
    return devPushProxy;
  },
  experimental: {
    agentFeedback: true,
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["mongodb", "web-push"],
};

export default nextConfig;
