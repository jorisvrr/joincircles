import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/app/form";
import { signIn } from "@/lib/actions/auth";
import { viewer } from "@/lib/server/viewer";
import { safeNext } from "@/lib/platform";

export const metadata: Metadata = { title: "Sign in" };

const notes: Record<string, [string, string]> = {
  expired: ["error", "That link has expired or has already been used. Sign in, or ask for a new one."],
  out: ["success", "You're signed out."],
  deleted: ["success", "Your account and everything in it have been deleted."],
};

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await viewer()) redirect(next);
  const note = notes[params.link] ?? notes[params.signed] ?? (params.deleted ? notes.deleted : undefined);
  return (
    <>
      <h1>Welcome back</h1>
      <p className="lede">Sign in to Circles with the email address of your membership.</p>
      {note && <p className={"notice " + note[0]} style={{ marginBottom: 18 }}>{note[1]}</p>}
      <ActionForm action={signIn} submit="Sign in" pending="Signing in…">
        <input type="hidden" name="next" value={next} />
        <label className="field">
          <span>Email</span>
          <input name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required />
        </label>
        <label className="field">
          <span>Password</span>
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
      </ActionForm>
      <div className="links">
        <a href="/app/forgot">Forgot your password?</a>
        <a href="/apply">Apply</a>
      </div>
    </>
  );
}
