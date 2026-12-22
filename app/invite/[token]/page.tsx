import { connection } from "next/server";
import { InviteFlow, Gone } from "@/components/app/invite-flow";
import { platform } from "@/lib/server/platform";
import { db, inviteHash } from "@/lib/server/database";
import { greetingName } from "@/lib/emails/letters";
import { maskEmail, validToken, type Unusable } from "@/lib/invite-link";

const until = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });

/**
 * The page a personal invitation link opens. Reading it changes nothing, so a link preview, a messaging
 * app or a mail scanner that opens it first leaves the invitation as it was. Only a masked address and
 * a first name come to the page; the token itself stays in the address and in the actions.
 */
export default async function Invitation({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!platform()) return <Gone kind="closed" />;
  const view = validToken(token)
    ? ((await db()`select admin.invitation_view(${inviteHash(token)}) as v`)[0].v as {
        state: Unusable | "pending";
        first_name: string;
        email: string | null;
        expires_at: string;
      } | null)
    : null;
  if (!view) return <Gone kind="invalid" />;
  if (view.state !== "pending") return <Gone kind={view.state} />;
  return (
    <InviteFlow
      token={token}
      name={greetingName(view.first_name ?? "")}
      bound={view.email ? maskEmail(view.email) : null}
      until={until.format(new Date(view.expires_at))}
    />
  );
}
