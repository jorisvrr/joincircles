import type { Metadata } from "next";
import { ActionForm } from "@/components/app/form";
import { sendJoinLink } from "@/lib/actions/auth";
import { openInvitation } from "@/lib/server/staff";

export const metadata: Metadata = { title: "Your invitation", referrer: "no-referrer" };

/** Shows only enough of the address for the invited person to recognise it. */
function mask(email: string) {
  const [name, domain] = email.split("@");
  return name.slice(0, 1) + "•".repeat(Math.max(2, Math.min(name.length - 1, 6))) + "@" + domain;
}

export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await openInvitation(token);
  if (!invitation)
    return (
      <>
        <h1>This link has closed.</h1>
        <p className="lede">
          Invitations work once and for a week. If you haven't joined yet, ask the person who invited you for a new link.
        </p>
        <div className="links">
          <a href="/sign-in">Sign in</a>
        </div>
      </>
    );
  return (
    <>
      <p className="eyebrow" style={{ textAlign: "center" }}>
        Invitation
      </p>
      <h1>Welcome{invitation.name ? ", " + invitation.name : ""}.</h1>
      <p className="lede">
        Your application has been accepted. To make sure it's you, we'll email a link to {mask(invitation.email)}.
      </p>
      <ActionForm action={sendJoinLink.bind(null, token)} submit="Email my link" pending="Sending…">
        {null}
      </ActionForm>
    </>
  );
}
