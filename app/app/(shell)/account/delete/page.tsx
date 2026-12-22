import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { requireMember } from "@/lib/server/viewer";
import { deleteAccount } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Delete account" };

export default async function Delete() {
  const v = await requireMember("/app/account/delete");
  return (
    <div className="page">
      <Head title="Delete account" back={{ href: "/app/account", label: "Account" }} />
      <div className="card stack">
        <p style={{ margin: 0 }}>Deleting your account removes, permanently:</p>
        <ul style={{ margin: 0, paddingLeft: 20, color: "var(--label-2)" }}>
          <li>your profile, photo and username</li>
          <li>your posts, replies, reactions and saved posts</li>
          <li>the messages you sent, and your conversations</li>
          <li>your gatherings, plans and concierge requests</li>
          <li>your connections, blocks and notification settings</li>
        </ul>
        <p className="footnote" style={{ margin: 0 }}>Reports you made and feedback you sent stay, without your name. Copies in our encrypted backups go within 30 days. What happens to your original application is in the <a href="/privacy">privacy notice</a>.</p>
        <p className="footnote" style={{ margin: 0 }}>You may want to <a href="/app/account/export" download>download your information</a> first.</p>
      </div>
      <div style={{ height: 20 }} />
      {v.member.designation === "founder" ? (
        <p className="notice">The founder's account can't be deleted here.</p>
      ) : (
        <ActionForm action={deleteAccount} submit="Delete my account" pending="Deleting…" danger>
          <input type="email" name="username" autoComplete="username" value={v.email} readOnly hidden />
          <label className="field">
            <span>Your password</span>
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          <label className="field">
            <span>Type DELETE to confirm</span>
            <input name="confirm" autoCapitalize="characters" autoComplete="off" required />
          </label>
        </ActionForm>
      )}
    </div>
  );
}
