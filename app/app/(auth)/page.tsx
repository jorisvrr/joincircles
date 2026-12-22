import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/app/form";
import { Forget } from "@/components/app/forget";
import { signIn } from "@/lib/actions/auth";
import { elsewhere, viewer } from "@/lib/server/viewer";
import { safeNext } from "@/lib/platform";

export const metadata: Metadata = { title: "Member login" };

const notes: Record<string, string> = {
  out: "You're signed out.",
  everywhere: "You're signed out on every device.",
  deleted: "Your account and everything in it have been deleted.",
  joined: "Your password is set. Sign in to continue.",
};

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  const v = await viewer();
  if (v) redirect(elsewhere(v) ?? next);
  const note = notes[params.deleted ? "deleted" : params.joined ? "joined" : (params.signed ?? "")];
  return (
    <>
      <h1>Member login</h1>
      <p className="lede">Welcome back to Circles.</p>
      {(params.signed || params.deleted) && <Forget />}
      {note && <p className="notice success" role="status" style={{ marginBottom: 18 }}>{note}</p>}
      <ActionForm action={signIn} submit="Sign in" pending="Signing in…">
        <input type="hidden" name="next" value={next} />
        <label className="field">
          <span>Email</span>
          <input name="email" type="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
        </label>
        <label className="field">
          <span>Password</span>
          <input name="password" type="password" autoComplete="current-password" enterKeyHint="go" required />
        </label>
      </ActionForm>
      <div className="links">
        <a href="/app/forgot">Forgot your password?</a>
        <a href="/app/join">I have an invitation</a>
      </div>
      <p className="footnote quiet">
        Not a member yet? <a href="/apply">Apply for membership</a>
      </p>
    </>
  );
}
