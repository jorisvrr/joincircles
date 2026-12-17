import Link from "next/link";
import { Orbit, Instagram } from "@/components/brand";

function Rosette() {
  return (
    <div className="rosette" aria-hidden="true">
      <svg viewBox="-200 -200 400 400" fill="none" className="engraving">
        <defs>
          <linearGradient id="thread" x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="#284edc" />
            <stop offset=".46" stopColor="#96bcff" />
            <stop offset="1" stopColor="#2044bd" />
          </linearGradient>
          <ellipse
            id="loop"
            cy="-66"
            rx="83"
            ry="130"
            stroke="url(#thread)"
            strokeWidth=".75"
          />
        </defs>
        {Array.from({ length: 96 }, (_, i) => (
          <use
            key={i}
            href="#loop"
            transform={"rotate(" + i * 3.75 + ")"}
            opacity={(
              0.28 +
              (0.55 * (1 + Math.cos(((i - 12) * Math.PI) / 48))) / 2
            ).toFixed(3)}
          />
        ))}
      </svg>
      <Orbit />
    </div>
  );
}
export default function Home() {
  return (
    <div className="home">
      <header className="wordmark">circles</header>
      <main>
        <Rosette />
        <h1>
          Good company <em>opens doors.</em>
        </h1>
        <p>
          A private network for meaningful introductions,
          <br className="wide" /> shared experiences and personal access.
        </p>
        <Link className="primary" href="/apply">
          Apply now{" "}
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            stroke="currentColor"
            fill="none"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 12h16m-7-7 7 7-7 7" />
          </svg>
        </Link>
        <small>Early membership · About 4 minutes</small>
      </main>
      <footer>
        <Instagram />
        <Link href="/privacy">Privacy</Link>
      </footer>
    </div>
  );
}
