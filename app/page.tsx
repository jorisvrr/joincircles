import type { Metadata } from "next";
import { ViewTransition } from "react";
import Link from "next/link";
import { Instagram, Orbit, Reveal, SharedOrbit } from "@/components/brand";
import { Visits } from "@/components/visits";
import { ResumeHint } from "@/components/resume";
import { platform } from "@/lib/server/platform";
import { site } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <ViewTransition exit="page-out" default="none">
      <div className="home">
        <div className="ambient" aria-hidden="true" />
        <header className="masthead">
          <Link href="/" className="lockup" aria-label={site.title}>
            <Orbit />
            <span className="wordmark">{site.name}</span>
          </Link>
          <nav>
            {/* A full page load: members get their own stylesheet and session. */}
            {platform() ? <a href="/app">Member login</a> : <Link href="/privacy">Privacy</Link>}
          </nav>
        </header>
        <main>
          <div className="emblem">
            <SharedOrbit draw />
          </div>
          <h1 className="display">
            <Reveal text={site.tagline} delay={350} />
          </h1>
          <p
            className="lede enter"
            style={{ "--delay": "600ms" } as React.CSSProperties}
          >
            {site.lede}
          </p>
          <div
            className="cta enter"
            style={{ "--delay": "750ms" } as React.CSSProperties}
          >
            <Link className="button button-primary" href="/apply">
              Apply for membership
            </Link>
            <ResumeHint />
          </div>
        </main>
        <footer className="footer">
          <span>
            {site.membership} · {site.region}
          </span>
          <span className="links">
            <Instagram />
            <Link href="/privacy">Privacy</Link>
          </span>
        </footer>
        <Visits />
      </div>
    </ViewTransition>
  );
}
