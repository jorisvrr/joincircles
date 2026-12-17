import type { MetadataRoute } from "next";
import { indexable, site } from "@/lib/site";

/*
 * Production: public pages are open to crawlers; the API is not. The review room is kept out
 * of results by its noindex header and meta tag, which crawlers must be allowed to read.
 * Previews and local builds: nothing is crawlable.
 */
export default function robots(): MetadataRoute.Robots {
  if (!indexable()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: site.url + "/sitemap.xml",
    host: site.url,
  };
}
