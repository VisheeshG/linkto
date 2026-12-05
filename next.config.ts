import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // The old logo's social card lived here; links to it now get the current card
      // (otherwise the [projectSlug] page would answer this path with HTML).
      { source: "/og-image.png", destination: "/opengraph-image", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        // Tracking snippet loaded by brand websites: let browsers and CDNs
        // reuse it for an hour instead of revalidating on every page view.
        source: "/t.js",
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
    ];
  },
};

export default nextConfig;
