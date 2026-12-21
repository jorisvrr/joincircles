import "./globals.css";
import type { Metadata, Viewport } from "next";
import { indexable, site } from "@/lib/site";
import { Analytics } from "@vercel/analytics/next";

const title = site.title + " — " + site.tagline;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: site.themeColor,
  colorScheme: "dark",
  interactiveWidget: "resizes-content",
};
export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title,
  description: site.description,
  applicationName: site.title,
  openGraph: {
    type: "website",
    siteName: site.title,
    title,
    description: site.description,
    locale: "en_GB",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description: site.description,
  },
  /* Only the approved production deployment may be indexed; previews and local runs never are. */
  robots: indexable()
    ? { index: true, follow: true }
    : { index: false, follow: false },
  appleWebApp: { title: site.title, statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false, email: false, address: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
