import "./platform.css";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { platform } from "@/lib/server/platform";
import { Orbit } from "@/components/brand";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: { default: "Circles", template: "%s · Circles" },
  robots: { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Circles", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#000000", interactiveWidget: "resizes-content" };

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  await connection();
  if (!platform())
    return (
      <div className="app">
        <main className="auth">
          <div className="panel">
            <div className="mark">
              <Orbit />
            </div>
            <h1>Circles isn't open yet.</h1>
            <p className="lede">
              Members join {site.launch}. Membership is by application.
            </p>
            <div className="links">
              <a href="/apply">Apply</a>
              <a href="/">circles</a>
            </div>
          </div>
        </main>
      </div>
    );
  return <div className="app">{children}</div>;
}
