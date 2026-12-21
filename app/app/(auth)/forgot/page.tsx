import type { Metadata } from "next";
import { ActionForm } from "@/components/app/form";
import { requestReset } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Reset your password" };

export default function Forgot() {
  return (
    <>
      <h1>Reset your password</h1>
      <p className="lede">We'll email you a link to choose a new one.</p>
      <ActionForm action={requestReset} submit="Send the link" pending="Sending…">
        <label className="field">
          <span>Email</span>
          <input name="email" type="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
        </label>
      </ActionForm>
      <div className="links">
        <a href="/app">Back to sign in</a>
      </div>
    </>
  );
}
