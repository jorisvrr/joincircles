import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/lib/site";
import { NOTICE } from "@/lib/application";
import { connection } from "next/server";
import { environment } from "@/lib/server/config";
import { Back } from "@/components/brand";
import { Visits } from "@/components/visits";
export const metadata: Metadata = {
  title: "Application privacy — " + site.title,
  description:
    "How Circles handles the information in membership applications.",
  alternates: { canonical: "/privacy" },
};
export default async function Privacy({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const fromApplication = (await searchParams).from === "apply";
  const email = process.env.PRIVACY_EMAIL;
  /* On the public site an unapproved draft is never shown; previews keep it for review. */
  const pending =
    environment() === "production" && process.env.PRIVACY_APPROVED !== "yes";
  return (
    <main className="prose">
      <div className="top">
        <Link
          className="icon-button"
          href={fromApplication ? "/apply" : "/"}
          aria-label={
            fromApplication ? "Back to your application" : "Back to Circles"
          }
        >
          <Back />
        </Link>
        <Link className="wordmark" href="/">
          circles
        </Link>
        <span style={{ width: 44 }} />
      </div>
      <h1 className="headline">Application privacy</h1>
      <p className="footnote meta">Version {NOTICE}</p>
      {pending ? (
        <>
          <p>
            Applications aren’t open yet. The full privacy notice for membership
            applications will be published here before they open, together with
            the contact details for privacy questions.
          </p>
          <p>Until then this site doesn’t accept applications.</p>
        </>
      ) : (
        <>
          {process.env.PRIVACY_APPROVED !== "yes" && (
            <p className="notice">
              Draft for review. Please use fictional information only.
            </p>
          )}
          <h2>Who looks after your information?</h2>
          <p>
            {process.env.PRIVACY_CONTROLLER ||
              "Circles (legal controller to be confirmed)"}
            , {process.env.PRIVACY_ADDRESS || "contact address pending"}.
            Contact the administrator at{" "}
            {email ? (
              <a href={"mailto:" + email}>{email}</a>
            ) : (
              "the privacy email address to be confirmed before launch"
            )}
            .
          </p>
          <h2>Your application</h2>
          <p>
            We ask for your name, city and country, email, work, interests,
            travel preferences, how you found us, what you’re looking for and
            what you could contribute. We need the required answers to consider
            your request for membership and contact you. We do this to take
            steps at your request before a possible membership agreement.
          </p>
          <p>
            You can skip links, social profiles, WhatsApp, referral details and
            extra comments. If you give a WhatsApp number, we may use it to
            contact you about the application. Please avoid sensitive details
            and use a referral code where possible.
          </p>
          <p>
            Authorised reviewers read submissions, may visit links you provide
            and keep private notes and decisions. We log what reviewers do with
            applications for up to 12 months, without your answers. No automated
            ranking or decision takes place. We rely on our legitimate interests
            in consistent review, understanding referrals and preventing abuse.
            A referrer’s name or code comes from the applicant. We use it only
            as context for review.
          </p>
          <p>
            We only send news with your separate consent. You can withdraw it at
            any time by email without affecting earlier processing or your
            application.
          </p>
          <h2>Storage and access</h2>
          <p>
            Draft answers stay in this tab’s session storage. We restore drafts
            for up to 24 hours after editing. Close the tab or discard your
            draft on the review screen to clear it. Submission clears the draft.
            Hosting and security systems process technical data such as your IP
            address. A keyed digest used to limit requests expires after 15
            minutes and is removed on subsequent traffic.
          </p>
          <p>
            Vercel also counts visits to the public pages of this site for us,
            such as which page was opened, from which site and country, and on
            what kind of device. It sets no cookies, doesn’t follow you to other
            sites and never sees your answers. We rely on our legitimate
            interest in knowing how the site is used.
          </p>
          <p>
            Vercel hosts the site and Supabase provides the database and
            administrator authentication. Applications are processed on servers
            in Frankfurt, Germany, and stored in a database in London, United
            Kingdom, which the European Commission recognises as providing
            adequate data protection. Resend, a company in the United States,
            delivers a confirmation to your email address, an acceptance if
            your application is approved, and an alert to us with your name,
            role, city and country. It reports back whether an email arrived.
            Your answers are never emailed. For processing outside the EEA we require an adequacy
            decision or appropriate safeguards such as EU standard contractual
            clauses. Contact us for details or a copy of the safeguards.
            Visiting external links is subject to those sites’ policies.
          </p>
          <p>
            Applications, notes and preferences are deleted automatically
            within 12 months of submission, or sooner if no longer necessary.
            Every day we make an encrypted backup, which Vercel stores in
            Frankfurt and only we can open. Each copy is deleted automatically
            within 30 days. If you’re accepted,
            we use your application to prepare your member account, such as your
            name, place, work and links, so you don’t have to enter it again.
            You choose what other members can see. What becomes part of your
            account is then kept for your membership.
          </p>
          <h2>Your choices</h2>
          <p>
            Email us to withdraw an application, request access, correction,
            erasure, restriction or portability, or object to processing based
            on legitimate interests. These rights depend on your circumstances.
            We may need to verify your identity. You can complain to your local
            data protection authority or the{" "}
            <a href="https://autoriteitpersoonsgegevens.nl/">
              Dutch Autoriteit Persoonsgegevens
            </a>
            .
          </p>
        </>
      )}
      <p className="footnote">
        City names in the application form come from{" "}
        <a href="https://www.geonames.org/">GeoNames</a>, used under{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
      </p>
      <Visits />
    </main>
  );
}
