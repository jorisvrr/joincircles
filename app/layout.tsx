import "./globals.css";
import type { Metadata, Viewport } from "next";
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#09090b",
  interactiveWidget: "resizes-content",
};
export const metadata: Metadata = {
  title: "Circles — Early membership",
  description:
    "A private network for meaningful introductions and shared experiences. Apply for early membership.",
  robots: { index: process.env.VERCEL_ENV === "production", follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
