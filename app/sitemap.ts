import type { MetadataRoute } from "next";
import { publicPages, site } from "@/lib/site";

/* Public pages only: the review room, the API and applicant data never appear here. */
export default function sitemap(): MetadataRoute.Sitemap {
  return publicPages.map((path) => ({
    url: site.url + (path === "/" ? "" : path),
    changeFrequency: "monthly",
    priority: path === "/" ? 1 : 0.6,
  }));
}
