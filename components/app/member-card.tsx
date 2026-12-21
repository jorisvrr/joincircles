import { Orbit } from "@/components/brand";

const year = new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Europe/Amsterdam" });
/* The engraving of MembershipCard.swift: 36 circles centred on a ring, inside four concentric orbits. */
const rosette = Array.from({ length: 36 }, (_, i) => {
  const angle = (i / 36) * 2 * Math.PI;
  return [50 + Math.cos(angle) * 21, 50 + Math.sin(angle) * 21].map((n) => n.toFixed(2));
});

/** The Circles membership card, in the midnight finish of the iOS app. Every measure follows its width. */
export function MemberCard({ name, number, founder, since, city }: { name: string; number: number; founder: boolean; since: string | null; city: string }) {
  const no = String(number).padStart(6, "0");
  const joined = year.format(since ? new Date(since) : new Date());
  return (
    <div className="card-wrap">
      <div
        className="member-card"
        role="img"
        aria-label={`Circles membership card. ${name}, ${founder ? "founder" : "member"}, member number ${no}, member since ${joined}.`}
      >
        <svg className="rosette" viewBox="0 0 100 100" aria-hidden="true">
          {rosette.map(([x, y]) => <circle key={x + y} cx={x} cy={y} r="28" />)}
          {[49, 47, 45, 43].map((r) => <circle key={r} cx="50" cy="50" r={r} />)}
        </svg>
        <span className="rule" />
        <header>
          <b>circles</b>
          <small>{founder ? "Founder" : "Member"}</small>
        </header>
        <Orbit />
        <footer>
          <span>
            <strong>{name}</strong>
            <small>Member no. {no}</small>
          </span>
          <span>
            <small>Member since {joined}</small>
            <small>{city}</small>
          </span>
        </footer>
        <span className="sheen" />
      </div>
    </div>
  );
}
