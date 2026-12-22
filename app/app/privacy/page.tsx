import type { Metadata } from "next";
import { environment } from "@/lib/server/config";
import { MEMBER_NOTICE } from "@/lib/platform";

export const metadata: Metadata = { title: "Members’ privacy" };

/** What the member platform does with information. Applications have their own notice, at /privacy. */
export default function MemberPrivacy() {
  const email = process.env.PRIVACY_EMAIL;
  const contact = email ? <a className="link" href={"mailto:" + email}>{email}</a> : "the privacy address on the application notice";
  return (
    <main className="document">
      <p><a className="wordmark" href="/app">circles</a></p>
      <h1>Members’ privacy</h1>
      <p className="footnote">Version {MEMBER_NOTICE}</p>
      {environment() !== "production" && <p className="notice">Draft for review. Please use fictional information only.</p>}

      <h2>In short</h2>
      <p>You decide what other members see. Our team doesn’t read your conversations. There is no advertising, we sell nothing, and no artificial intelligence reads or writes anything here. You can download everything you’ve shared, or delete it, from your account.</p>

      <h2>Who looks after your information</h2>
      <p>{process.env.PRIVACY_CONTROLLER || "Circles (legal controller to be confirmed)"}, {process.env.PRIVACY_ADDRESS || "contact address pending"}. For anything about your privacy, write to {contact}.</p>

      <h2>Your profile</h2>
      <p>Your profile starts from your application: your name, place, work, interests and links. You see it first and can change or remove anything. Why you applied, what you told us privately and our notes about your application never become part of it.</p>
      <p>Your name, username, photo, profession, city and country are shown to members who can find you. For the rest you choose who sees it: all members, your connections or only you. You can also hide your profile altogether. Members see what you have in common, such as a mutual connection or a shared interest. They never see that you viewed their profile.</p>
      <p>Photos are saved again without their hidden details, such as where they were taken. Only members can open them.</p>
      <p>Our founder can mark a profile as verified once we’ve confirmed who someone is, and can name someone an Affiliate: an official partner or representative of Circles. Members see the seal and the role beside the name. We record who set either, when and why. An Affiliate may add a short section about their organisation and services; members see it while that person is an Affiliate.</p>

      <h2>Posts, messages and gatherings</h2>
      <p>Posts and replies are seen by the members you share them with. Only the author of a post sees who reacted.</p>
      <p>Messages are between you and the other member. They’re encrypted on their way and in storage, but not end-to-end: the systems that deliver them could technically read them. Our team has no way to browse conversations. If someone reports a message, we receive a copy of that message only.</p>
      <p>The exact place of a gathering is shown only to its host and confirmed guests. Our team can see that a gathering exists, so we can cancel it if needed.</p>

      <h2>Keeping Circles safe</h2>
      <p>We record sign-ins, refused attempts, password changes and what our team does with accounts and reports. Instead of your IP address we keep a short code that can’t be turned back into it. You can block and report members. They aren’t told who reported them.</p>
      <p>If you joined with a personal invitation link, we keep who it was made for, who on our team made it, how it was sent, and when and by which account it was used. We don’t keep the link itself, only a code that can’t be turned back into it. The six-digit code that confirms your email address works for 15 minutes and five tries.</p>

      <h2>How Circles is used</h2>
      <p>To learn whether Circles works, we count per member and per day how often you opened it, how many profiles you viewed and how many searches you made. We don’t record which profiles, or what you searched for. We also count posts, connections, conversations and gatherings, never what’s in them. This stays in our own database and isn’t shared with an analytics company.</p>
      <p>Feedback you send includes your kind of device, your browser and the screen you came from, so we can find the problem.</p>
      <p>On your device, Circles keeps your recent searches and any message or post you haven’t sent yet, so you don’t lose them. Signing out removes them.</p>

      <h2>Notifications and email</h2>
      <p>You choose what you’re notified about. A push notification passes through the maker of your browser or phone and never contains the text of a message. By default it doesn’t contain a name either. We email you about your account and security. News, and a reminder when something is waiting, only arrive if you ask for them.</p>

      <h2>Why we may do this</h2>
      <p>We need most of this to give you the membership you asked for. Safety records and figures rest on our legitimate interest in a safe, working network. You can object to those. Push notifications and news rest on your permission, which you can withdraw at any time. Decisions about membership are made by people.</p>

      <h2>Where it is kept</h2>
      <p>Supabase stores the database, photos and sign-in details in London, United Kingdom, which the European Commission recognises as protecting personal data adequately. Vercel runs the site from Frankfurt, Germany, and keeps our encrypted backups there. Resend, a company in the United States, delivers our emails. For processing outside Europe we rely on an adequacy decision or on safeguards such as the EU’s standard contractual clauses.</p>
      <p>Circles sets only the cookies that keep you signed in.</p>

      <h2>How long</h2>
      <ul>
        <li>Your profile, posts, messages and gatherings: until you delete them or your account.</li>
        <li>Notifications: 90 days after you read them, and never longer than 6 months.</li>
        <li>Daily counts: 400 days. Sign-in records: 12 months. Records of what our team did: 24 months.</li>
        <li>Reports and feedback: 24 months after they’re settled.</li>
        <li>An invitation that isn’t used: 90 days. One that was used: 24 months. A code to confirm your address: a day after it runs out.</li>
        <li>If your membership ends, nobody can see your profile from that moment. The account is deleted 90 days later, or sooner if you ask.</li>
        <li>Encrypted backups of the database: 30 days. An encrypted copy of each photo: until the photo is removed or your account is deleted, and at most a day after that.</li>
      </ul>
      <p>When you delete your account, everything you shared goes at once, and so do your conversations. Reports and feedback stay without your name.</p>

      <h2>Your choices</h2>
      <p>In your account you can see and correct your information, download a copy, and delete it all. Write to {contact} to object, to restrict something or if anything is unclear. You can also complain to your own data protection authority, or to the <a className="link" href="https://autoriteitpersoonsgegevens.nl/" rel="noreferrer">Dutch Autoriteit Persoonsgegevens</a>.</p>
      <p>What happens to the application itself is in the <a className="link" href="/privacy">application notice</a>.</p>
    </main>
  );
}
