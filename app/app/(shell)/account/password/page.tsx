import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { requireMember } from "@/lib/server/viewer";
import { changePassword } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Change password" };

export default async function ChangePassword() {
  const v = await requireMember("/app/account/password");
  return (
    <div className="page">
      <Head title="Change password" back={{ href: "/app/account", label: "Account" }} />
      <ActionForm action={changePassword} submit="Change password">
        <input type="email" name="username" autoComplete="username" value={v.email} readOnly hidden />
        <label className="field">
          <span>Current password</span>
          <input name="current" type="password" autoComplete="current-password" required />
        </label>
        <label className="field">
          <span>New password</span>
          <input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required />
          <small className="hint">At least 10 characters, with a letter and a number. Your other devices are signed out.</small>
        </label>
      </ActionForm>
    </div>
  );
}
