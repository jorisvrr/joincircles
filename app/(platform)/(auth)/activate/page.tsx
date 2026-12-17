import type { Metadata } from "next";
import { ActionForm } from "@/components/app/form";
import { activate } from "@/lib/actions/auth";
import { requireStatus } from "@/lib/server/viewer";

export const metadata: Metadata = { title: "Activate your membership" };

export default async function Activate() {
  const v = await requireStatus("invited");
  const first = v.profile.full_name.split(/\s+/)[0];
  return (
    <>
      <p className="eyebrow" style={{ textAlign: "center" }}>
        Membership {String(v.member.number).padStart(6, "0")}
      </p>
      <h1>Welcome{first ? ", " + first : ""}.</h1>
      <p className="lede">Your application has been accepted. Choose a password to activate your membership.</p>
      <ActionForm action={activate} submit="Activate membership" pending="Activating…">
        <input type="email" name="username" autoComplete="username" value={v.email} readOnly hidden />
        <label className="field">
          <span>Password</span>
          <input name="password" type="password" autoComplete="new-password" minLength={10} required />
          <small className="hint">At least 10 characters, with a letter and a number.</small>
        </label>
        <label className="field">
          <span>Again</span>
          <input name="confirm" type="password" autoComplete="new-password" minLength={10} required />
        </label>
        <label className="check">
          <input type="checkbox" name="terms" required />
          <span>
            I've read <a className="link" href="/privacy" target="_blank">how Circles uses my information</a>. Other members
            will see my profile as I set it up next.
          </span>
        </label>
      </ActionForm>
    </>
  );
}
