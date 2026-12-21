/**
 * The confirmed public identity of Circles. Every page, link, metadata tag, robots rule
 * and sitemap entry reads from here, so a change made in this file reaches the whole site.
 * Nothing here is secret: it is compiled into the public bundle.
 */
export const site = {
  /** Written in lower case wherever the wordmark appears. */
  name: "circles",
  /** The proper name, for titles and running text. */
  title: "Circles",
  tagline: "Life, well connected.",
  lede: "A private network for founders, creatives, investors and the curious.",
  description:
    "A private network for founders, creatives, investors and the curious. Membership by application.",
  membership: "By application",
  region: "Netherlands",
  /** When access opens, as it reads in the acceptance email. LAUNCH_TIMEFRAME in Vercel overrides it. */
  launch: "in early 2027",
  domain: "joincircles.vip",
  url: "https://joincircles.vip",
  instagram: {
    handle: "circles.private",
    url: "https://www.instagram.com/circles.private/",
  },
  /** Browser chrome and the dark canvas behind every page. */
  themeColor: "#09090b",
} as const;

/** Pages that may appear in search results and the sitemap. Everything else stays out. */
export const publicPages = ["/", "/apply", "/privacy"] as const;

/** True only for the approved production deployment on Vercel. Previews and local runs are never indexed. */
export function indexable() {
  return process.env.VERCEL_ENV === "production";
}
