import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/app/form";
import { setNewPassword } from "@/lib/actions/auth";
import { viewer } from "@/lib/server/viewer";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function NewPassword() {
  if (!(await viewer())) redirect("/sign-in?link=expired");
  return (
    <>
      <h1>Choose a new password</h1>
      <p className="lede">At least 10 characters, with a letter and a number.</p>
      <ActionForm action={setNewPassword} submit="Save password">
        <label className="field">
          <span>New password</span>
          <input name="password" type="password" autoComplete="new-password" minLength={10} required />
        </label>
        <label className="field">
          <span>Again</span>
          <input name="confirm" type="password" autoComplete="new-password" minLength={10} required />
        </label>
      </ActionForm>
    </>
  );
}
