import type { Metadata } from "next";
import { environment } from "@/lib/server/config";

export const metadata: Metadata = { title: "House rules" };

/** What members agree to when they join. Short on purpose: it should be read, not accepted unread. */
export default function HouseRules() {
  return (
    <main className="document">
      <p><a className="wordmark" href="/app">circles</a></p>
      <h1>House rules</h1>
      {environment() !== "production" && <p className="notice">Draft for review.</p>}
      <p>Circles works because members trust each other. These few rules keep it that way.</p>

      <h2>Be yourself</h2>
      <p>Your own name, a recent photo of you, and one account. Don’t pretend to be someone else or speak for a company you don’t represent.</p>

      <h2>Keep it in Circles</h2>
      <p>What members share here is shared with members. Don’t post screenshots of conversations, profiles or the member list elsewhere, and don’t pass on someone’s details without asking them.</p>

      <h2>Respect a no</h2>
      <p>Disagree as much as you like, kindly. No harassment, insults, discrimination or unwanted advances. If someone declines, doesn’t answer or blocks you, leave it there.</p>

      <h2>No selling</h2>
      <p>Introductions, ideas and help are welcome. Unasked sales pitches, mass messages, recruiting for schemes and promotions are not.</p>

      <h2>Gatherings</h2>
      <p>Come when you said you would, or cancel in time. Hosts look after their guests, and the exact place stays among those invited.</p>

      <h2>Nothing harmful</h2>
      <p>Nothing illegal, violent, sexual or hateful, and nothing that puts someone at risk.</p>

      <h2>Report, don’t retaliate</h2>
      <p>If something isn’t right, report it with the ⋯ beside a profile, post, reply or message, or block the person. Reports are confidential: nobody is told who reported them.</p>

      <h2>What we do</h2>
      <p>A person on our team looks at every report within a day. Depending on what happened, we let it go, talk with the member, remove what was shared, pause the membership or end it. Something serious can end a membership straight away. If you disagree with a decision about you, write to us and someone else will look again.</p>
      <p>How we handle your information is in <a className="link" href="/app/privacy">members’ privacy</a>.</p>
    </main>
  );
}
