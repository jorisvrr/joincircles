import type { NextConfig } from "next";
/* Read at build time and kept in the server's own route table, never in anything a browser gets. */
const room = /^[a-z0-9-]{12,64}$/.test(process.env.REVIEW_PATH ?? "")
  ? process.env.REVIEW_PATH
  : undefined;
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
            value:
              "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'" +
              (process.env.NODE_ENV === "development"
                ? " 'unsafe-eval'; connect-src 'self' ws:"
                : ""),
          },
        ],
      },
      /* The logo in our emails: mail apps load it from their own pages. The first is in emails already sent. */
      ...["/email-orbit.png", "/email/:path*"].map((source) => ({
        source,
        headers: [
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
          { key: "Cache-Control", value: "public, max-age=604800" },
        ],
      })),
      {
        /* City suggestions. New data gets a new folder, so these never change. */
        source: "/places/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        /* The review room and the API never belong in a search index. */
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      ...(room
        ? [
            {
              source: "/" + room + "/:path*",
              headers: [
                { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
                { key: "Cache-Control", value: "private, no-store" },
              ],
            },
          ]
        : []),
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
