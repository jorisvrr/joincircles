import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { viewer } from "@/lib/server/viewer";
import { signOut } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Membership" };

export default async function Paused() {
  const v = await viewer();
  if (!v) redirect("/sign-in");
  if (v.member.status === "active") redirect("/app/today");
  const ended = v.member.status === "revoked";
  return (
    <>
      <h1>{ended ? "This membership has ended." : "Your membership is paused."}</h1>
      <p className="lede">
        {ended
          ? "You no longer have access to Circles."
          : "While it's paused, you can't see or reach other members, and they can't see you. Circles will be in touch."}
      </p>
      <form action={signOut}>
        <button className="btn block">Sign out</button>
      </form>
    </>
  );
}
