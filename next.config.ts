import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
const supabaseUrl = URL.parse(process.env.SUPABASE_URL ?? "");
const supabase = supabaseUrl ? supabaseUrl.origin : "";
const realtime = supabaseUrl ? supabaseUrl.origin.replace(/^http/, "ws") : "";
const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "64kb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          /* Ignored over plain HTTP, so local development is unaffected. */
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "base-uri 'none'",
              "frame-ancestors 'none'",
              "form-action 'self'",
              "object-src 'none'",
              "worker-src 'self'",
              "manifest-src 'self'",
              /* Member photos are private Storage objects served through signed URLs. */
              `img-src 'self' data: blob: ${supabase}`.trim(),
              "style-src 'self' 'unsafe-inline'",
              "script-src 'self' 'unsafe-inline'" + (dev ? " 'unsafe-eval'" : ""),
              /* Realtime (WebSocket) and Storage uploads go straight to Supabase with the member's token. */
              `connect-src 'self' ${supabase} ${realtime}${dev ? " ws:" : ""}`.trim(),
            ].join("; "),
          },
        ],
      },
      {
        /* The service worker must always be fresh, and may control the whole origin. */
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      {
        /* The review room and the API never belong in a search index. */
        source: "/:area(admin|api)/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      ...(process.env.VERCEL_ENV === "production"
        ? []
        : [
            {
              /* Previews and local builds stay out of search engines entirely. */
              source: "/:path*",
              headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
            },
          ]),
    ];
  },
};
export default config;
