"use client";
import Link from "next/link";
import { Orbit } from "@/components/brand";
import { site } from "@/lib/site";

/* Shown when a page fails to render. Details stay in the platform logs, never on screen. */
export default function Error({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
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
        <h1 className="headline">Something went wrong.</h1>
        <p className="lede">
          Please try again. If it keeps happening, come back a little later.
        </p>
      </section>
      <div className="actions">
        <button
          className="button button-primary button-block"
          onClick={() => retry()}
        >
          Try again
        </button>
      </div>
    </main>
  );
}
