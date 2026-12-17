import type { Metadata } from "next";
import Link from "next/link";
import { Orbit } from "@/components/brand";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Page not found — " + site.title,
  robots: { index: false, follow: false },
};
export default function NotFound() {
  return (
    <main className="story">
      <div
        className="ambient"
        aria-hidden="true"
        style={{ "--light": 0.5 } as React.CSSProperties}
      />
      <div className="top">
        <Link className="wordmark" href="/">
          {site.name}
        </Link>
        <span />
      </div>
      <section className="body">
        <Orbit />
        <h1 className="headline">This page isn’t here.</h1>
        <p className="lede">
          The address may be mistyped, or the page has moved.
        </p>
      </section>
      <div className="actions">
        <Link className="button button-primary button-block" href="/">
          Back to Circles
        </Link>
      </div>
    </main>
  );
}
